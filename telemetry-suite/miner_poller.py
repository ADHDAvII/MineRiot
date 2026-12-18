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
import ssl
import time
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
    """Parse IP/host:port, HTTP URL, or Stratum / NiceHash endpoint into normalized config."""
    raw = target.strip()
    if not raw:
        raise ValueError("Miner IP or URL is required")

    proto = (protocol or "").strip().lower()
    lowered_raw = raw.lower()
    if lowered_raw.startswith(("stratum+tcp://", "stratum+ssl://", "stratum://", "nicehash://")):
        scheme, rest = raw.split("://", 1)
        scheme_l = scheme.lower()
        host_port = rest.split("/", 1)[0].strip()
        if "@" in host_port:
            host_port = host_port.rsplit("@", 1)[-1].strip()
        use_tls = scheme_l == "stratum+ssl"
        is_nicehash = scheme_l == "nicehash" or "nicehash.com" in host_port.lower()
        default_port = 443 if use_tls else (9200 if is_nicehash else 3333)
        sub = parse_miner_endpoint(host_port, port=port if port is not None else (int(host_port.rsplit(":", 1)[1]) if ":" in host_port and not host_port.startswith("[") and host_port.rsplit(":", 1)[1].isdigit() else default_port), protocol="stratum")
        resolved_proto = proto or ("nicehash" if is_nicehash else ("stratum+ssl" if use_tls else "stratum"))
        return {
            "target": raw,
            "host": sub["host"],
            "port": sub["port"],
            "protocol": resolved_proto,
            "use_tls": use_tls or resolved_proto == "stratum+ssl",
        }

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
            "use_tls": parsed.scheme == "https",
        }

    is_nicehash_host = "nicehash.com" in lowered_raw
    resolved_host = raw
    default_p = 9200 if (proto == "nicehash" or is_nicehash_host) else (3333 if proto in ("stratum", "stratum+ssl") else 4028)
    resolved_port = port if port is not None else default_p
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
        if is_nicehash_host:
            proto = "nicehash"
        elif int(resolved_port) in (3333, 3334, 4444, 5555, 7777, 8888, 9200, 9999, 2020):
            proto = "stratum"
        elif int(resolved_port) in (80, 443, 4068, 8000, 8080, 8081, 11434):
            proto = "http"
        else:
            proto = "cgminer"

    use_tls = proto == "stratum+ssl" or (proto == "nicehash" and int(resolved_port) in (443, 33443))
    formatted_host = f"[{resolved_host}]" if ":" in resolved_host else resolved_host
    normalized_target = raw
    if proto in ("http", "ai_inference", "compute_rental", "nvml_http") and not raw.startswith("http"):
        if proto == "ai_inference" and int(resolved_port) == 11434:
            normalized_target = f"http://{formatted_host}:{resolved_port}/api/tags"
        else:
            normalized_target = f"http://{formatted_host}:{resolved_port}"
    elif proto in ("stratum", "stratum+ssl", "nicehash") and "://" not in raw:
        scheme = "stratum+ssl" if use_tls else "stratum+tcp"
        normalized_target = f"{scheme}://{formatted_host}:{resolved_port}"

    return {
        "target": normalized_target,
        "host": resolved_host,
        "port": int(resolved_port),
        "protocol": proto,
        "use_tls": use_tls,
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


def _query_stratum_probe(
    connect_host: str,
    sni_host: str,
    port: int,
    timeout: float,
    use_tls: bool = False,
    worker: Optional[str] = None,
    password: str = "x",
    pool_url: Optional[str] = None,
    is_nicehash: bool = False,
) -> Dict[str, Any]:
    """Perform a live Stratum / NiceHash JSON-RPC mining.subscribe handshake without fabricating telemetry."""
    started = time.perf_counter()
    raw_sock = socket.create_connection((connect_host, port), timeout=timeout)
    sock: socket.socket = raw_sock
    try:
        sock.settimeout(timeout)
        if use_tls:
            ctx = ssl.create_default_context()
            sock = ctx.wrap_socket(raw_sock, server_hostname=sni_host)
        rtt_ms = round((time.perf_counter() - started) * 1000.0, 1)

        ua = "MINERIOT-NiceHash/2.2" if is_nicehash else "MINERIOT-Stratum/2.2"
        subscribe_msg = json.dumps({"id": 1, "method": "mining.subscribe", "params": [ua]}) + "\n"
        sock.sendall(subscribe_msg.encode("utf-8"))
        if worker:
            auth_msg = json.dumps({"id": 2, "method": "mining.authorize", "params": [worker, password or "x"]}) + "\n"
            sock.sendall(auth_msg.encode("utf-8"))

        extranonce1: Optional[str] = None
        difficulty: Optional[float] = None
        authorized: Optional[bool] = None
        subscribed = False

        def _consume_line(text_line: str) -> None:
            nonlocal extranonce1, difficulty, authorized, subscribed
            try:
                msg = json.loads(text_line)
            except json.JSONDecodeError:
                return
            if msg.get("id") == 1:
                if msg.get("error"):
                    raise ValueError(f"Stratum subscribe error: {msg['error']}")
                res = msg.get("result")
                if isinstance(res, list):
                    subscribed = True
                    if len(res) > 1 and isinstance(res[1], str):
                        extranonce1 = res[1]
                elif res:
                    subscribed = True
            elif msg.get("id") == 2:
                authorized = bool(msg.get("result")) and not msg.get("error")
            elif msg.get("method") == "mining.set_difficulty":
                params = msg.get("params") or []
                if params and isinstance(params[0], (int, float)):
                    difficulty = float(params[0])

        buf = b""
        deadline = time.perf_counter() + min(timeout, 1.5)
        while time.perf_counter() < deadline:
            try:
                chunk = sock.recv(4096)
            except socket.timeout:
                break
            if not chunk:
                break
            buf += chunk
            while b"\n" in buf:
                line_bytes, buf = buf.split(b"\n", 1)
                text_line = line_bytes.decode("utf-8", errors="replace").strip()
                if text_line:
                    _consume_line(text_line)
            if subscribed and (not worker or authorized is not None):
                break

        if buf.strip():
            _consume_line(buf.decode("utf-8", errors="replace").strip())

        status_label = "STRATUM LIVE" if subscribed else "TCP REACHABLE"
        return {
            "online": True,
            "status": status_label,
            "detected_model": "NiceHash Stratum Pool" if is_nicehash else "Stratum Mining Endpoint",
            "hashrate": rtt_ms,
            "hashrate_display": f"{rtt_ms} ms" + (f" · Diff {difficulty:g}" if difficulty else ""),
            "hashrate_unit": "ms",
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
            "pool_url": pool_url or f"stratum+tcp://{sni_host}:{port}",
            "pool_worker": worker,
            "latency_ms": rtt_ms,
            "extranonce1": extranonce1,
            "stratum_difficulty": difficulty,
            "stratum_subscribed": subscribed,
            "stratum_authorized": authorized,
        }
    finally:
        try:
            sock.close()
        except OSError:
            pass


def parse_http_miner_json(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Normalize generic miner, GPU (T-Rex/LolMiner/NVML), or AI Compute HTTP JSON responses."""
    if any(k in payload for k in ("SUMMARY", "STATS", "summary", "stats")):
        return parse_cgminer_response(json.dumps(payload))

    # Ollama (/api/tags) or OpenAI/vLLM (/v1/models) AI Inference node
    if isinstance(payload.get("models"), list) or (payload.get("object") == "list" and isinstance(payload.get("data"), list)):
        models_list = payload.get("models") if isinstance(payload.get("models"), list) else payload.get("data", [])
        model_names = [
            str(m.get("name") or m.get("id") or "")
            for m in models_list
            if isinstance(m, dict)
        ]
        count = len(models_list)
        label = f"{count} AI Model{'s' if count != 1 else ''} Ready" if count else "AI Engine Idle"
        return {
            "online": True,
            "status": "AI_READY" if count else "IDLE",
            "detected_model": model_names[0] if model_names else "AI Inference GPU Node",
            "hashrate": float(count),
            "hashrate_display": label,
            "hashrate_unit": "models",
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
        }

    # Multi-GPU JSON summary (T-Rex / LolMiner / NVML Exporter)
    if isinstance(payload.get("gpus"), list) and payload["gpus"]:
        gpu_rows = [g for g in payload["gpus"] if isinstance(g, dict)]
        temps = [round(float(g.get("temperature")), 1) for g in gpu_rows if isinstance(g.get("temperature"), (int, float))]
        fans = [int(g.get("fan_speed")) for g in gpu_rows if isinstance(g.get("fan_speed"), (int, float))]
        powers = [float(g.get("power")) for g in gpu_rows if isinstance(g.get("power"), (int, float))]
        hr_sum = sum(float(g.get("hashrate")) for g in gpu_rows if isinstance(g.get("hashrate"), (int, float)))
        hr_display = payload.get("hashrate_display")
        if not hr_display:
            if hr_sum >= 1_000_000:
                hr_display = f"{hr_sum / 1_000_000:.2f} MH/s"
            elif hr_sum > 0:
                hr_display = f"{hr_sum:.2f} H/s"
            else:
                hr_display = f"{len(gpu_rows)} GPU{'s' if len(gpu_rows) != 1 else ''} Active"
        first_name = str(gpu_rows[0].get("name") or payload.get("model") or "GPU Compute Node").strip()
        return {
            "online": True,
            "status": str(payload.get("status") or "ONLINE").upper(),
            "detected_model": first_name,
            "hashrate": round(hr_sum, 2) if hr_sum > 0 else float(len(gpu_rows)),
            "hashrate_display": str(hr_display),
            "hashrate_unit": str(payload.get("hashrate_unit") or ("H/s" if hr_sum > 0 else "GPUs")),
            "temps_c": temps,
            "temp_max_c": round(max(temps), 1) if temps else None,
            "temp_avg_c": round(sum(temps) / len(temps), 1) if temps else None,
            "fans_rpm": fans,
            "fan_avg_rpm": round(sum(fans) / len(fans)) if fans else None,
            "power_w": round(sum(powers), 1) if powers else None,
            "accepted_shares": payload.get("accepted_count") or payload.get("accepted_shares"),
            "rejected_shares": payload.get("rejected_count") or payload.get("rejected_shares"),
            "hw_errors": payload.get("hw_errors"),
            "uptime_sec": payload.get("uptime"),
            "pool_url": (payload.get("active_pool") or {}).get("url") if isinstance(payload.get("active_pool"), dict) else payload.get("pool_url"),
            "pool_worker": (payload.get("active_pool") or {}).get("user") if isinstance(payload.get("active_pool"), dict) else payload.get("pool_worker"),
        }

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
        "target": parsed["target"],
        "device_kind": str(miner.get("device_kind") or "asic").strip().lower(),
        "workload_mode": str(miner.get("workload_mode") or "mining").strip().lower(),
        "compute_provider": str(miner.get("compute_provider") or "").strip() or None,
        "vram_gb": miner.get("vram_gb"),
        "power_limit_w": miner.get("power_limit_w"),
        "wallet_masked": miner.get("wallet_masked"),
        "has_secret": bool(miner.get("has_secret", False)),
        "model": str(miner.get("model") or "Antminer / ASIC").strip(),
        "owner_id": miner.get("owner_id"),
        "owner_email": miner.get("owner_email"),
        "enabled": bool(miner.get("enabled", True)),
        "pool_worker": miner.get("pool_worker") or miner.get("worker"),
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
        if protocol in ("http", "ai_inference", "compute_rental", "nvml_http"):
            url = base["target"] if base["target"].startswith(("http://", "https://")) else f"http://{host}:{port}/api/v1/summary"
            headers = {"Accept": "application/json"}
            if miner.get("api_key"):
                headers["Authorization"] = f"Bearer {miner['api_key']}"
            req = urllib.request.Request(url, headers=headers)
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
        elif protocol in ("stratum", "stratum+ssl", "nicehash"):
            connect_host = resolved_ips[0]
            parsed_data = _query_stratum_probe(
                connect_host=connect_host,
                sni_host=host,
                port=port,
                timeout=timeout,
                use_tls=bool(parsed.get("use_tls")),
                worker=str(base.get("pool_worker") or "").strip() or None,
                password=str(miner.get("password") or "x"),
                pool_url=base["target"],
                is_nicehash=(protocol == "nicehash" or "nicehash.com" in host.lower()),
            )
        else:
            connect_host = resolved_ips[0]
            raw_resp = _query_cgminer_tcp(connect_host, port, "summary+stats+pools", timeout)
            if not raw_resp.strip():
                raw_resp = _query_cgminer_tcp(connect_host, port, "summary", timeout)
            parsed_data = parse_cgminer_response(raw_resp)

        merged = {**base, **parsed_data, "error": None}
        if parsed_data.get("detected_model") and not str(miner.get("model") or "").strip():
            merged["model"] = parsed_data["detected_model"]
        elif parsed_data.get("detected_model") and protocol == "cgminer":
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


def diagnose_miner_target(
    miner: Dict[str, Any],
    timeout: float = 3.0,
    allow_loopback: Optional[bool] = None,
) -> Dict[str, Any]:
    """Run deterministic multi-step diagnostics for IP/CGMiner, Stratum/NiceHash, or HTTP targets."""
    raw_target = str(miner.get("target") or miner.get("ip") or miner.get("host") or "").strip()
    checks: List[Dict[str, Any]] = []
    loopback_allowed = bool(miner.get("allow_loopback", True)) if allow_loopback is None else bool(allow_loopback)

    try:
        parsed = parse_miner_endpoint(
            raw_target,
            port=int(miner["port"]) if miner.get("port") not in (None, "") else None,
            protocol=miner.get("protocol"),
        )
        checks.append({
            "step": "endpoint_syntax",
            "label": "Endpoint Syntax",
            "ok": True,
            "detail": f"{parsed['protocol'].upper()} → {parsed['host']}:{parsed['port']}",
        })
    except ValueError as exc:
        checks.append({"step": "endpoint_syntax", "label": "Endpoint Syntax", "ok": False, "detail": str(exc)})
        return {
            "healthy": False,
            "checks": checks,
            "diagnosis": f"Invalid target format: {exc}",
            "recommendation": "Use IP[:port] (e.g. 192.168.1.50:4028), stratum+tcp://pool:port, NiceHash host, or http://ip/stats.",
            "miner": None,
        }

    host = parsed["host"]
    port = parsed["port"]
    protocol = parsed["protocol"]
    try:
        resolved = _resolve_and_check_miner_host(host, allow_loopback=loopback_allowed)
        checks.append({
            "step": "dns_ssrf",
            "label": "DNS & SSRF Guard",
            "ok": True,
            "detail": f"Resolved {', '.join(resolved[:3])}",
        })
    except PermissionError as exc:
        checks.append({"step": "dns_ssrf", "label": "DNS & SSRF Guard", "ok": False, "detail": str(exc)})
        return {
            "healthy": False,
            "checks": checks,
            "diagnosis": str(exc),
            "recommendation": "Verify hostname resolution or use an allowed LAN/stratum target.",
            "miner": None,
        }

    started = time.perf_counter()
    try:
        s = socket.create_connection((resolved[0], port), timeout=timeout)
        s.close()
        tcp_ms = round((time.perf_counter() - started) * 1000.0, 1)
        checks.append({
            "step": "tcp_socket",
            "label": "TCP/TLS Socket",
            "ok": True,
            "detail": f"Connected in {tcp_ms} ms on port {port}",
        })
    except OSError as exc:
        checks.append({
            "step": "tcp_socket",
            "label": "TCP/TLS Socket",
            "ok": False,
            "detail": f"Port {port} unreachable ({exc})",
        })
        hint = (
            "Verify ASIC power, LAN subnet reachability, and ensure CGMiner/BMMiner API is enabled (--api-listen --api-allow W:0/0 on TCP 4028)."
            if protocol == "cgminer"
            else "Check outbound firewall permissions, Stratum port, or try TLS stratum+ssl:// if required by your pool."
        )
        return {
            "healthy": False,
            "checks": checks,
            "diagnosis": f"Socket connection failed on {host}:{port}: {exc}",
            "recommendation": hint,
            "miner": None,
        }

    probe_cfg = dict(miner)
    probe_cfg["enabled"] = True
    polled = poll_miner_ip(probe_cfg, timeout=timeout, allow_loopback=loopback_allowed)
    proto_ok = bool(polled.get("online"))
    checks.append({
        "step": "protocol_probe",
        "label": f"{protocol.upper()} Probe",
        "ok": proto_ok,
        "detail": (
            f"{polled.get('status')} · {polled.get('hashrate_display') or 'Responding'}"
            if proto_ok
            else str(polled.get("error") or "No telemetry payload returned")
        ),
    })

    if proto_ok:
        rec = (
            "Stratum endpoint subscribed cleanly; attach your Antminer worker URL to begin live share monitoring."
            if protocol in ("stratum", "stratum+ssl", "nicehash")
            else "ASIC telemetry RPC healthy and reporting live metrics."
        )
        diagnosis = f"{protocol.upper()} connection verified on {host}:{port} ({polled.get('hashrate_display')})."
    else:
        rec = (
            "TCP port responded, but API command did not return valid JSON. Confirm Antminer/WhatsMiner API whitelist permits this dashboard host."
            if protocol == "cgminer"
            else "TCP port responded, but Stratum/HTTP handshake failed. Check endpoint URL scheme and pool worker credentials."
        )
        diagnosis = f"Socket reachable on {host}:{port}, but protocol probe failed: {polled.get('error')}"

    return {
        "healthy": proto_ok,
        "checks": checks,
        "diagnosis": diagnosis,
        "recommendation": rec,
        "miner": polled,
    }
