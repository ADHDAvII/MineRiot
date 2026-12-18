#!/usr/bin/env python3
"""Local HTTP server + background monitor loop for simple_dashboard.html."""

from __future__ import annotations

import argparse
import base64
import io
import json
import mimetypes
import os
import re
import signal
import socket
import subprocess
import threading
import time
import zipfile
from collections import Counter
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, List, Optional

import iam_store
import miner_poller
import monitor
import stripe_billing

BASE_DIR = Path(__file__).resolve().parent
DASHBOARD_HTML = BASE_DIR / "simple_dashboard.html"
DASHBOARD_PID = BASE_DIR / "dashboard.pid"
RELEASES_DIR = BASE_DIR / "releases"
ICON_180 = BASE_DIR / "apple-touch-icon.png"
ICON_512 = BASE_DIR / "icon-512.png"
README_FILE = BASE_DIR / "README.md"
ZIP_STATE_FILE = BASE_DIR / "latest_zip_project.json"
MINERS_FILE = BASE_DIR / "miners.json"
MINERIOT_DIR = (
    BASE_DIR.parent / "MINERIOT"
    if (BASE_DIR.parent / "MINERIOT").exists()
    else (BASE_DIR.parent if (BASE_DIR.parent / "src" / "data" / "mockData.ts").exists() else BASE_DIR.parent / "MINERIOT")
)
MINERIOT_DIST = MINERIOT_DIR / "dist"
MINERIOT_PUBLIC = MINERIOT_DIR / "public"
MAX_ZIP_BYTES = 25 * 1024 * 1024
MAX_ZIP_ENTRY_BYTES = 512 * 1024
MAX_ZIP_DECOMPRESSED_BYTES = 50 * 1024 * 1024
MAX_ZIP_SCAN_ENTRIES = 5000
MAX_REQUEST_BYTES = 38 * 1024 * 1024
POW_SYMBOLS = {"ZEC", "XMR", "LTC", "DOGE", "BCH", "ETC", "KAS", "RVN", "BTC"}
URL_SCAN_RE = re.compile(r"https?://[^\s\"'<>`]+")
IGNORED_ZIP_PARTS = ("/.agents/", ".agents/", "/.git/", ".git/", "/node_modules/", "node_modules/", "/.vs/", ".vs/", "/.vscode/", ".vscode/", "__MACOSX", "package-lock.json", "yarn.lock")
IGNORED_URL_SUBSTRS = ("localhost", "127.0.0.1", "yourdomain.com", "example.com", "w3.org", "openapis.org", "dequelabs", "docs.npmjs.com", "registry.npmjs.org", "pypa", "answer.ai", "llms-txt.cloud", "fonts.googleapis.com", "fonts.gstatic.com")

TICKER_RE = re.compile(r"^([A-Za-z0-9]+):\s+(\$[^\s]+)\s+([^\s]+)$")
COIN_HEAD_RE = re.compile(r"^([^\s]+(?:\([^)]+\))?)\s+([^\s]+)")
REV_PROFIT_RE = re.compile(r"^(\$[-0-9.,]+)\s+(-?\$[-0-9.,]+)$")


def get_lan_ip() -> Optional[str]:
    """Detect local Wi-Fi/LAN IP address without external traffic."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("192.0.2.1", 80))
        ip = sock.getsockname()[0]
        return None if ip.startswith("127.") else ip
    except OSError:
        return None
    finally:
        sock.close()


def parse_whattomine_tickers(raw_tickers: Any) -> List[Dict[str, str]]:
    """Parse ticker chips like 'BTC: $47,651 0.9%' into structured dicts."""
    tickers: List[Dict[str, str]] = []
    for item in raw_tickers or []:
        m = TICKER_RE.match(str(item).strip())
        if m:
            tickers.append({"symbol": m.group(1), "price": m.group(2), "change": m.group(3)})
    return tickers


def parse_whattomine_asics(data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Convert WhatToMine /asics table rows into comprehensive expandable ASIC cards."""
    raw_rows = data.get("filtered_asics") or data.get("top_5_asics")
    if not isinstance(raw_rows, list):
        return None

    tickers = parse_whattomine_tickers(data.get("tickers"))
    asics: List[Dict[str, str]] = []
    for row in raw_rows:
        parts = [p.strip() for p in str(row).split("|")]
        if not parts:
            continue
        model = parts[0] if len(parts) > 0 else "ASIC"
        hashrate = parts[1] if len(parts) > 1 else ""
        efficiency = parts[2] if len(parts) > 2 else ""
        revenue = parts[3] if len(parts) > 3 else "—"
        profit = parts[4] if len(parts) > 4 else "—"
        top_coins_rev = parts[5] if len(parts) > 5 else ""
        top_coins_profit = parts[6] if len(parts) > 6 else top_coins_rev
        top_pairs = re.findall(r"([A-Za-z0-9.\-]+(?:\s+[A-Za-z0-9.\-]+)?\s+\$[-0-9.,]+)", top_coins_profit)
        top_coin = " · ".join(top_pairs[:2]) if top_pairs else top_coins_profit[:40]
        asics.append(
            {
                "model": model,
                "hashrate": hashrate,
                "efficiency": efficiency,
                "revenue": revenue,
                "profit": profit,
                "top_coin": top_coin or "—",
                "top_coins_revenue": top_coins_rev or "—",
                "top_coins_profit": top_coins_profit or "—",
            }
        )

    return {"tickers": tickers, "asics": asics}


