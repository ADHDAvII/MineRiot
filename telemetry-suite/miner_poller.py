#!/usr/bin/env python3
"""Real-time local miner IP telemetry poller (CGMiner/BMMiner TCP 4028 + HTTP JSON).

Never fabricates sensor telemetry: unreachable or unresponsive miner IPs are
explicitly reported as OFFLINE with socket/HTTP error details.
"""

from __future__ import annotations

import json
import ipaddress
import os
import re
import socket
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

DEFAULT_MINERS_FILE = Path(__file__).resolve().parent / "miners.json"
DEFAULT_POLL_TIMEOUT_SEC = 2.5
MAX_HTTP_RESPONSE_BYTES = 2 * 1024 * 1024


class SafeMinerRedirectHandler(urllib.request.HTTPRedirectHandler):
    def __init__(self, allow_loopback: bool = False) -> None:
        super().__init__()
        self.allow_loopback = allow_loopback

    def redirect_request(self, req: urllib.request.Request, fp: Any, code: int, msg: str, headers: Any, newurl: str) -> Optional[urllib.request.Request]:
        parsed = urlparse(newurl)
        if parsed.scheme.lower() not in ("http", "https") or not parsed.hostname:
            raise urllib.error.URLError("Redirect blocked: invalid scheme or hostname")
        error = check_safe_miner_host(parsed.hostname, allow_loopback=self.allow_loopback)
        if error:
            raise urllib.error.URLError(f"Redirect blocked: {error}")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def parse_miner_endpoint(target: str, port: Optional[int] = None, protocol: Optional[str] = None) -> Dict[str, Any]:
    """Parse user input like '192.168.1.50', '192.168.1.50:4028', '[::1]:4028', or 'http://192.168.1.50/stats'."""
    raw = target.strip()
    if not raw:
        raise ValueError("Miner IP or URL is required")

    proto = (protocol or "").strip().lower()
    if raw.startswith(("http://", "https://")):
        parsed = urlparse(raw)
        if not parsed.hostname:
            raise ValueError(f"Invalid miner URL: {raw}")
        resolved_port = port if port is not None else (parsed.port or (443 if parsed.scheme == "https" else 80))
        if not (1 <= int(resolved_port) <= 65535):
            raise ValueError(f"Invalid miner port: {resolved_port}")
        return {
            "target": raw,
            "host": parsed.hostname,
            "port": int(resolved_port),
            "protocol": proto or "http",
        }

    resolved_host = raw
    resolved_port = port if port is not None else 4028
    if raw.startswith("["):
        end_bracket = raw.find("]")
        if end_bracket <= 1:
            raise ValueError(f"Invalid IPv6 miner target: {target}")
        resolved_host = raw[1:end_bracket].strip()
        rest = raw[end_bracket + 1 :].strip()
        if rest:
            if not rest.startswith(":") or not rest[1:].isdigit():
                raise ValueError(f"Invalid port in miner target: {target}")
            if port is None:
                resolved_port = int(rest[1:])
    elif ":" in raw and raw.count(":") == 1:
        host_part, port_part = raw.rsplit(":", 1)
        resolved_host = host_part.strip()
        port_clean = port_part.strip()
        if not port_clean.isdigit():
            raise ValueError(f"Invalid port in miner target: {target}")
        if port is None:
            resolved_port = int(port_clean)

    if not resolved_host:
        raise ValueError(f"Invalid miner IP: {target}")
    if not (1 <= int(resolved_port) <= 65535):
        raise ValueError(f"Invalid miner port: {resolved_port}")

    if not proto:
        proto = "http" if int(resolved_port) in (80, 443, 8080, 8081) else "cgminer"

    formatted_host = f"[{resolved_host}]" if ":" in resolved_host else resolved_host
    return {
        "target": f"http://{formatted_host}:{resolved_port}" if proto == "http" and not raw.startswith("http") else raw,
        "host": resolved_host,
        "port": int(resolved_port),
        "protocol": proto,
    }


def load_miners(miners_path: Path = DEFAULT_MINERS_FILE) -> List[Dict[str, Any]]:
    """Load configured miner targets from JSON; returns empty list when unset."""
    if not miners_path.exists():
        return []
    try:
        data = json.loads(miners_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []
    if isinstance(data, dict):
        items = data.get("miners", [])
        return [m for m in items if isinstance(m, dict)]
    if isinstance(data, list):
        return [m for m in data if isinstance(m, dict)]
    return []


def save_miners(miners_path: Path, miners: List[Dict[str, Any]]) -> None:
    """Persist configured miner targets atomically."""
    tmp_path = miners_path.with_suffix(".tmp")
    tmp_path.write_text(json.dumps({"miners": miners}, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp_path, miners_path)


def _extract_temps_and_fans(stats_rows: List[Dict[str, Any]]) -> Tuple[List[float], List[int], Optional[float], Optional[str]]:
    """Extract chip/PCB temperatures (°C), fan speeds (RPM), power (W), and firmware type from STATS."""
    temps: List[float] = []
    fans: List[int] = []
    power_w: Optional[float] = None
    miner_type: Optional[str] = None

    for row in stats_rows:
        if not isinstance(row, dict):
            continue
        if not miner_type:
            raw_type = row.get("Type") or row.get("Miner")
            if raw_type:
                miner_type = str(raw_type).strip()

        for key, value in row.items():
            key_l = str(key).lower()
            if isinstance(value, str) and value.strip() in ("", "0", "-"):
                continue
            if re.match(r"^temp\d*(_\d+)?$|^temp_(chip|pcb|board)\d*$|^temperature$", key_l):
                try:
                    t_val = float(str(value).split("-")[0])
                    if 0.0 < t_val < 145.0:
                        temps.append(round(t_val, 1))
                except ValueError:
                    pass
            elif re.match(r"^fan\d+$", key_l):
                try:
                    f_val = int(float(value))
                    if f_val > 0:
                        fans.append(f_val)
                except (ValueError, TypeError):
                    pass
            elif power_w is None and key_l in ("chain_power", "power", "watt", "watts"):
                try:
                    p_str = re.sub(r"[^0-9.]", "", str(value))
                    if p_str:
                        p_val = float(p_str)
                        if p_val > 0:
                            power_w = round(p_val, 1)
                except ValueError:
                    pass

    return temps, fans, power_w, miner_type


def _format_cgminer_hashrate(summary_row: Dict[str, Any], stats_rows: List[Dict[str, Any]]) -> Tuple[Optional[float], str, str]:
    """Return (numeric_value, display_string, unit) from real CGMiner SUMMARY/STATS fields."""
    # Prefer instantaneous 5s reading then average
    def _first_present(*vals: Any) -> Any:
        for v in vals:
            if v is not None and v != "":
                return v
        return None

    candidates = [
        ("Sol/s", _first_present(summary_row.get("Sol/s"), summary_row.get("sol_s"))),
        ("kSol/s", _first_present(summary_row.get("KHS 5s"), summary_row.get("KHS av"))),
        ("MH/s", _first_present(summary_row.get("MHS 5s"), summary_row.get("MHS av"))),
        ("GH/s", _first_present(summary_row.get("GHS 5s"), summary_row.get("GHS av"))),
    ]
    for stats_row in stats_rows:
        if isinstance(stats_row, dict):
            candidates.insert(1, ("GH/s", _first_present(stats_row.get("GHS 5s"), stats_row.get("GHS av"))))
            candidates.insert(2, ("MH/s", _first_present(stats_row.get("MHS 5s"), stats_row.get("MHS av"))))

    for unit, raw_val in candidates:
        if raw_val is None or raw_val == "":
            continue
        try:
            num = float(str(raw_val).replace(",", ""))
        except ValueError:
            continue
        if unit == "GH/s" and num >= 1000:
            return round(num / 1000.0, 2), f"{num / 1000.0:.2f} TH/s", "TH/s"
        if unit == "MH/s" and num >= 1000:
            return round(num / 1000.0, 2), f"{num / 1000.0:.2f} GH/s", "GH/s"
        return round(num, 2), f"{num:.2f} {unit}", unit

    return None, "0", ""


def parse_cgminer_response(raw_text: str) -> Dict[str, Any]:
    """Parse CGMiner/BMMiner JSON output from summary+stats+pools into normalized telemetry."""
    cleaned = raw_text.replace("\x00", "").strip()
    if not cleaned:
        raise ValueError("Empty response from CGMiner socket")

    payload = json.loads(cleaned)
    # Multi-command responses nest each command under its lowercase name
    summary_section = payload.get("summary") if isinstance(payload.get("summary"), list) else [payload]
    stats_section = payload.get("stats") if isinstance(payload.get("stats"), list) else []
    pools_section = payload.get("pools") if isinstance(payload.get("pools"), list) else []

    summary_rows: List[Dict[str, Any]] = []
    for block in summary_section:
        if isinstance(block, dict) and isinstance(block.get("SUMMARY"), list):
            summary_rows.extend(r for r in block["SUMMARY"] if isinstance(r, dict))
    if not summary_rows and isinstance(payload.get("SUMMARY"), list):
        summary_rows = [r for r in payload["SUMMARY"] if isinstance(r, dict)]

    stats_rows: List[Dict[str, Any]] = []
    for block in stats_section:
        if isinstance(block, dict) and isinstance(block.get("STATS"), list):
            stats_rows.extend(r for r in block["STATS"] if isinstance(r, dict))
    if not stats_rows and isinstance(payload.get("STATS"), list):
        stats_rows = [r for r in payload["STATS"] if isinstance(r, dict)]

    pool_rows: List[Dict[str, Any]] = []
    for block in pools_section:
        if isinstance(block, dict) and isinstance(block.get("POOLS"), list):
            pool_rows.extend(r for r in block["POOLS"] if isinstance(r, dict))
    if not pool_rows and isinstance(payload.get("POOLS"), list):
        pool_rows = [r for r in payload["POOLS"] if isinstance(r, dict)]

    summary0 = summary_rows[0] if summary_rows else {}
    temps, fans, power_w, miner_type = _extract_temps_and_fans(stats_rows)
    hashrate_val, hashrate_display, hashrate_unit = _format_cgminer_hashrate(summary0, stats_rows)

    accepted = summary0.get("Accepted")
    rejected = summary0.get("Rejected")
    hw_errors = summary0.get("Hardware Errors")
    elapsed = summary0.get("Elapsed")

    active_pool = next((p for p in pool_rows if str(p.get("Status", "")).lower() == "alive"), pool_rows[0] if pool_rows else {})
    if accepted is None and active_pool:
        accepted = active_pool.get("Accepted")
    if rejected is None and active_pool:
        rejected = active_pool.get("Rejected")

    temp_max = round(max(temps), 1) if temps else None
    temp_avg = round(sum(temps) / len(temps), 1) if temps else None
    fan_avg = round(sum(fans) / len(fans)) if fans else None

    def _to_int(val: Any) -> Optional[int]:
        if val is None or val == "":
            return None
        try:
            return int(float(str(val).replace(",", "").strip()))
        except (ValueError, TypeError):
            return None

    return {
        "online": True,
        "status": "ONLINE" if (hashrate_val or 0) > 0 else "IDLE",
        "detected_model": miner_type,
        "hashrate": hashrate_val,
        "hashrate_display": hashrate_display,
        "hashrate_unit": hashrate_unit,
        "temps_c": temps,
        "temp_max_c": temp_max,
        "temp_avg_c": temp_avg,
        "fans_rpm": fans,
        "fan_avg_rpm": fan_avg,
        "power_w": power_w,
        "accepted_shares": _to_int(accepted),
        "rejected_shares": _to_int(rejected),
        "hw_errors": _to_int(hw_errors),
        "uptime_sec": _to_int(elapsed),
        "pool_url": active_pool.get("URL") if isinstance(active_pool, dict) else None,
        "pool_worker": active_pool.get("User") if isinstance(active_pool, dict) else None,
    }


def _query_cgminer_tcp(host: str, port: int, command: str, timeout: float) -> str:
    """Send one CGMiner JSON command over TCP and return full response string."""
    with socket.create_connection((host, port), timeout=timeout) as sock:
        sock.settimeout(timeout)
        sock.sendall((json.dumps({"command": command}) + "\n").encode("utf-8"))
        chunks: List[bytes] = []
        while True:
            try:
                buf = sock.recv(4096)
            except socket.timeout:
                break
            if not buf:
                break
            chunks.append(buf)
            if buf.endswith(b"\x00") or buf.endswith(b"\n"):
                break
        return b"".join(chunks).decode("utf-8", errors="replace")


def parse_http_miner_json(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Normalize generic miner HTTP JSON responses without inventing absent fields."""
    if any(k in payload for k in ("SUMMARY", "STATS", "summary", "stats")):
        return parse_cgminer_response(json.dumps(payload))

    raw_hr = payload.get("hashrate") or payload.get("hashrate_5s") or payload.get("rate")
    hr_num: Optional[float] = None
    hr_display = "—"
    if isinstance(raw_hr, (int, float)):
        hr_num = round(float(raw_hr), 2)
        unit = str(payload.get("hashrate_unit") or payload.get("unit") or "").strip()
        hr_display = f"{hr_num} {unit}".strip()
    elif isinstance(raw_hr, str) and raw_hr.strip():
        hr_display = raw_hr.strip()
        m = re.search(r"([0-9]+(?:\.[0-9]+)?)", raw_hr)
        if m:
            hr_num = float(m.group(1))

    temp_val = payload.get("temp_max_c") or payload.get("temp_c") or payload.get("temp") or payload.get("temperature")
    fan_val = payload.get("fan_avg_rpm") or payload.get("fan_rpm") or payload.get("fan")
    power_val = payload.get("power_w") or payload.get("power") or payload.get("watts")

    return {
        "online": True,
        "status": str(payload.get("status") or ("ONLINE" if (hr_num or 0) > 0 else "IDLE")).upper(),
        "detected_model": payload.get("model") or payload.get("type"),
        "hashrate": hr_num,
        "hashrate_display": hr_display,
        "hashrate_unit": str(payload.get("hashrate_unit") or payload.get("unit") or ""),
        "temps_c": [float(temp_val)] if isinstance(temp_val, (int, float)) else [],
        "temp_max_c": round(float(temp_val), 1) if isinstance(temp_val, (int, float)) else None,
        "temp_avg_c": round(float(temp_val), 1) if isinstance(temp_val, (int, float)) else None,
        "fans_rpm": [int(fan_val)] if isinstance(fan_val, (int, float)) else [],
        "fan_avg_rpm": int(fan_val) if isinstance(fan_val, (int, float)) else None,
        "power_w": round(float(power_val), 1) if isinstance(power_val, (int, float)) else None,
        "accepted_shares": payload.get("accepted_shares") or payload.get("accepted"),
        "rejected_shares": payload.get("rejected_shares") or payload.get("rejected"),
        "hw_errors": payload.get("hw_errors"),
        "uptime_sec": payload.get("uptime_sec") or payload.get("uptime"),
        "pool_url": payload.get("pool_url") or payload.get("pool"),
        "pool_worker": payload.get("pool_worker") or payload.get("worker"),
    }


def poll_miner_ip(
    miner: Dict[str, Any],
    timeout: float = DEFAULT_POLL_TIMEOUT_SEC,
    allow_loopback: Optional[bool] = None,
) -> Dict[str, Any]:
    """Poll a single real miner LAN IP/URL; return explicit OFFLINE status on failure."""
    raw_target = str(miner.get("target") or miner.get("ip") or miner.get("host") or "").strip()
    parsed = parse_miner_endpoint(
        raw_target,
        port=int(miner["port"]) if miner.get("port") not in (None, "") else None,
        protocol=miner.get("protocol"),
    )
    host = parsed["host"]
    port = parsed["port"]
    protocol = parsed["protocol"]
    checked_at = datetime.now().isoformat(timespec="seconds")
    loopback_allowed = bool(miner.get("allow_loopback", True)) if allow_loopback is None else bool(allow_loopback)

    base = {
        "id": miner.get("id") or f"{host}:{port}",
        "name": str(miner.get("name") or host).strip(),
        "ip": host,
        "port": port,
        "protocol": protocol,
        "target": str(miner.get("target") or host),
        "model": str(miner.get("model") or "Antminer / ASIC").strip(),
        "owner_id": miner.get("owner_id"),
        "owner_email": miner.get("owner_email"),
        "enabled": bool(miner.get("enabled", True)),
        "checked_at": checked_at,
    }

    if not base["enabled"]:
        return {
            **base,
            "online": False,
            "status": "DISCONNECTED",
            "hashrate": None,
            "hashrate_display": "—",
            "hashrate_unit": "",
            "temps_c": [],
            "temp_max_c": None,
            "temp_avg_c": None,
            "fans_rpm": [],
            "fan_avg_rpm": None,
            "power_w": None,
            "accepted_shares": None,
            "rejected_shares": None,
            "hw_errors": None,
            "uptime_sec": None,
            "pool_url": None,
            "pool_worker": None,
            "error": "Disconnected by account/admin control",
        }

    try:
        resolved_ips = _resolve_and_check_miner_host(host, allow_loopback=loopback_allowed)
        if protocol == "http":
            url = base["target"] if base["target"].startswith(("http://", "https://")) else f"http://{host}:{port}/api/v1/summary"
            req = urllib.request.Request(url, headers={"Accept": "application/json"})
            opener = urllib.request.build_opener(
                urllib.request.ProxyHandler({}),
                SafeMinerRedirectHandler(allow_loopback=loopback_allowed),
            )
            with opener.open(req, timeout=timeout) as resp:
                raw_bytes = resp.read(MAX_HTTP_RESPONSE_BYTES + 1)
                if len(raw_bytes) > MAX_HTTP_RESPONSE_BYTES:
                    raise ValueError("Miner HTTP response exceeded size limit")
                raw_body = raw_bytes.decode("utf-8", errors="replace")
            parsed_data = parse_http_miner_json(json.loads(raw_body))
        else:
            connect_host = resolved_ips[0]
            raw_resp = _query_cgminer_tcp(connect_host, port, "summary+stats+pools", timeout)
            if not raw_resp.strip():
                raw_resp = _query_cgminer_tcp(connect_host, port, "summary", timeout)
            parsed_data = parse_cgminer_response(raw_resp)

        merged = {**base, **parsed_data, "error": None}
        if parsed_data.get("detected_model"):
            merged["model"] = parsed_data["detected_model"]
        return merged

    except (OSError, ValueError, json.JSONDecodeError, urllib.error.URLError, PermissionError) as exc:
        return {
            **base,
            "online": False,
            "status": "OFFLINE",
            "hashrate": None,
            "hashrate_display": "—",
            "hashrate_unit": "",
            "temps_c": [],
            "temp_max_c": None,
            "temp_avg_c": None,
            "fans_rpm": [],
            "fan_avg_rpm": None,
            "power_w": None,
            "accepted_shares": None,
            "rejected_shares": None,
            "hw_errors": None,
            "uptime_sec": None,
            "pool_url": None,
            "pool_worker": None,
            "error": str(exc),
        }


def _check_ip_safety(addr: ipaddress.IPv4Address | ipaddress.IPv6Address, allow_loopback: bool) -> Optional[str]:
    if addr.is_link_local:
        return "Link-local / cloud metadata IPs (169.254.x.x) are blocked"
    if addr.is_multicast or addr.is_reserved or addr.is_unspecified:
        return "Multicast, reserved, or unspecified IP addresses are blocked"
    if not allow_loopback and addr.is_loopback:
        return "Loopback IPs (127.0.0.1 / ::1) are restricted to administrators"
    if isinstance(addr, ipaddress.IPv6Address):
        for embedded in (addr.ipv4_mapped, addr.sixtofour):
            if embedded is not None:
                err = _check_ip_safety(embedded, allow_loopback)
                if err:
                    return err
        if addr.teredo is not None:
            for teredo_ip in addr.teredo:
                err = _check_ip_safety(teredo_ip, allow_loopback)
                if err:
                    return err
    return None


def _resolve_and_check_miner_host(host: str, allow_loopback: bool = False) -> List[str]:
    lowered = host.strip().lower()
    if not allow_loopback and lowered in ("localhost", "ip6-localhost"):
        raise PermissionError("Loopback hostnames are restricted to administrators")
    try:
        candidates = (
            ["127.0.0.1"]
            if lowered in ("localhost", "ip6-localhost")
            else [info[4][0] for info in socket.getaddrinfo(lowered, None)]
        )
        if not candidates:
            raise PermissionError(f"Could not resolve or validate miner host: {host}")
        resolved: List[str] = []
        for candidate in candidates:
            addr = ipaddress.ip_address(candidate.split("%", 1)[0])
            err = _check_ip_safety(addr, allow_loopback=allow_loopback)
            if err:
                raise PermissionError(err)
            resolved.append(str(addr))
        return resolved
    except PermissionError:
        raise
    except (socket.gaierror, ValueError) as exc:
        raise PermissionError(f"Could not resolve or validate miner host: {host}") from exc


def check_safe_miner_host(host: str, allow_loopback: bool = False) -> Optional[str]:
    """Validate host against SSRF targets (blocks cloud metadata always, loopback for non-admins)."""
    try:
        _resolve_and_check_miner_host(host, allow_loopback=allow_loopback)
        return None
    except PermissionError as exc:
        return str(exc)


def poll_all_miners(miners: List[Dict[str, Any]], timeout: float = DEFAULT_POLL_TIMEOUT_SEC) -> List[Dict[str, Any]]:
    """Poll configured real miner IPs concurrently; returns [] if none configured."""
    if not miners:
        return []
    workers = min(8, max(1, len(miners)))
    with ThreadPoolExecutor(max_workers=workers) as pool:
        return list(pool.map(lambda m: poll_miner_ip(m, timeout=timeout), miners))