def parse_whattomine_gpus(data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Convert WhatToMine /gpus table rows into comprehensive expandable GPU cards."""
    raw_rows = data.get("top_gpus")
    if not isinstance(raw_rows, list):
        return None

    gpus: List[Dict[str, str]] = []
    for row in raw_rows:
        parts = [p.strip() for p in str(row).split("|")]
        if not parts:
            continue
        model = parts[0] if len(parts) > 0 else "GPU"
        hashrate = parts[1] if len(parts) > 1 else ""
        price_breakeven = parts[2] if len(parts) > 2 else "—"
        efficiency = parts[3] if len(parts) > 3 else ""
        revenue = parts[4] if len(parts) > 4 else "—"
        profit = parts[5] if len(parts) > 5 else "—"
        top_coins_rev = parts[6] if len(parts) > 6 else ""
        top_coins_profit = parts[7] if len(parts) > 7 else top_coins_rev
        top_pairs = re.findall(r"([A-Za-z0-9.\-]+(?:\s+[A-Za-z0-9.\-]+)?\s+\$[-0-9.,]+)", top_coins_profit)
        top_coin = " · ".join(top_pairs[:2]) if top_pairs else top_coins_profit[:40]
        gpus.append(
            {
                "model": model,
                "hashrate": hashrate,
                "price_breakeven": price_breakeven,
                "efficiency": efficiency,
                "revenue": revenue,
                "profit": profit,
                "top_coin": top_coin or "—",
                "top_coins_revenue": top_coins_rev or "—",
                "top_coins_profit": top_coins_profit or "—",
            }
        )

    return {"gpus": gpus}


def parse_whattomine_data(data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Convert raw WhatToMine ticker/row strings into clean widget cards."""
    raw_tickers = data.get("tickers")
    raw_rows = data.get("top_5_coins")
    if not isinstance(raw_tickers, list) and not isinstance(raw_rows, list):
        return None

    tickers = parse_whattomine_tickers(raw_tickers)

    coins: List[Dict[str, str]] = []
    for row in raw_rows or []:
        parts = [p.strip() for p in str(row).split("|")]
        if not parts:
            continue
        head_match = COIN_HEAD_RE.match(parts[0])
        coin_name = head_match.group(1) if head_match else parts[0][:28]
        algo = head_match.group(2) if head_match else ""

        revenue = "—"
        profit = "—"
        profitability = "—"

        for segment in parts:
            rp = REV_PROFIT_RE.match(segment)
            if rp:
                revenue, profit = rp.group(1), rp.group(2)
            elif "%" in segment and "$" not in segment and segment.rstrip().endswith("%") and profitability == "—":
                profitability = segment.split()[0]

        coins.append(
            {
                "name": coin_name,
                "algo": algo,
                "revenue": revenue,
                "profit": profit,
                "profitability": profitability,
            }
        )

    return {"tickers": tickers, "coins": coins}


def _format_usd(val: Any) -> str:
    try:
        num = float(val)
    except (TypeError, ValueError):
        return "—"
    if num >= 1000:
        return f"${num:,.0f}"
    if num >= 1:
        return f"${num:,.2f}"
    if num >= 0.01:
        return f"${num:.4f}"
    return f"${num:.6f}"


def parse_crypto_markets(data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Format CoinGecko market feed into ZEC + popular + volatile crypto ticker cards."""
    raw_coins = data.get("coins")
    if not isinstance(raw_coins, list) or not raw_coins:
        return None

    cards: List[Dict[str, Any]] = []
    for c in raw_coins:
        if not isinstance(c, dict):
            continue
        sym = str(c.get("symbol") or "").upper()
        name = str(c.get("name") or sym)
        pct = float(c.get("price_change_percentage_24h") or 0.0)
        is_volatile = abs(pct) >= 3.0
        tag = "🔥 Volatile" if is_volatile else ("⛏️ PoW" if sym in POW_SYMBOLS else "★ Popular")
        cards.append(
            {
                "symbol": sym,
                "name": name,
                "price": _format_usd(c.get("current_price")),
                "change": f"{pct:+.2f}%",
                "change_num": pct,
                "high_24h": _format_usd(c.get("high_24h")),
                "low_24h": _format_usd(c.get("low_24h")),
                "tag": tag,
                "is_volatile": is_volatile,
            }
        )

    priority = {"ZEC": 0, "BTC": 1, "ETH": 2, "XMR": 3, "DOGE": 4, "LTC": 5, "SOL": 6}
    cards.sort(key=lambda x: (priority.get(x["symbol"], 50), -abs(x["change_num"])))
    return {"coins": cards}


def _is_ignored_zip_path(name: str) -> bool:
    norm = "/" + name.lstrip("/")
    return any(part in norm for part in IGNORED_ZIP_PARTS)


def _is_useful_url(url: str) -> bool:
    lower = url.lower()
    return not any(bad in lower for bad in IGNORED_URL_SUBSTRS)


def parse_mineriot_live(data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Parse rendered text from MINERIOT live web app (mineriotadhd.web.app)."""
    raw = data.get("page_text")
    if not isinstance(raw, str) or "MINERIOT" not in raw:
        return None

    lines = [line.strip() for line in raw.splitlines() if line.strip()]

    def after_label(prefix: str, offset: int = 1) -> str:
        for idx, line in enumerate(lines):
            if line.lower().startswith(prefix.lower()) and idx + offset < len(lines):
                return lines[idx + offset]
        return "—"

    rigs: List[Dict[str, str]] = []
    for idx, line in enumerate(lines):
        if line in ("Z15-Alpha", "Z15-Bravo", "Z15-Pro-Alpha", "Z15-Pro-Bravo"):
            block = lines[idx : idx + 12]
            meta = next((b for b in block if "Bitmain Antminer" in b), "")
            speed = next((block[i + 1] for i, b in enumerate(block) if b == "SPEED" and i + 1 < len(block)), "—")
            temp = next((block[i + 1] for i, b in enumerate(block) if b == "TEMP / FANS" and i + 1 < len(block)), "—")
            fan = next((block[i + 2] for i, b in enumerate(block) if b == "TEMP / FANS" and i + 2 < len(block)), "")
            power = next((block[i + 1] for i, b in enumerate(block) if b == "POWER" and i + 1 < len(block)), "—")
            rigs.append({
                "name": line,
                "meta": meta,
                "speed": speed,
                "temp_fans": f"{temp} {fan}".strip(),
                "power": power,
            })

    profit_val = after_label("ACTUAL PROFITABILITY / 24H", 1)
    profit_sub = after_label("ACTUAL PROFITABILITY / 24H", 2)
    speed_val = after_label("TOTAL RIG SPEED", 1)
    speed_sub = after_label("TOTAL RIG SPEED", 2)
    bal_val = after_label("UNPAID MINING BALANCE", 1)
    bal_sub = after_label("UNPAID MINING BALANCE", 2)
    has_pro = any("Z15 Pro" in (r.get("meta") or "") or "Z15-Pro" in r.get("name", "") for r in rigs)
    facility_label = (
        "Tiwaripur, Prayagraj Node • 2x Bitmain Antminer Z15 Pro"
        if has_pro
        else "Tiwaripur, Prayagraj Node • 2x Bitmain Antminer Z15"
    )

    return {
        "facility": facility_label,
        "rigs_status": next((l for l in lines if "/ 2 Mining" in l), "Online"),
        "next_payout": after_label("NEXT PAYOUT:", 1),
        "total_speed": f"{speed_val} ({speed_sub})",
        "profit_24h": f"{profit_val} ({profit_sub})",
        "unpaid_balance": f"{bal_val} ({bal_sub})",
        "daily_power_cost": after_label("Daily Power Cost:", 1),
        "monthly_bill": after_label("Monthly Projected Bill:", 1),
        "rigs": rigs,
    }


def get_cloned_mineriot_summary() -> Optional[Dict[str, Any]]:
    """Read verified metadata from the local cloned MINERIOT repository."""
    if not MINERIOT_DIR.exists():
        return None
    pkg_path = MINERIOT_DIR / "package.json"
    fb_path = MINERIOT_DIR / ".firebaserc"
    readme_path = MINERIOT_DIR / "README.md"
    mock_path = MINERIOT_DIR / "src" / "data" / "mockData.ts"

    pkg = json.loads(pkg_path.read_text(encoding="utf-8")) if pkg_path.exists() else {}
    fb = json.loads(fb_path.read_text(encoding="utf-8")) if fb_path.exists() else {}
    project_id = (fb.get("projects") or {}).get("default", "mineriotadhd")
    readme_lines = readme_path.read_text(encoding="utf-8").splitlines() if readme_path.exists() else []
    overview = " ".join(l.strip() for l in readme_lines[1:6] if l.strip())[:320]
    mock_text = mock_path.read_text(encoding="utf-8") if mock_path.exists() else ""
    is_z15_pro = "Bitmain Antminer Z15 Pro" in mock_text

    commit_sha = ""
    try:
        commit_sha = subprocess.check_output(
            ["git", "-C", str(MINERIOT_DIR), "rev-parse", "--short", "HEAD"],
            text=True,
            timeout=2,
        ).strip()
    except Exception:
        commit_sha = ""

    deps = list((pkg.get("dependencies") or {}).keys())[:6]
    fleet_model = (
        "2x Bitmain Antminer Z15 Pro (1,680 kSol/s · 5,120W)"
        if is_z15_pro
        else "2x Bitmain Antminer Z15 (840 kSol/s · 3,020W)"
    )
    return {
        "repo_url": "https://github.com/aviiiiiiiiii/MINERIOT.git",
        "live_url": f"https://{project_id}.web.app",
        "firebase_project": project_id,
        "fleet_model": fleet_model,
        "commit": commit_sha or "local",
        "stack": ", ".join(deps),
        "overview": overview,
        "note": f"Local Git repo ({commit_sha or 'updated'}) models {fleet_model}; live mineriotadhd.web.app SPA updates once deployed to Firebase.",
    }


def _atomic_write_text(target: Path, text: str) -> None:
    tmp_path = target.with_name(f".{target.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    tmp_path.write_text(text, encoding="utf-8")
    os.replace(tmp_path, target)


def _is_safe_zip_member(info: zipfile.ZipInfo) -> bool:
    if info.is_dir():
        return False
    mode = (info.external_attr >> 16) & 0o170000
    if mode == 0o120000:  # symlink
        return False
    parts = Path(info.filename.replace("\\", "/")).parts
    if not parts or parts[0].startswith(("/", "\\")) or ".." in parts:
        return False
    return not _is_ignored_zip_path(info.filename)


def analyze_zip_bytes(filename: str, raw_bytes: bytes) -> Dict[str, Any]:
    """Safely inspect a locally uploaded project .zip, skipping agent/vendor caches and zip bombs."""
    if len(raw_bytes) > MAX_ZIP_BYTES:
        raise ValueError("ZIP file exceeds the 25 MB limit.")

    ext_counts: Counter[str] = Counter()
    detected_urls: List[str] = []
    seen_urls = set()
    json_cards: List[Dict[str, str]] = []
    readme_preview = ""
    file_names: List[str] = []
    total_decompressed = 0

    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
        raw_infos = zf.infolist()
        if len(raw_infos) > MAX_ZIP_SCAN_ENTRIES:
            raise ValueError("ZIP archive contains too many entries.")
        all_infos = [i for i in raw_infos if _is_safe_zip_member(i)]
        # Prioritize root configs & README before deep source files
        all_infos.sort(key=lambda i: (i.filename.count("/"), i.filename))
        for info in all_infos[:250]:
            file_names.append(info.filename)
            ext = Path(info.filename).suffix.lower() or Path(info.filename).name.lower()
            ext_counts[ext] += 1

            if info.file_size > MAX_ZIP_ENTRY_BYTES:
                continue
            if not (ext in {".json", ".md", ".txt", ".py", ".js", ".ts", ".tsx", ".mjs", ".kt", ".yaml", ".yml", ".env"} or Path(info.filename).name in {".firebaserc", ".env.example"}):
                continue

            with zf.open(info, "r") as member_fh:
                entry_bytes = member_fh.read(MAX_ZIP_ENTRY_BYTES + 1)
            if len(entry_bytes) > MAX_ZIP_ENTRY_BYTES:
                continue
            total_decompressed += len(entry_bytes)
            if total_decompressed > MAX_ZIP_DECOMPRESSED_BYTES:
                raise ValueError("ZIP decompressed payload exceeds safety limit.")
            text = entry_bytes.decode("utf-8", errors="replace")
            for url in URL_SCAN_RE.findall(text):
                clean_url = url.rstrip(".,);]}>")
                if _is_useful_url(clean_url) and clean_url not in seen_urls and len(detected_urls) < 8:
                    seen_urls.add(clean_url)
                    detected_urls.append(clean_url)

            base_lower = Path(info.filename).name.lower()
            if base_lower.startswith("readme") and not readme_preview:
                readme_preview = " ".join(l.strip() for l in text.splitlines()[:8] if l.strip())[:280]

            if (ext == ".json" or base_lower == ".firebaserc") and len(json_cards) < 6:
                try:
                    parsed_json = json.loads(text)
                    if base_lower == ".firebaserc" and isinstance(parsed_json, dict):
                        proj = (parsed_json.get("projects") or {}).get("default")
                        if proj:
                            hosted_url = f"https://{proj}.web.app"
                            if hosted_url not in seen_urls:
                                seen_urls.add(hosted_url)
                                detected_urls.insert(0, hosted_url)
                    summary = (
                        f"{len(parsed_json)} keys: {', '.join(list(parsed_json.keys())[:5])}"
                        if isinstance(parsed_json, dict)
                        else f"Array ({len(parsed_json)} items)"
                    )
                    json_cards.append(
                        {
                            "file": info.filename,
                            "summary": summary,
                            "details": json.dumps(parsed_json, indent=2, ensure_ascii=False)[:600],
                        }
                    )
                except json.JSONDecodeError:
                    pass

    return {
        "filename": filename,
        "total_files": len(all_infos),
        "top_types": ", ".join(f"{ext}: {cnt}" for ext, cnt in ext_counts.most_common(5)),
        "sample_files": file_names[:12],
        "detected_urls": detected_urls,
        "json_cards": json_cards,
        "readme_preview": readme_preview,
        "uploaded_at": time.strftime("%Y-%m-%d %H:%M:%S"),
    }


def build_dashboard_payload(
    config_path: Path,
    snapshot_path: Path,
    is_refreshing: bool,
    next_refresh_in_sec: int,
    port: int,
    live_miners: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Assemble enriched snapshot state for the browser widgets UI."""
    config = monitor.load_config(config_path) if config_path.exists() else {"interval_seconds": 120, "sites": []}
    snapshot = {}
    if snapshot_path.exists():
        snapshot = json.loads(snapshot_path.read_text(encoding="utf-8"))

    sites_out: List[Dict[str, Any]] = []
    for item in snapshot.get("results", []):
        enriched = dict(item)
        raw_data = item.get("data") or {}
        parsed_asics = parse_whattomine_asics(raw_data)
        parsed_gpus = parse_whattomine_gpus(raw_data)
        parsed_markets = parse_crypto_markets(raw_data)
        parsed_mineriot = parse_mineriot_live(raw_data)
        if parsed_asics and (parsed_asics["tickers"] or parsed_asics["asics"]):
            enriched["parsed_asics"] = parsed_asics
        elif parsed_gpus and parsed_gpus["gpus"]:
            enriched["parsed_gpus"] = parsed_gpus
        elif parsed_markets and parsed_markets["coins"]:
            enriched["parsed_markets"] = parsed_markets
        elif parsed_mineriot:
            enriched["parsed_mineriot"] = parsed_mineriot
        else:
            parsed = parse_whattomine_data(raw_data)
            if parsed and (parsed["tickers"] or parsed["coins"]):
                enriched["parsed_whattomine"] = parsed
        sites_out.append(enriched)

    zip_project = None
    if ZIP_STATE_FILE.exists():
        try:
            zip_project = json.loads(ZIP_STATE_FILE.read_text(encoding="utf-8"))
        except Exception:
            zip_project = None

    lan_ip = get_lan_ip()
    return {
        "updated_at": snapshot.get("updated_at"),
        "interval_seconds": int(config.get("interval_seconds", 120)),
        "is_refreshing": is_refreshing,
        "next_refresh_in_sec": next_refresh_in_sec,
        "lan_url": f"http://{lan_ip}:{port}" if lan_ip else None,
        "zip_project": zip_project,
        "mineriot_repo": get_cloned_mineriot_summary(),
        "live_miners": live_miners if live_miners is not None else [],
        "sites": sites_out,
    }


def stop_external_monitor_if_running() -> None:
    """Stop standalone monitor.py if active so Chrome profile never conflicts."""
    if not monitor.PID_FILE.exists():
        return
    try:
        pid = int(monitor.PID_FILE.read_text(encoding="utf-8").strip())
        if pid != os.getpid():
            os.kill(pid, signal.SIGTERM)
            time.sleep(0.8)
    except (ValueError, ProcessLookupError, PermissionError, OSError):
        pass


class MonitorCoordinator:
    """Thread-safe coordinator owning background reloads, miner IP polling, IAM store, and triggers."""

    def __init__(
        self,
        config_path: Path,
        snapshot_path: Path,
        port: int,
        miners_path: Path = MINERS_FILE,
        iam: Optional[iam_store.IamStore] = None,
    ) -> None:
        self.config_path = config_path
        self.snapshot_path = snapshot_path
        self.miners_path = miners_path
        self.port = port
        self.iam = iam or iam_store.IamStore()
        self._lock = threading.Lock()
        self._state_lock = threading.Lock()
        self._miners_lock = threading.Lock()
        self._zip_lock = threading.Lock()
        self._wake = threading.Event()
        self._stop = threading.Event()
        self._refreshing = False
        self._last_poll_ts = 0.0
        self._refresh_generation = 0
        self._hashes: Dict[str, str] = {}
        self._live_miners: List[Dict[str, Any]] = []
        self._miners_polled_at: Optional[str] = None
        self._browser = monitor.BrowserWorkerClient()
        self._thread = threading.Thread(target=self._run_loop, daemon=True)

    def start(self) -> None:
        stop_external_monitor_if_running()
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        self._wake.set()
        self._thread.join(timeout=4)
        with self._lock:
            self._browser.close()

    def trigger_refresh(self) -> None:
        with self._state_lock:
            self._last_poll_ts = 0.0
            self._refresh_generation += 1
        self._wake.set()

    def _visible_to_actor(
        self,
        items: List[Dict[str, Any]],
        actor: Optional[Dict[str, Any]],
        *,
        include_all_for_admin: bool = False,
    ) -> List[Dict[str, Any]]:
        if actor is None:
            return list(items)
        if include_all_for_admin and actor.get("role") in iam_store.ADMIN_ROLES:
            return list(items)
        uid = actor.get("id")
        return [m for m in items if m.get("owner_id") == uid]

    def poll_miners_now(self, actor: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
        """Poll all enabled real ASIC/GPU IPs concurrently using decrypted vault credentials in memory."""
        with self._miners_lock:
            configured = miner_poller.load_miners(self.miners_path)
        runtime_targets: List[Dict[str, Any]] = []
        for item in configured:
            entry = dict(item)
            dev_id = entry.get("id") or f"{entry.get('ip')}:{entry.get('port', 4028)}"
            try:
                sec = self.iam.decrypt_device_secret(str(dev_id))
                if sec:
                    if sec.get("api_key"):
                        entry["api_key"] = sec["api_key"]
                    if sec.get("password"):
                        entry["password"] = sec["password"]
            except Exception:  # noqa: BLE001
                pass
            runtime_targets.append(entry)
        polled = miner_poller.poll_all_miners(runtime_targets)
        with self._miners_lock:
            current_ids = {m.get("id") or f"{m.get('ip')}:{m.get('port', 4028)}" for m in miner_poller.load_miners(self.miners_path)}
            self._live_miners = [m for m in polled if m.get("id") in current_ids]
            self._miners_polled_at = time.strftime("%Y-%m-%d %H:%M:%S")
            visible = self._visible_to_actor(self._live_miners, actor)
        return visible

    def get_live_miners(
        self,
        actor: Optional[Dict[str, Any]] = None,
        *,
        include_all_for_admin: bool = False,
    ) -> Dict[str, Any]:
        with self._miners_lock:
            configured = miner_poller.load_miners(self.miners_path)
            if not configured:
                return {"miners": [], "polled_at": self._miners_polled_at}
            if not self._live_miners:
                miners_out = [
                    {
                        "id": m.get("id") or f"{m.get('ip')}:{m.get('port', 4028)}",
                        "name": m.get("name") or m.get("ip"),
                        "ip": m.get("ip"),
                        "port": m.get("port", 4028),
                        "protocol": m.get("protocol", "cgminer"),
                        "target": m.get("target") or m.get("ip"),
                        "device_kind": m.get("device_kind", "asic"),
                        "workload_mode": m.get("workload_mode", "mining"),
                        "compute_provider": m.get("compute_provider"),
                        "vram_gb": m.get("vram_gb"),
                        "power_limit_w": m.get("power_limit_w"),
                        "wallet_masked": m.get("wallet_masked"),
                        "has_secret": bool(m.get("has_secret", False)),
                        "model": m.get("model", "Antminer / ASIC"),
                        "pool_worker": m.get("pool_worker"),
                        "owner_id": m.get("owner_id"),
                        "owner_email": m.get("owner_email"),
                        "enabled": bool(m.get("enabled", True)),
                        "online": False,
                        "status": "DISCONNECTED" if not m.get("enabled", True) else "PENDING",
                        "hashrate_display": "—",
                        "temps_c": [],
                        "fans_rpm": [],
                        "error": "Disconnected by account/admin control" if not m.get("enabled", True) else None,
                    }
                    for m in configured
                ]
            else:
                miners_out = list(self._live_miners)
            return {
                "miners": self._visible_to_actor(
                    miners_out,
                    actor,
                    include_all_for_admin=include_all_for_admin,
                ),
                "polled_at": self._miners_polled_at,
            }

    def add_miner(
        self,
        name: str,
        target: str,
        port: Optional[int] = None,
        protocol: Optional[str] = None,
        model: str = "Bitmain Antminer Z15 Pro",
        worker: Optional[str] = None,
        password: str = "x",
        actor: Optional[Dict[str, Any]] = None,
        *,
        device_kind: str = "asic",
        workload_mode: str = "mining",
        compute_provider: Optional[str] = None,
        vram_gb: Optional[int] = None,
        power_limit_w: Optional[int] = None,
        wallet_address: Optional[str] = None,
        api_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        parsed = miner_poller.parse_miner_endpoint(target, port=port, protocol=protocol)
        is_admin = actor is None or actor.get("role") in iam_store.ADMIN_ROLES
        ssrf_err = miner_poller.check_safe_miner_host(parsed["host"], allow_loopback=is_admin)
        if ssrf_err:
            raise PermissionError(ssrf_err)

        kind = "gpu" if str(device_kind or "").strip().lower() == "gpu" else "asic"
        workload = str(workload_mode or ("ai_inference" if kind == "gpu" else "mining")).strip().lower()
        if workload not in ("mining", "ai_inference", "compute_rental", "hybrid"):
            workload = "ai_inference" if kind == "gpu" else "mining"

        miner_id = f"{parsed['host']}:{parsed['port']}"
        owner_id = actor.get("id") if actor else None
        owner_email = iam_store._actor_label(actor) if actor else None
        secret_payload: Dict[str, Any] = {}
        if password and password != "x":
            secret_payload["password"] = password
        if api_key and api_key.strip():
            secret_payload["api_key"] = api_key.strip()
        wallet_masked = self.iam.set_device_secret(
            miner_id,
            owner_id,
            secret_payload,
            wallet_address=wallet_address,
        )
        secret_meta = self.iam.get_device_secret_meta(miner_id)
        entry = {
            "id": miner_id,
            "name": name or parsed["host"],
            "ip": parsed["host"],
            "port": parsed["port"],
            "protocol": parsed["protocol"],
            "target": parsed["target"],
            "device_kind": kind,
            "workload_mode": workload,
            "compute_provider": (compute_provider or "").strip() or None,
            "vram_gb": int(vram_gb) if vram_gb not in (None, "") else None,
            "power_limit_w": int(power_limit_w) if power_limit_w not in (None, "") else None,
            "wallet_masked": wallet_masked or secret_meta.get("walletMasked"),
            "has_secret": bool(secret_meta.get("hasSecret")),
            "model": model or ("NVIDIA GPU Compute Node" if kind == "gpu" else "Bitmain Antminer Z15 Pro"),
            "pool_worker": worker.strip() if isinstance(worker, str) and worker.strip() else None,
            "owner_id": owner_id,
            "owner_email": owner_email,
            "allow_loopback": bool(is_admin),
            "enabled": True,
        }
        # Probe with optional runtime secret without persisting plaintext credentials to miners.json
        probe_entry = {**entry, "password": password or "x", "api_key": (api_key or "").strip() or None}
        with self._miners_lock:
            existing = miner_poller.load_miners(self.miners_path)
            for item in existing:
                item_id = item.get("id") or f"{item.get('ip')}:{item.get('port', 4028)}"
                if item_id == miner_id and not is_admin and item.get("owner_id") != owner_id:
                    raise PermissionError("This endpoint is already registered by another operator")
            filtered = [m for m in existing if (m.get("id") or f"{m.get('ip')}:{m.get('port', 4028)}") != miner_id]
            filtered.append(entry)
            miner_poller.save_miners(self.miners_path, filtered)

        polled = miner_poller.poll_miner_ip(probe_entry, allow_loopback=bool(is_admin))
        with self._miners_lock:
            still_configured = any(
                (m.get("id") or f"{m.get('ip')}:{m.get('port', 4028)}") == miner_id
                for m in miner_poller.load_miners(self.miners_path)
            )
            if still_configured:
                cached = [m for m in self._live_miners if m.get("id") != miner_id]
                cached.append(polled)
                self._live_miners = cached
                self._miners_polled_at = time.strftime("%Y-%m-%d %H:%M:%S")
        if actor:
            self.iam.record_audit(
                iam_store._actor_label(actor),
                f"{kind.upper()}_ADDED",
                f"{miner_id} ({entry['name']} · {entry['protocol']} · {workload})",
            )
        return polled

    def update_miner(
        self,
        miner_id: str,
        actor: Optional[Dict[str, Any]] = None,
        *,
        name: Optional[str] = None,
        model: Optional[str] = None,
        protocol: Optional[str] = None,
        target: Optional[str] = None,
        worker: Optional[str] = None,
        workload_mode: Optional[str] = None,
        compute_provider: Optional[str] = None,
        vram_gb: Optional[int] = None,
        power_limit_w: Optional[int] = None,
        wallet_address: Optional[str] = None,
        api_key: Optional[str] = None,
        password: Optional[str] = None,
        enabled: Optional[bool] = None,
    ) -> Dict[str, Any]:
        needle = miner_id.strip()
        is_admin = actor is None or actor.get("role") in iam_store.ADMIN_ROLES
        updated_entry: Optional[Dict[str, Any]] = None

        with self._miners_lock:
            existing = miner_poller.load_miners(self.miners_path)
            next_list: List[Dict[str, Any]] = []
            for item in existing:
                item_id = item.get("id") or f"{item.get('ip')}:{item.get('port', 4028)}"
                if item_id == needle or item.get("ip") == needle:
                    if not is_admin and item.get("owner_id") != (actor or {}).get("id"):
                        raise PermissionError("You can only configure your own devices")
                    m_copy = dict(item)
                    if target and target.strip():
                        parsed = miner_poller.parse_miner_endpoint(target.strip(), protocol=protocol or m_copy.get("protocol"))
                        ssrf_err = miner_poller.check_safe_miner_host(parsed["host"], allow_loopback=is_admin)
                        if ssrf_err:
                            raise PermissionError(ssrf_err)
                        m_copy["ip"] = parsed["host"]
                        m_copy["port"] = parsed["port"]
                        m_copy["protocol"] = parsed["protocol"]
                        m_copy["target"] = parsed["target"]
                    elif protocol and protocol.strip():
                        m_copy["protocol"] = protocol.strip().lower()
                    if name is not None and name.strip():
                        m_copy["name"] = name.strip()
                    if model is not None and model.strip():
                        m_copy["model"] = model.strip()
                    if worker is not None:
                        m_copy["pool_worker"] = worker.strip() or None
                    if workload_mode is not None and workload_mode.strip():
                        w = workload_mode.strip().lower()
                        if w in ("mining", "ai_inference", "compute_rental", "hybrid"):
                            m_copy["workload_mode"] = w
                    if compute_provider is not None:
                        m_copy["compute_provider"] = compute_provider.strip() or None
                    if vram_gb not in (None, ""):
                        m_copy["vram_gb"] = int(vram_gb)
                    if power_limit_w not in (None, ""):
                        m_copy["power_limit_w"] = int(power_limit_w)
                    if enabled is not None:
                        m_copy["enabled"] = bool(enabled)

                    secret_patch: Dict[str, Any] = {}
                    if password and password != "x":
                        secret_patch["password"] = password
                    if api_key and api_key.strip():
                        secret_patch["api_key"] = api_key.strip()
                    masked = self.iam.set_device_secret(
                        str(m_copy.get("id") or item_id),
                        m_copy.get("owner_id"),
                        secret_patch,
                        wallet_address=wallet_address,
                    )
                    meta = self.iam.get_device_secret_meta(str(m_copy.get("id") or item_id))
                    m_copy["wallet_masked"] = masked or m_copy.get("wallet_masked") or meta.get("walletMasked")
                    m_copy["has_secret"] = bool(meta.get("hasSecret") or m_copy.get("has_secret"))
                    updated_entry = m_copy
                    next_list.append(m_copy)
                else:
                    next_list.append(item)
            if updated_entry is None:
                raise ValueError("Device not found")
            miner_poller.save_miners(self.miners_path, next_list)

        probe_cfg = dict(updated_entry)
        try:
            sec = self.iam.decrypt_device_secret(str(updated_entry.get("id")))
            if sec:
                if sec.get("api_key"):
                    probe_cfg["api_key"] = sec["api_key"]
                if sec.get("password"):
                    probe_cfg["password"] = sec["password"]
        except Exception:  # noqa: BLE001
            pass
        polled = miner_poller.poll_miner_ip(probe_cfg, allow_loopback=bool(updated_entry.get("allow_loopback", is_admin)))
        with self._miners_lock:
            cached = [m for m in self._live_miners if m.get("id") != updated_entry.get("id")]
            cached.append(polled)
            self._live_miners = cached
            self._miners_polled_at = time.strftime("%Y-%m-%d %H:%M:%S")
        if actor:
            self.iam.record_audit(
                iam_store._actor_label(actor),
                f"{str(updated_entry.get('device_kind') or 'asic').upper()}_CONFIGURED",
                f"{updated_entry.get('id')} ({updated_entry.get('workload_mode')})",
            )
        return polled

    def diagnose_miner(
        self,
        target: str,
        port: Optional[int] = None,
        protocol: Optional[str] = None,
        worker: Optional[str] = None,
        name: Optional[str] = None,
        actor: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        is_admin = actor is None or actor.get("role") in iam_store.ADMIN_ROLES
        report = miner_poller.diagnose_miner_target(
            {
                "target": target,
                "port": port,
                "protocol": protocol,
                "worker": worker,
                "name": name or target,
            },
            timeout=3.0,
            allow_loopback=bool(is_admin),
        )
        if actor:
            self.iam.record_audit(iam_store._actor_label(actor), "MINER_DIAGNOSED", f"{target} (healthy={report.get('healthy')})")
        return report

    def toggle_miner_enabled(
        self,
        miner_id: str,
        enabled: bool,
        actor: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        needle = miner_id.strip()
        is_admin = actor is None or actor.get("role") in iam_store.ADMIN_ROLES
        target_entry: Optional[Dict[str, Any]] = None

        with self._miners_lock:
            existing = miner_poller.load_miners(self.miners_path)
            updated: List[Dict[str, Any]] = []
            for m in existing:
                item_id = m.get("id") or f"{m.get('ip')}:{m.get('port', 4028)}"
                if item_id == needle or m.get("ip") == needle:
                    if not is_admin and m.get("owner_id") != (actor or {}).get("id"):
                        raise PermissionError("You can only connect or disconnect your own miner devices")
                    m_copy = dict(m)
                    m_copy["enabled"] = bool(enabled)
                    target_entry = m_copy
                    updated.append(m_copy)
                else:
                    updated.append(m)
            if target_entry is None:
                raise ValueError("Miner not found")
            miner_poller.save_miners(self.miners_path, updated)

        polled = miner_poller.poll_miner_ip(target_entry, allow_loopback=bool(target_entry.get("allow_loopback", is_admin)))
        with self._miners_lock:
            still_configured = any(
                (m.get("id") or f"{m.get('ip')}:{m.get('port', 4028)}") == target_entry.get("id")
                for m in miner_poller.load_miners(self.miners_path)
            )
            if still_configured:
                cached = [m for m in self._live_miners if m.get("id") != target_entry.get("id")]
                cached.append(polled)
                self._live_miners = cached
                self._miners_polled_at = time.strftime("%Y-%m-%d %H:%M:%S")
        if actor:
            state_label = "MINER_CONNECTED" if enabled else "MINER_DISCONNECTED"
            self.iam.record_audit(iam_store._actor_label(actor), state_label, str(target_entry.get("id")))
        return polled

    def delete_miner(self, miner_id_or_ip: str, actor: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
        needle = miner_id_or_ip.strip()
        is_admin = actor is None or actor.get("role") in iam_store.ADMIN_ROLES
        with self._miners_lock:
            existing = miner_poller.load_miners(self.miners_path)
            kept: List[Dict[str, Any]] = []
            for m in existing:
                item_id = m.get("id") or f"{m.get('ip')}:{m.get('port', 4028)}"
                matched = item_id == needle or m.get("ip") == needle or m.get("name") == needle
                if matched:
                    if not is_admin and m.get("owner_id") != (actor or {}).get("id"):
                        raise PermissionError("You can only remove your own miner devices")
                    self.iam.delete_device_secret(str(item_id))
                else:
                    kept.append(m)
            miner_poller.save_miners(self.miners_path, kept)
            self._live_miners = [
                m
                for m in self._live_miners
                if not (
                    (m.get("id") == needle or m.get("ip") == needle or m.get("name") == needle)
                    and (is_admin or m.get("owner_id") == (actor or {}).get("id"))
                )
            ]
        if actor:
            self.iam.record_audit(iam_store._actor_label(actor), "MINER_DELETED", needle)
        return self._visible_to_actor(self._live_miners, actor)

    def get_admin_overview(self) -> Dict[str, Any]:
        cfg = monitor.load_config(self.config_path) if self.config_path.exists() else {"interval_seconds": 120, "sites": []}
        snap = self.get_state(actor={"role": "admin", "id": "admin"}, include_all_for_admin=True)
        return {
            "users": self.iam.list_users(),
            "invites": self.iam.list_invites(),
            "hasFounder": self.iam.has_founder(),
            "roles": iam_store.ROLE_METADATA,
            "miners": snap.get("live_miners", []),
            "sites": [
                {
                    "name": s.get("name") or s.get("url"),
                    "url": s.get("url"),
                    "ok": s.get("ok"),
                    "error": s.get("error"),
                }
                for s in snap.get("sites", [])
            ],
            "interval_seconds": int(cfg.get("interval_seconds", 120)),
            "zip_project": snap.get("zip_project"),
            "database": self.iam.get_database_status(),
            "audit": self.iam.list_audit_logs(),
        }

    def set_interval(self, interval_seconds: int) -> None:
        with self._lock:
            cfg = monitor.load_config(self.config_path) if self.config_path.exists() else {"interval_seconds": 120, "sites": []}
            cfg["interval_seconds"] = max(10, int(interval_seconds))
            _atomic_write_text(self.config_path, json.dumps(cfg, indent=2, ensure_ascii=False))
        self._wake.set()

    def add_site(self, name: str, url: str, selector: str) -> None:
        extract = {"summary": selector} if selector else {}
        entry = {
            "name": name or url,
            "url": url,
            "type": "browser",
            "enabled": True,
            "wait_ms": 1000,
            "extract": extract,
        }
        with self._lock:
            cfg = monitor.load_config(self.config_path) if self.config_path.exists() else {"interval_seconds": 120, "sites": []}
            sites = cfg.setdefault("sites", [])
            if any(s.get("url") == url for s in sites):
                return
            sites.append(entry)
            _atomic_write_text(self.config_path, json.dumps(cfg, indent=2, ensure_ascii=False))
        self.trigger_refresh()

    def delete_site(self, name: str) -> None:
        with self._lock:
            cfg = monitor.load_config(self.config_path) if self.config_path.exists() else {"interval_seconds": 120, "sites": []}
            cfg["sites"] = [s for s in cfg.get("sites", []) if s.get("name") != name]
            _atomic_write_text(self.config_path, json.dumps(cfg, indent=2, ensure_ascii=False))
        self.trigger_refresh()

    def get_state(
        self,
        actor: Optional[Dict[str, Any]] = None,
        *,
        include_all_for_admin: bool = False,
    ) -> Dict[str, Any]:
        with self._lock:
            cfg = monitor.load_config(self.config_path) if self.config_path.exists() else {"interval_seconds": 120}
        interval = int(cfg.get("interval_seconds", 120))
        with self._state_lock:
            elapsed = int(time.monotonic() - self._last_poll_ts) if self._last_poll_ts else interval
            refreshing = self._refreshing
        remaining = max(0, interval - elapsed)
        live_info = self.get_live_miners(actor=actor, include_all_for_admin=include_all_for_admin)
        return build_dashboard_payload(
            self.config_path,
            self.snapshot_path,
            is_refreshing=refreshing,
            next_refresh_in_sec=remaining,
            port=self.port,
            live_miners=live_info["miners"],
        )

    def get_public_feed(self) -> Dict[str, Any]:
        """Return safe unauthenticated live markets, hardware benchmarks, site checks, and sanitized device monitoring statuses."""
        full = self.get_state(actor=None)
        sanitized_devices = [
            {
                "id": f"pub-{idx + 1}",
                "name": m.get("name") or f"Miner #{idx + 1}",
                "ip": "LAN Protected",
                "port": 0,
                "protocol": m.get("protocol", "cgminer"),
                "device_kind": m.get("device_kind", "asic"),
                "workload_mode": m.get("workload_mode", "mining"),
                "target": "protected",
                "model": m.get("model", "Antminer / ASIC"),
                "enabled": bool(m.get("enabled", True)),
                "online": bool(m.get("online", False)),
                "status": m.get("status", "OFFLINE"),
                "hashrate_display": m.get("hashrate_display", "—"),
                "temp_max_c": m.get("temp_max_c"),
                "fan_avg_rpm": m.get("fan_avg_rpm"),
                "power_w": m.get("power_w"),
            }
            for idx, m in enumerate(full.get("live_miners") or [])
        ]
        public_sites = []
        for site in full.get("sites", []):
            parsed_markets = site.get("parsed_markets")
            parsed_asics = site.get("parsed_asics")
            parsed_gpus = site.get("parsed_gpus")
            if parsed_markets or parsed_asics or parsed_gpus:
                public_sites.append({
                    "name": str(site.get("name") or "Live Feed"),
                    "ok": bool(site.get("ok")),
                    "parsed_markets": parsed_markets,
                    "parsed_asics": parsed_asics,
                    "parsed_gpus": parsed_gpus,
                })
        return {
            "updated_at": full.get("updated_at"),
            "interval_seconds": full.get("interval_seconds", 120),
            "is_refreshing": full.get("is_refreshing", False),
            "next_refresh_in_sec": full.get("next_refresh_in_sec", 0),
            "lan_url": None,
            "zip_project": None,
            "live_miners": sanitized_devices,
            "sites": public_sites,
        }

    def _run_once(self) -> None:
        self.poll_miners_now()
        with self._state_lock:
            self._refreshing = True
            start_gen = self._refresh_generation
        try:
            with self._lock:
                cfg = monitor.load_config(self.config_path) if self.config_path.exists() else {"sites": []}
            sites = [s for s in cfg.get("sites", []) if s.get("enabled", True)]
            needs_browser = any((s.get("type") or "html").lower() == "browser" for s in sites)
            active_browser = self._browser if needs_browser else None
            results = [monitor.check_site(s, self._hashes, browser_client=active_browser) for s in sites]
            monitor.save_snapshot(self.snapshot_path, results)
            with self._state_lock:
                if self._refresh_generation == start_gen:
                    self._last_poll_ts = time.monotonic()
        finally:
            with self._state_lock:
                self._refreshing = False

    def _run_loop(self) -> None:
        while not self._stop.is_set():
            with self._lock:
                cfg = monitor.load_config(self.config_path) if self.config_path.exists() else {"interval_seconds": 120}
            interval = max(10, int(cfg.get("interval_seconds", 120)))
            with self._state_lock:
                due = self._last_poll_ts == 0.0 or (time.monotonic() - self._last_poll_ts) >= interval
            if due:
                self._run_once()
            self._wake.wait(timeout=1.0)
            self._wake.clear()


def render_dashboard_html(is_ios: bool = False, prefer_legacy: bool = False) -> bytes:
    """Return unified MINERIOT SPA HTML (or legacy fallback); strip Android APK links on iPhone/iPad or /ios."""
    dist_index = MINERIOT_DIST / "index.html"
    target = DASHBOARD_HTML if (prefer_legacy or not dist_index.exists()) else dist_index
    html_text = target.read_text(encoding="utf-8")
    if is_ios:
        html_text = re.sub(r"<a[^>]*class=\"android-only\"[^>]*>.*?</a>", "", html_text, flags=re.S)
        html_text = re.sub(r"<body([^>]*)>", r'<body\1 data-platform="ios">', html_text, count=1)
    else:
        html_text = re.sub(r"<body([^>]*)>", r'<body\1 data-platform="web">', html_text, count=1)
    return html_text.encode("utf-8")


def _read_dist_asset(req_path: str) -> Optional[Tuple[bytes, str]]:
    """Safely serve Vite built static assets from MINERIOT/dist (or public fallback) without traversal."""
    rel = req_path.lstrip("/")
    if not rel or rel.startswith(("..", "/")) or ".." in Path(rel).parts:
        return None
    candidate: Optional[Path] = None
    for root_dir in (MINERIOT_DIST, MINERIOT_PUBLIC):
        if not root_dir.exists():
            continue
        probe = (root_dir / rel).resolve()
        try:
            if probe.is_relative_to(root_dir.resolve()) and probe.is_file():
                candidate = probe
                break
        except ValueError:
            continue
    if candidate is None:
        return None
    mime, _ = mimetypes.guess_type(str(candidate))
    if candidate.suffix == ".js":
        mime = "application/javascript; charset=utf-8"
    elif candidate.suffix == ".css":
        mime = "text/css; charset=utf-8"
    elif candidate.suffix == ".webmanifest":
        mime = "application/manifest+json; charset=utf-8"
    return candidate.read_bytes(), (mime or "application/octet-stream")


def _verify_google_id_token(id_token: str, expected_client_id: str) -> Dict[str, Any]:
    """Verify a Google GIS ID token via Google's tokeninfo endpoint."""
    import urllib.error
    import urllib.parse
    import urllib.request

    url = f"https://oauth2.googleapis.com/tokeninfo?id_token={urllib.parse.quote(id_token)}"
    req = urllib.request.Request(url, headers={"Accept": "application/json"}, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        exc.close()
        raise ValueError("Invalid or expired Google SSO token") from exc
    except Exception as exc:  # noqa: BLE001
        raise ValueError(f"Unable to verify Google SSO token: {exc}") from exc

    if not isinstance(payload, dict):
        raise ValueError("Malformed SSO token response")
    if str(payload.get("aud") or "").strip() != expected_client_id:
        raise ValueError("Google SSO token audience mismatch")
    if str(payload.get("iss") or "").strip() not in ("accounts.google.com", "https://accounts.google.com"):
        raise ValueError("Unexpected Google SSO issuer")
    verified = payload.get("email_verified")
    if verified not in (True, "true", "True", "1"):
        raise ValueError("Google account email is not verified")
    email = str(payload.get("email") or "").strip().lower()
    if not email:
        raise ValueError("Google SSO token missing email claim")
    try:
        exp = int(payload.get("exp") or 0)
    except (TypeError, ValueError) as exc:
        raise ValueError("Google SSO token missing expiration") from exc
    if exp <= int(time.time()):
        raise ValueError("Google SSO token has expired")
    return {"email": email, "name": str(payload.get("name") or "").strip()}


def make_handler(coordinator: MonitorCoordinator) -> type[BaseHTTPRequestHandler]:
    class DashboardHandler(BaseHTTPRequestHandler):
        login_failures: Dict[str, Dict[str, float]] = {}
        login_failures_lock = threading.Lock()

        def _login_throttle_key(self) -> str:
            return self.client_address[0]

        def _login_is_throttled(self) -> bool:
            now = time.monotonic()
            key = self._login_throttle_key()
            with self.login_failures_lock:
                stale = [k for k, st in self.login_failures.items() if now - st["last_failure"] > 900]
                for k in stale:
                    self.login_failures.pop(k, None)
                state = self.login_failures.get(key)
                if not state:
                    return False
                return state["count"] >= 5

        def _record_login_failure(self) -> None:
            now = time.monotonic()
            key = self._login_throttle_key()
            with self.login_failures_lock:
                state = self.login_failures.get(key)
                if not state:
                    state = {"count": 0.0, "last_failure": now}
                state["count"] += 1
                state["last_failure"] = now
                self.login_failures[key] = state

        def _clear_login_failures(self) -> None:
            key = self._login_throttle_key()
            with self.login_failures_lock:
                self.login_failures.pop(key, None)

        def _send_cors_headers(self) -> None:
            origin = self.headers.get("Origin")
            allowed_origins = {
                item.strip()
                for item in os.environ.get("MINERIOT_ALLOWED_ORIGINS", "").split(",")
                if item.strip()
            }
            if origin and origin in allowed_origins:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
                self.send_header("Access-Control-Allow-Credentials", "true")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")

        def _extract_session_token(self) -> Optional[str]:
            auth_hdr = (self.headers.get("Authorization") or "").strip()
            if auth_hdr.lower().startswith("bearer "):
                return auth_hdr[7:].strip()
            raw_cookie = self.headers.get("Cookie")
            if not raw_cookie:
                return None
            cookie = SimpleCookie()
            try:
                cookie.load(raw_cookie)
            except Exception:  # noqa: BLE001
                return None
            morsel = cookie.get(iam_store.SESSION_COOKIE_NAME)
            return morsel.value if morsel else None

        def _current_user(self) -> Optional[Dict[str, Any]]:
            return coordinator.iam.get_user_by_token(self._extract_session_token())

        def _require_user(self) -> Optional[Dict[str, Any]]:
            user = self._current_user()
            if user is None:
                self._send_json({"error": "Authentication required"}, status=HTTPStatus.UNAUTHORIZED, no_store=True)
                return None
            return user

        def _require_operator_or_admin(self) -> Optional[Dict[str, Any]]:
            user = self._require_user()
            if user is None:
                return None
            if not iam_store.has_permission(user, "miners:control"):
                self._send_json(
                    {"error": "Operator or Admin access required for device controls"},
                    status=HTTPStatus.FORBIDDEN,
                    no_store=True,
                )
                return None
            return user

        def _require_admin(self) -> Optional[Dict[str, Any]]:
            user = self._require_user()
            if user is None:
                return None
            if user.get("role") not in iam_store.ADMIN_ROLES:
                self._send_json({"error": "Admin privileges required"}, status=HTTPStatus.FORBIDDEN, no_store=True)
                return None
            return user

        def _session_cookie_header(self, token: str, clear: bool = False) -> str:
            secure = "; Secure" if os.environ.get("MINERIOT_COOKIE_SECURE", "").strip().lower() in ("1", "true", "yes") else ""
            if clear:
                return f"{iam_store.SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0{secure}"
            return (
                f"{iam_store.SESSION_COOKIE_NAME}={token}; HttpOnly; SameSite=Strict; "
                f"Path=/; Max-Age={iam_store.SESSION_TTL_SECONDS}{secure}"
            )

        def _send_security_headers(self) -> None:
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
            self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
            self.send_header(
                "Content-Security-Policy",
                "default-src 'self'; script-src 'self' 'unsafe-inline' https://js.stripe.com https://accounts.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https:; connect-src 'self' https://api.coingecko.com https://api.stripe.com https://checkout.stripe.com https://hooks.stripe.com https://r.stripe.com https://accounts.google.com https://oauth2.googleapis.com https://*.googleapis.com https://*.firebaseio.com https://*.cloudfunctions.net; frame-src https://js.stripe.com https://checkout.stripe.com https://hooks.stripe.com https://accounts.google.com; frame-ancestors 'none'; base-uri 'self'",
            )

        def _send_json(
            self,
            payload: Any,
            status: int = HTTPStatus.OK,
            cookies: Optional[List[str]] = None,
            no_store: bool = False,
        ) -> None:
            raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self._send_security_headers()
            if no_store:
                self.send_header("Cache-Control", "no-store")
            for c in cookies or []:
                self.send_header("Set-Cookie", c)
            self._send_cors_headers()
            self.end_headers()
            self.wfile.write(raw)

        def do_OPTIONS(self) -> None:  # noqa: N802
            self.send_response(HTTPStatus.NO_CONTENT)
            self._send_cors_headers()
            self.end_headers()

        def _read_raw_body(self) -> bytes:
            raw_len = self.headers.get("Content-Length") or "0"
            try:
                length = int(raw_len)
            except ValueError as exc:
                raise ValueError("Invalid Content-Length header") from exc
            if length <= 0:
                return b""
            if length > MAX_REQUEST_BYTES:
                raise ValueError("Request body exceeds maximum allowed size")
            return self.rfile.read(length)

        def _read_json(self) -> Dict[str, Any]:
            raw = self._read_raw_body()
            if not raw:
                return {}
            try:
                parsed = json.loads(raw.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                raise ValueError("Malformed JSON request body") from exc
            if not isinstance(parsed, dict):
                raise ValueError("JSON request body must be an object")
            return parsed

        def _is_csrf_origin_valid(self) -> bool:
            host = (self.headers.get("Host") or "").strip().lower()
            origin = (self.headers.get("Origin") or "").strip().lower()
            if origin:
                from urllib.parse import urlparse
                parsed = urlparse(origin)
                if not parsed.netloc:
                    return False
                allowed = {
                    item.strip().lower()
                    for item in os.environ.get("MINERIOT_ALLOWED_ORIGINS", "").split(",")
                    if item.strip()
                }
                return parsed.netloc == host or origin in allowed
            referer = (self.headers.get("Referer") or "").strip().lower()
            if referer:
                from urllib.parse import urlparse
                parsed = urlparse(referer)
                return bool(parsed.netloc and parsed.netloc == host)
            return True

        def do_GET(self) -> None:  # noqa: N802
            req_path = self.path.split("?", 1)[0]
            if req_path in ("/", "/index.html", "/ios", "/simple_dashboard.html", "/legacy"):
                ua = (self.headers.get("User-Agent") or "").lower()
                is_ios_ua = req_path == "/ios" or any(tok in ua for tok in ("iphone", "ipad", "ipod"))
                prefer_legacy = req_path in ("/legacy", "/simple_dashboard.html")
                html_bytes = render_dashboard_html(is_ios=is_ios_ua, prefer_legacy=prefer_legacy)
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(html_bytes)))
                self.send_header("Cache-Control", "no-cache")
                self._send_security_headers()
                self.end_headers()
                self.wfile.write(html_bytes)
                return
            if req_path == "/manifest.webmanifest":
                manifest = json.dumps({
                    "name": "MINERIOT • Live NOC & Telemetry",
                    "short_name": "MINERIOT",
                    "start_url": "/",
                    "display": "standalone",
                    "background_color": "#000000",
                    "theme_color": "#000000",
                    "icons": [
                        {"src": "/apple-touch-icon.png", "sizes": "180x180", "type": "image/png"},
                        {"src": "/icon-512.png", "sizes": "512x512", "type": "image/png"},
                    ],
                }).encode("utf-8")
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "application/manifest+json; charset=utf-8")
                self.send_header("Content-Length", str(len(manifest)))
                self._send_cors_headers()
                self.end_headers()
                self.wfile.write(manifest)
                return
            if req_path in ("/apple-touch-icon.png", "/icon-512.png"):
                icon_path = ICON_180 if req_path == "/apple-touch-icon.png" else ICON_512
                if not icon_path.exists():
                    self._send_json({"error": "Icon not found"}, status=HTTPStatus.NOT_FOUND)
                    return
                raw_icon = icon_path.read_bytes()
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "image/png")
                self.send_header("Content-Length", str(len(raw_icon)))
                self._send_cors_headers()
                self.end_headers()
                self.wfile.write(raw_icon)
                return
            if req_path == "/api/public-feed":
                self._send_json(coordinator.get_public_feed(), no_store=True)
                return
            if req_path == "/api/stripe/config":
                self._send_json(stripe_billing.get_stripe_settings(), no_store=True)
                return
            if req_path == "/api/stripe/subscription":
                user = self._require_user()
                if user is None:
                    return
                from urllib.parse import parse_qs, urlparse
                query = parse_qs(urlparse(self.path).query)
                session_id = (query.get("session_id") or [""])[0].strip()
                if session_id and (os.environ.get("STRIPE_SECRET_KEY") or "").strip():
                    try:
                        session_obj = stripe_billing.retrieve_checkout_session(session_id)
                        meta = session_obj.get("metadata") if isinstance(session_obj.get("metadata"), dict) else {}
                        owner_id = str(meta.get("user_id") or session_obj.get("client_reference_id") or "")
                        if owner_id and owner_id != user["id"] and user.get("role") != "admin":
                            self._send_json({"error": "Forbidden checkout session reference"}, status=HTTPStatus.FORBIDDEN, no_store=True)
                            return
                        stripe_billing.sync_checkout_session_to_store(session_obj, coordinator.iam, fallback_user=user)
                    except (stripe_billing.StripeConfigError, stripe_billing.StripeApiError):
                        pass
                sub = coordinator.iam.get_subscription_for_user(user["id"], user.get("email"))
                self._send_json({"subscription": sub, "ok": True}, no_store=True)
                return
            if req_path == "/api/auth/status":
                user = self._current_user()
                google_client_id = (
                    os.environ.get("GOOGLE_OAUTH_CLIENT_ID")
                    or os.environ.get("VITE_GOOGLE_CLIENT_ID")
                    or ""
                ).strip()
                self._send_json(
                    {
                        "iamEnabled": True,
                        "hasAdmin": coordinator.iam.has_admin(),
                        "hasFounder": coordinator.iam.has_founder(),
                        "demoEnabled": iam_store.demo_access_enabled(),
                        "currentUser": user,
                        "roles": iam_store.ROLE_METADATA,
                        "sso": {
                            "googleEnabled": bool(google_client_id),
                            "googleClientId": google_client_id,
                        },
                    },
                    no_store=True,
                )
                return
            if req_path == "/api/admin/invites":
                if self._require_admin() is None:
                    return
                self._send_json({"ok": True, "invites": coordinator.iam.list_invites()}, no_store=True)
                return
            if req_path == "/api/auth/sso/config":
                google_client_id = (
                    os.environ.get("GOOGLE_OAUTH_CLIENT_ID")
                    or os.environ.get("VITE_GOOGLE_CLIENT_ID")
                    or ""
                ).strip()
                self._send_json(
                    {
                        "googleEnabled": bool(google_client_id),
                        "googleClientId": google_client_id,
                    },
                    no_store=True,
                )
                return
            if req_path == "/api/admin/overview":
                admin = self._require_admin()
                if admin is None:
                    return
                self._send_json(coordinator.get_admin_overview(), no_store=True)
                return
            if req_path == "/api/admin/database":
                admin = self._require_admin()
                if admin is None:
                    return
                self._send_json({"ok": True, "database": coordinator.iam.get_database_status()}, no_store=True)
                return
            if req_path == "/api/snapshot":
                user = self._require_user()
                if user is None:
                    return
                self._send_json(coordinator.get_state(actor=user), no_store=True)
                return
            if req_path == "/api/miners":
                user = self._require_user()
                if user is None:
                    return
                self._send_json(coordinator.get_live_miners(actor=user), no_store=True)
                return
            if req_path in ("/apk", "/download/apk", "/apk/latest", "/apk/v2.1.5"):
                target = RELEASES_DIR / "ASIC-Telemetry-Android16-v2.1.5.apk"
                if not target.exists():
                    self._send_json({"error": "APK not found"}, status=HTTPStatus.NOT_FOUND)
                    return
                apk_bytes = target.read_bytes()
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "application/vnd.android.package-archive")
                self.send_header("Content-Disposition", 'attachment; filename="MINERIOT-Android16-v2.1.5.apk"')
                self.send_header("Content-Length", str(len(apk_bytes)))
                self._send_cors_headers()
                self.end_headers()
                self.wfile.write(apk_bytes)
                return
            if req_path in ("/apk/v1.5", "/apk/v1.6", "/apk/v1.7", "/apk/v2.1.1", "/apk/v2.1.2", "/apk/v2.1.3", "/apk/v2.1.4") or req_path.startswith("/releases/"):
                if req_path == "/apk/v1.5":
                    rel_name = "ASIC-Telemetry-Android16-v1.5.apk"
                elif req_path == "/apk/v1.6":
                    rel_name = "ASIC-Telemetry-Android16-v1.6.apk"
                elif req_path == "/apk/v1.7":
                    rel_name = "ASIC-Telemetry-Android16-v1.7.apk"
                elif req_path == "/apk/v2.1.1":
                    rel_name = "ASIC-Telemetry-Android16-v2.1.1.apk"
                elif req_path == "/apk/v2.1.2":
                    rel_name = "ASIC-Telemetry-Android16-v2.1.2.apk"
                elif req_path == "/apk/v2.1.3":
                    rel_name = "ASIC-Telemetry-Android16-v2.1.3.apk"
                elif req_path == "/apk/v2.1.4":
                    rel_name = "ASIC-Telemetry-Android16-v2.1.4.apk"
                else:
                    rel_name = Path(req_path).name
                target = RELEASES_DIR / rel_name
                if not rel_name.endswith(".apk") or not target.exists():
                    self._send_json({"error": "Release APK not found"}, status=HTTPStatus.NOT_FOUND)
                    return
                apk_bytes = target.read_bytes()
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "application/vnd.android.package-archive")
                self.send_header("Content-Disposition", f'attachment; filename="{rel_name}"')
                self.send_header("Content-Length", str(len(apk_bytes)))
                self._send_cors_headers()
                self.end_headers()
                self.wfile.write(apk_bytes)
                return
            if req_path in ("/readme", "/README.md", "/download/readme"):
                if not README_FILE.exists():
                    self._send_json({"error": "README.md not found"}, status=HTTPStatus.NOT_FOUND)
                    return
                readme_bytes = README_FILE.read_bytes()
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "text/markdown; charset=utf-8")
                self.send_header("Content-Disposition", 'attachment; filename="README.md"')
                self.send_header("Content-Length", str(len(readme_bytes)))
                self._send_cors_headers()
                self.end_headers()
                self.wfile.write(readme_bytes)
                return

            asset = _read_dist_asset(req_path)
            if asset is not None:
                raw_asset, mime = asset
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", mime)
                self.send_header("Content-Length", str(len(raw_asset)))
                if not req_path.startswith("/assets/"):
                    self.send_header("Cache-Control", "no-cache")
                self._send_cors_headers()
                self.end_headers()
                self.wfile.write(raw_asset)
                return

            self._send_json({"error": "Not found"}, status=HTTPStatus.NOT_FOUND)

        def do_POST(self) -> None:  # noqa: N802
            req_path = self.path.split("?", 1)[0]

            # Stripe webhooks carry Stripe-Signature HMAC verification rather than browser Origin cookies
            if req_path == "/api/stripe/webhook":
                webhook_secret = (os.environ.get("STRIPE_WEBHOOK_SECRET") or "").strip()
                if not webhook_secret:
                    self._send_json(
                        {"error": "STRIPE_WEBHOOK_SECRET is not configured"},
                        status=HTTPStatus.SERVICE_UNAVAILABLE,
                        no_store=True,
                    )
                    return
                sig_header = (self.headers.get("Stripe-Signature") or "").strip()
                try:
                    raw_payload = self._read_raw_body()
                except ValueError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                    return
                if not stripe_billing.verify_stripe_signature(raw_payload, sig_header, webhook_secret):
                    self._send_json({"error": "Invalid Stripe-Signature"}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                    return
                try:
                    event = json.loads(raw_payload.decode("utf-8"))
                    if not isinstance(event, dict):
                        raise ValueError("Webhook payload must be a JSON object")
                    res = stripe_billing.apply_verified_webhook_event(event, coordinator.iam)
                    self._send_json({"received": True, **res}, no_store=True)
                except ValueError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                except Exception as exc:  # noqa: BLE001
                    self._send_json({"error": f"Webhook storage/processing failure: {exc}"}, status=HTTPStatus.SERVICE_UNAVAILABLE, no_store=True)
                return

            if not self._is_csrf_origin_valid():
                self._send_json({"error": "Cross-origin request blocked"}, status=HTTPStatus.FORBIDDEN, no_store=True)
                return
            try:
                body = self._read_json()
            except ValueError as exc:
                self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                return

            # Public IAM authentication endpoints
            if req_path == "/api/auth/register-admin":
                if self._login_is_throttled():
                    self._send_json(
                        {"error": "Too many attempts. Try again later."},
                        status=HTTPStatus.TOO_MANY_REQUESTS,
                        no_store=True,
                    )
                    return
                try:
                    res = coordinator.iam.register_admin(
                        email=str(body.get("email") or ""),
                        username=str(body.get("username") or "") or None,
                        phone=str(body.get("phone") or "") or None,
                        password=str(body.get("password") or ""),
                        display_name=str(body.get("displayName") or body.get("name") or ""),
                        setup_key=str(body.get("setupKey") or ""),
                        as_founder=bool(body.get("asFounder", False)),
                        title=str(body.get("title") or "") or None,
                    )
                    self._clear_login_failures()
                    self._send_json(
                        {"ok": True, "user": res["user"]},
                        cookies=[self._session_cookie_header(res["token"])],
                        no_store=True,
                    )
                except PermissionError as exc:
                    self._record_login_failure()
                    self._send_json({"error": str(exc)}, status=HTTPStatus.FORBIDDEN, no_store=True)
                except ValueError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                return
            if req_path == "/api/auth/register":
                if self._login_is_throttled():
                    self._send_json(
                        {"error": "Too many attempts. Try again later."},
                        status=HTTPStatus.TOO_MANY_REQUESTS,
                        no_store=True,
                    )
                    return
                try:
                    res = coordinator.iam.register_user(
                        email=str(body.get("email") or ""),
                        username=str(body.get("username") or "") or None,
                        phone=str(body.get("phone") or "") or None,
                        password=str(body.get("password") or ""),
                        display_name=str(body.get("displayName") or body.get("name") or ""),
                    )
                    self._send_json(
                        {"ok": True, "user": res["user"]},
                        cookies=[self._session_cookie_header(res["token"])],
                        no_store=True,
                    )
                except PermissionError as exc:
                    self._record_login_failure()
                    self._send_json({"error": str(exc)}, status=HTTPStatus.FORBIDDEN, no_store=True)
                except ValueError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                return
            if req_path == "/api/auth/login":
                if self._login_is_throttled():
                    self._send_json(
                        {"error": "Too many failed login attempts. Try again later."},
                        status=HTTPStatus.TOO_MANY_REQUESTS,
                        no_store=True,
                    )
                    return
                try:
                    ident = str(
                        body.get("identifier")
                        or body.get("email")
                        or body.get("username")
                        or body.get("phone")
                        or ""
                    )
                    res = coordinator.iam.login(
                        identifier=ident,
                        password=str(body.get("password") or ""),
                    )
                    self._send_json(
                        {"ok": True, "user": res["user"]},
                        cookies=[self._session_cookie_header(res["token"])],
                        no_store=True,
                    )
                    self._clear_login_failures()
                except PermissionError as exc:
                    self._record_login_failure()
                    self._send_json({"error": str(exc)}, status=HTTPStatus.UNAUTHORIZED, no_store=True)
                return
            if req_path == "/api/auth/logout":
                coordinator.iam.logout(self._extract_session_token())
                self._send_json(
                    {"ok": True},
                    cookies=[self._session_cookie_header("", clear=True)],
                    no_store=True,
                )
                return
            if req_path == "/api/auth/accept-invite":
                if self._login_is_throttled():
                    self._send_json(
                        {"error": "Too many attempts. Try again later."},
                        status=HTTPStatus.TOO_MANY_REQUESTS,
                        no_store=True,
                    )
                    return
                try:
                    res = coordinator.iam.accept_invite(
                        invite_token=str(body.get("inviteToken") or body.get("token") or ""),
                        email=str(body.get("email") or ""),
                        password=str(body.get("password") or ""),
                        display_name=str(body.get("displayName") or body.get("name") or ""),
                        username=str(body.get("username") or "") or None,
                        phone=str(body.get("phone") or "") or None,
                    )
                    self._clear_login_failures()
                    self._send_json(
                        {"ok": True, "user": res["user"]},
                        cookies=[self._session_cookie_header(res["token"])],
                        no_store=True,
                    )
                except PermissionError as exc:
                    self._record_login_failure()
                    self._send_json({"error": str(exc)}, status=HTTPStatus.FORBIDDEN, no_store=True)
                except ValueError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                return
            if req_path == "/api/iam/claim-founder":
                admin = self._require_admin()
                if admin is None:
                    return
                try:
                    updated = coordinator.iam.claim_founder_cto(
                        actor=admin,
                        title=str(body.get("title") or "Founder & CTO"),
                    )
                    self._send_json({"ok": True, "user": updated}, no_store=True)
                except PermissionError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.FORBIDDEN, no_store=True)
                return
            if req_path == "/api/auth/sso/google":
                if self._login_is_throttled():
                    self._send_json(
                        {"error": "Too many attempts. Try again later."},
                        status=HTTPStatus.TOO_MANY_REQUESTS,
                        no_store=True,
                    )
                    return
                expected_client_id = (
                    os.environ.get("GOOGLE_OAUTH_CLIENT_ID")
                    or os.environ.get("VITE_GOOGLE_CLIENT_ID")
                    or ""
                ).strip()
                if not expected_client_id:
                    self._send_json(
                        {"error": "Google SSO is not configured on this server (set GOOGLE_OAUTH_CLIENT_ID)."},
                        status=HTTPStatus.SERVICE_UNAVAILABLE,
                        no_store=True,
                    )
                    return
                id_token = str(body.get("idToken") or body.get("credential") or "").strip()
                if not id_token or len(id_token) > 4096:
                    self._send_json({"error": "Missing or invalid Google ID token"}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                    return
                try:
                    info = _verify_google_id_token(id_token, expected_client_id)
                    res = coordinator.iam.login_or_register_sso(
                        email=info["email"],
                        display_name=info.get("name") or "",
                        provider="google",
                    )
                    self._clear_login_failures()
                    self._send_json(
                        {"ok": True, "user": res["user"]},
                        cookies=[self._session_cookie_header(res["token"])],
                        no_store=True,
                    )
                except PermissionError as exc:
                    self._record_login_failure()
                    self._send_json({"error": str(exc)}, status=HTTPStatus.FORBIDDEN, no_store=True)
                except ValueError as exc:
                    self._record_login_failure()
                    self._send_json({"error": str(exc)}, status=HTTPStatus.UNAUTHORIZED, no_store=True)
                return
            if req_path == "/api/auth/profile":
                user = self._require_user()
                if user is None:
                    return
                try:
                    updated = coordinator.iam.update_profile(
                        user_id=user["id"],
                        display_name=body.get("displayName"),
                        email=body.get("email"),
                        username=body.get("username"),
                        phone=body.get("phone"),
                        current_password=body.get("currentPassword"),
                        new_password=body.get("newPassword"),
                        keep_token=self._extract_session_token(),
                    )
                    self._send_json({"ok": True, "user": updated}, no_store=True)
                except PermissionError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.FORBIDDEN, no_store=True)
                except ValueError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                return

            # Admin user-management routes
            if req_path == "/api/admin/users":
                admin = self._require_admin()
                if admin is None:
                    return
                try:
                    created = coordinator.iam.admin_create_user(
                        actor=admin,
                        email=str(body.get("email") or "") or None,
                        username=str(body.get("username") or "") or None,
                        phone=str(body.get("phone") or "") or None,
                        password=str(body.get("password") or ""),
                        display_name=str(body.get("displayName") or body.get("name") or ""),
                        role=str(body.get("role") or "viewer"),
                        approved=bool(body.get("approved", True)),
                    )
                    self._send_json({"ok": True, "user": created}, no_store=True)
                except PermissionError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.FORBIDDEN, no_store=True)
                except ValueError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                return
            if req_path in ("/api/admin/users/role", "/api/admin/users/update"):
                admin = self._require_admin()
                if admin is None:
                    return
                try:
                    updated = coordinator.iam.admin_update_user(
                        actor=admin,
                        target_user_id=str(body.get("userId") or ""),
                        role=body.get("role"),
                        approved=body.get("approved"),
                        display_name=body.get("displayName"),
                        email=body.get("email"),
                        username=body.get("username"),
                        phone=body.get("phone"),
                        new_password=body.get("newPassword") or None,
                    )
                    self._send_json({"ok": True, "user": updated}, no_store=True)
                except PermissionError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.FORBIDDEN, no_store=True)
                except ValueError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                return
            if req_path == "/api/admin/users/delete":
                admin = self._require_admin()
                if admin is None:
                    return
                try:
                    coordinator.iam.admin_delete_user(actor=admin, target_user_id=str(body.get("userId") or ""))
                    self._send_json({"ok": True}, no_store=True)
                except PermissionError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.FORBIDDEN, no_store=True)
                except ValueError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                return
            if req_path == "/api/admin/invites/create":
                admin = self._require_admin()
                if admin is None:
                    return
                try:
                    created = coordinator.iam.create_invite(
                        actor=admin,
                        email=str(body.get("email") or ""),
                        role=str(body.get("role") or "viewer"),
                        title=str(body.get("title") or ""),
                        expires_hours=int(body.get("expiresHours") or 72),
                    )
                    self._send_json({"ok": True, **created}, no_store=True)
                except PermissionError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.FORBIDDEN, no_store=True)
                except (ValueError, TypeError) as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                return
            if req_path == "/api/admin/invites/revoke":
                admin = self._require_admin()
                if admin is None:
                    return
                try:
                    coordinator.iam.revoke_invite(actor=admin, invite_id=str(body.get("inviteId") or ""))
                    self._send_json({"ok": True}, no_store=True)
                except PermissionError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.FORBIDDEN, no_store=True)
                except ValueError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                return
            if req_path == "/api/admin/database/action":
                admin = self._require_admin()
                if admin is None:
                    return
                try:
                    res = coordinator.iam.run_database_maintenance(
                        actor=admin,
                        action=str(body.get("action") or "integrity_check"),
                    )
                    self._send_json({"ok": True, **res}, no_store=True)
                except ValueError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                return

            # Device & Miner controls (ASIC + GPU / AI Compute)
            if req_path == "/api/miners":
                user = self._require_operator_or_admin()
                if user is None:
                    return
                target = str(body.get("target") or body.get("ip") or "").strip()
                if not target:
                    self._send_json({"error": "Endpoint IP or URL required"}, status=HTTPStatus.BAD_REQUEST)
                    return
                try:
                    raw_port = body.get("port")
                    port_val = int(raw_port) if raw_port not in (None, "") else None
                    raw_vram = body.get("vramGb") or body.get("vram_gb")
                    raw_pwl = body.get("powerLimitW") or body.get("power_limit_w")
                    polled = coordinator.add_miner(
                        name=str(body.get("name") or "").strip(),
                        target=target,
                        port=port_val,
                        protocol=str(body.get("protocol") or "").strip() or None,
                        model=str(body.get("model") or "").strip(),
                        worker=str(body.get("worker") or body.get("pool_worker") or "").strip() or None,
                        password=str(body.get("password") or "x"),
                        actor=user,
                        device_kind=str(body.get("deviceKind") or body.get("device_kind") or "asic"),
                        workload_mode=str(body.get("workloadMode") or body.get("workload_mode") or "mining"),
                        compute_provider=str(body.get("computeProvider") or body.get("compute_provider") or "") or None,
                        vram_gb=int(raw_vram) if raw_vram not in (None, "") else None,
                        power_limit_w=int(raw_pwl) if raw_pwl not in (None, "") else None,
                        wallet_address=str(body.get("walletAddress") or body.get("wallet_address") or "") or None,
                        api_key=str(body.get("apiKey") or body.get("api_key") or "") or None,
                    )
                    self._send_json(
                        {"ok": True, "miner": polled, "miners": coordinator.get_live_miners(actor=user)["miners"]},
                        no_store=True,
                    )
                except PermissionError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.FORBIDDEN, no_store=True)
                except ValueError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                return
            if req_path == "/api/miners/update":
                user = self._require_operator_or_admin()
                if user is None:
                    return
                miner_id = str(body.get("id") or body.get("ip") or "").strip()
                if not miner_id:
                    self._send_json({"error": "Device ID is required"}, status=HTTPStatus.BAD_REQUEST)
                    return
                try:
                    raw_vram = body.get("vramGb") if "vramGb" in body else body.get("vram_gb")
                    raw_pwl = body.get("powerLimitW") if "powerLimitW" in body else body.get("power_limit_w")
                    polled = coordinator.update_miner(
                        miner_id,
                        actor=user,
                        name=body.get("name"),
                        model=body.get("model"),
                        protocol=body.get("protocol"),
                        target=body.get("target"),
                        worker=body.get("worker") if "worker" in body else body.get("pool_worker"),
                        workload_mode=body.get("workloadMode") if "workloadMode" in body else body.get("workload_mode"),
                        compute_provider=body.get("computeProvider") if "computeProvider" in body else body.get("compute_provider"),
                        vram_gb=int(raw_vram) if raw_vram not in (None, "") else None,
                        power_limit_w=int(raw_pwl) if raw_pwl not in (None, "") else None,
                        wallet_address=body.get("walletAddress") if "walletAddress" in body else body.get("wallet_address"),
                        api_key=body.get("apiKey") if "apiKey" in body else body.get("api_key"),
                        password=body.get("password"),
                        enabled=body.get("enabled") if "enabled" in body else None,
                    )
                    self._send_json(
                        {"ok": True, "miner": polled, "miners": coordinator.get_live_miners(actor=user)["miners"]},
                        no_store=True,
                    )
                except PermissionError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.FORBIDDEN, no_store=True)
                except ValueError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                return
            if req_path == "/api/miners/diagnose":
                user = self._require_operator_or_admin()
                if user is None:
                    return
                target = str(body.get("target") or body.get("ip") or "").strip()
                if not target:
                    self._send_json({"error": "Target IP or Stratum URL required"}, status=HTTPStatus.BAD_REQUEST)
                    return
                raw_port = body.get("port")
                port_val = int(raw_port) if raw_port not in (None, "") else None
                report = coordinator.diagnose_miner(
                    target=target,
                    port=port_val,
                    protocol=str(body.get("protocol") or "").strip() or None,
                    worker=str(body.get("worker") or body.get("pool_worker") or "").strip() or None,
                    name=str(body.get("name") or "").strip() or None,
                    actor=user,
                )
                self._send_json({"ok": True, **report}, no_store=True)
                return
            if req_path == "/api/miners/toggle":
                user = self._require_operator_or_admin()
                if user is None:
                    return
                miner_id = str(body.get("id") or body.get("ip") or "").strip()
                raw_enabled = body.get("enabled", True)
                if isinstance(raw_enabled, str):
                    enabled = raw_enabled.strip().lower() not in ("0", "false", "no", "off", "")
                else:
                    enabled = bool(raw_enabled)
                try:
                    polled = coordinator.toggle_miner_enabled(miner_id, enabled=enabled, actor=user)
                    self._send_json(
                        {"ok": True, "miner": polled, "miners": coordinator.get_live_miners(actor=user)["miners"]},
                        no_store=True,
                    )
                except PermissionError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.FORBIDDEN, no_store=True)
                except ValueError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                return
            if req_path == "/api/miners/delete":
                user = self._require_operator_or_admin()
                if user is None:
                    return
                needle = str(body.get("id") or body.get("ip") or body.get("name") or "").strip()
                try:
                    miners = coordinator.delete_miner(needle, actor=user)
                    self._send_json({"ok": True, "miners": miners}, no_store=True)
                except PermissionError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.FORBIDDEN, no_store=True)
                return
            if req_path == "/api/miners/poll":
                user = self._require_user()
                if user is None:
                    return
                miners = coordinator.poll_miners_now(actor=user)
                self._send_json({"ok": True, "miners": miners}, no_store=True)
                return

            # Admin global feed/system controls
            if req_path == "/api/refresh":
                if self._require_operator_or_admin() is None:
                    return
                coordinator.trigger_refresh()
                self._send_json({"ok": True})
                return
            if req_path == "/api/interval":
                if self._require_admin() is None:
                    return
                try:
                    interval_val = int(body.get("interval_seconds", 120))
                except (TypeError, ValueError):
                    self._send_json({"error": "interval_seconds must be an integer"}, status=HTTPStatus.BAD_REQUEST)
                    return
                coordinator.set_interval(interval_val)
                self._send_json({"ok": True})
                return
            if req_path == "/api/sites":
                if self._require_admin() is None:
                    return
                url = str(body.get("url") or "").strip()
                if not url:
                    self._send_json({"error": "URL required"}, status=HTTPStatus.BAD_REQUEST)
                    return
                ssrf_error = monitor.check_safe_monitor_url(url)
                if ssrf_error:
                    self._send_json({"error": ssrf_error}, status=HTTPStatus.FORBIDDEN)
                    return
                coordinator.add_site(
                    str(body.get("name") or "").strip(),
                    url,
                    str(body.get("selector") or "").strip(),
                )
                self._send_json({"ok": True})
                return
            if req_path == "/api/sites/delete":
                if self._require_admin() is None:
                    return
                coordinator.delete_site(str(body.get("name") or ""))
                self._send_json({"ok": True})
                return
            if req_path == "/api/upload-zip":
                if self._require_admin() is None:
                    return
                filename = str(body.get("filename") or "project.zip").strip()
                data_b64 = str(body.get("data_b64") or "").strip()
                if not data_b64:
                    self._send_json({"error": "ZIP data missing"}, status=HTTPStatus.BAD_REQUEST)
                    return
                try:
                    raw_bytes = base64.b64decode(data_b64, validate=True)
                    summary = analyze_zip_bytes(filename, raw_bytes)
                    with coordinator._zip_lock:
                        _atomic_write_text(ZIP_STATE_FILE, json.dumps(summary, indent=2, ensure_ascii=False))
                    self._send_json({"ok": True, "zip_project": summary})
                except ValueError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST)
                except Exception:  # noqa: BLE001
                    self._send_json({"error": "Failed to inspect ZIP archive"}, status=HTTPStatus.BAD_REQUEST)
                return
            if req_path == "/api/zip/clear":
                if self._require_admin() is None:
                    return
                with coordinator._zip_lock:
                    if ZIP_STATE_FILE.exists():
                        ZIP_STATE_FILE.unlink()
                self._send_json({"ok": True})
                return
            if req_path == "/api/stripe/create-checkout-session":
                user = self._require_user()
                if user is None:
                    return
                raw_return = str(body.get("returnUrl") or "").strip() or None
                if raw_return:
                    from urllib.parse import urlparse
                    parsed_return = urlparse(raw_return)
                    req_host = (self.headers.get("Host") or "").strip().lower()
                    if parsed_return.scheme not in ("http", "https") or (req_host and parsed_return.netloc.lower() != req_host):
                        raw_return = None
                try:
                    result = stripe_billing.create_checkout_session(
                        user=user,
                        plan_id=str(body.get("planId") or "pro"),
                        price_id=str(body.get("priceId") or "") or None,
                        idempotency_key=str(body.get("idempotencyKey") or "") or None,
                        return_url=raw_return,
                    )
                    if result.get("sessionId"):
                        coordinator.iam.upsert_subscription(
                            user_id=user["id"],
                            email=user.get("email"),
                            stripe_customer_id=None,
                            stripe_subscription_id=None,
                            stripe_session_id=str(result["sessionId"]),
                            price_id=result.get("priceId"),
                            plan_name=str(result.get("planName") or "Operator Pro"),
                            status="incomplete",
                            current_period_end=None,
                        )
                    self._send_json({"ok": True, **result}, no_store=True)
                except stripe_billing.StripeConfigError as exc:
                    self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, no_store=True)
                except stripe_billing.StripeApiError as exc:
                    status = exc.status_code if 400 <= exc.status_code < 600 else HTTPStatus.BAD_GATEWAY
                    self._send_json({"error": str(exc), "code": exc.code}, status=status, no_store=True)
                return
            self._send_json({"error": "Not found"}, status=HTTPStatus.NOT_FOUND)

        def log_message(self, format: str, *args: object) -> None:
            return

    return DashboardHandler


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Live Browser Widget Dashboard Server")
    parser.add_argument("--host", default="0.0.0.0", help="Bind host (0.0.0.0 for LAN access)")
    parser.add_argument("--port", type=int, default=8787, help="HTTP port")
    parser.add_argument("--config", type=Path, default=monitor.DEFAULT_CONFIG)
    parser.add_argument("--snapshot", type=Path, default=monitor.SNAPSHOT_FILE)
    args = parser.parse_args(argv)

    DASHBOARD_PID.write_text(str(os.getpid()), encoding="utf-8")
    coordinator = MonitorCoordinator(args.config, args.snapshot, args.port)
    coordinator.start()

    server = ThreadingHTTPServer((args.host, args.port), make_handler(coordinator))

    def _handle_sig(_signum: int, _frame: Any) -> None:
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGINT, _handle_sig)
    signal.signal(signal.SIGTERM, _handle_sig)

    print(f"Dashboard running at http://127.0.0.1:{args.port}", flush=True)
    if coordinator.iam.bootstrap_key_hint:
        print(
            f"Admin Setup Key (for first-time Admin sign-up; saved at {coordinator.iam.bootstrap_path}): {coordinator.iam.bootstrap_key_hint}",
            flush=True,
        )
    try:
        server.serve_forever()
    finally:
        coordinator.stop()
        server.server_close()
        if DASHBOARD_PID.exists():
            try:
                if DASHBOARD_PID.read_text(encoding="utf-8").strip() == str(os.getpid()):
                    DASHBOARD_PID.unlink()
            except OSError:
                pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
