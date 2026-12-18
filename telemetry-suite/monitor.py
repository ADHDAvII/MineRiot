#!/usr/bin/env python3
"""Zero-dependency real-time website & API monitoring test runner.

Polls configured websites or JSON APIs on an interval, extracts short-form
fields, detects live content changes, prints a compact live view in the
terminal, and persists the latest snapshot to latest_snapshot.json.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request
import ipaddress
import socket
from urllib.parse import urlparse
from datetime import datetime
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_CONFIG = BASE_DIR / "sites.json"
SNAPSHOT_FILE = BASE_DIR / "latest_snapshot.json"
BROWSER_WORKER = BASE_DIR / "browser_worker.mjs"
PID_FILE = BASE_DIR / "monitor.pid"
DEFAULT_USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
ENV_VAR_PATTERN = re.compile(r"\$\{([A-Za-z_][A-Za-z0-9_]*)\}")
PATH_TOKEN_PATTERN = re.compile(r"([^.\[\]]+)|\[(\d+)\]")
MAX_MONITOR_RESPONSE_BYTES = 10 * 1024 * 1024


class HTMLNodeCollector(HTMLParser):
    """Lightweight HTML parser that captures title, meta tags, and element text."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.title: str = ""
        self.meta: Dict[str, str] = {}
        self.elements: List[Tuple[str, str, List[str], str]] = []
        self._stack: List[Tuple[str, str, List[str], List[str]]] = []
        self._in_title: bool = False
        self._skip_depth: int = 0

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        tag_lower = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}

        if tag_lower in ("script", "style", "noscript"):
            self._skip_depth += 1
            return

        if tag_lower == "meta":
            key = (attr_map.get("name") or attr_map.get("property") or "").strip().lower()
            content = attr_map.get("content", "").strip()
            if key and content:
                self.meta[key] = content
            return

        if tag_lower == "title":
            self._in_title = True

        elem_id = attr_map.get("id", "").strip()
        classes = [c for c in attr_map.get("class", "").split() if c]
        self._stack.append((tag_lower, elem_id, classes, []))

    def handle_endtag(self, tag: str) -> None:
        tag_lower = tag.lower()
        if tag_lower in ("script", "style", "noscript"):
            if self._skip_depth > 0:
                self._skip_depth -= 1
            return

        if tag_lower == "title":
            self._in_title = False

        for idx in range(len(self._stack) - 1, -1, -1):
            if self._stack[idx][0] == tag_lower:
                node_tag, node_id, node_classes, chunks = self._stack.pop(idx)
                text = " ".join("".join(chunks).split())
                self.elements.append((node_tag, node_id, node_classes, text))
                if idx > 0 and text:
                    self._stack[idx - 1][3].append(f" {text} ")
                break

    def handle_data(self, data: str) -> None:
        if self._skip_depth > 0:
            return
        if self._in_title:
            self.title = (self.title + data).strip()
        if self._stack:
            self._stack[-1][3].append(data)


def expand_env_vars(value: str) -> Tuple[str, List[str]]:
    """Expand ${VAR} placeholders from environment without failing silently."""
    missing: List[str] = []

    def _replace(match: re.Match[str]) -> str:
        var_name = match.group(1)
        env_val = os.environ.get(var_name)
        if env_val is None:
            missing.append(var_name)
            return match.group(0)
        return env_val

    return ENV_VAR_PATTERN.sub(_replace, value), missing


def resolve_headers(raw_headers: Dict[str, str]) -> Tuple[Dict[str, str], List[str]]:
    """Build HTTP headers with default User-Agent and expanded env vars."""
    headers = {"User-Agent": DEFAULT_USER_AGENT, "Accept": "*/*"}
    missing_vars: List[str] = []
    for key, val in raw_headers.items():
        expanded, missing = expand_env_vars(str(val))
        headers[str(key)] = expanded
        missing_vars.extend(missing)
    return headers, missing_vars


def _is_blocked_monitor_ip(addr: ipaddress.IPv4Address | ipaddress.IPv6Address, allow_loopback: bool) -> bool:
    if (
        (addr.is_loopback and not allow_loopback)
        or (addr.is_private and not (addr.is_loopback and allow_loopback))
        or addr.is_link_local
        or addr.is_multicast
        or addr.is_unspecified
        or addr.is_reserved
    ):
        return True
    if isinstance(addr, ipaddress.IPv6Address):
        for embedded in (addr.ipv4_mapped, addr.sixtofour):
            if embedded is not None and _is_blocked_monitor_ip(embedded, allow_loopback):
                return True
        if addr.teredo is not None and any(_is_blocked_monitor_ip(ip, allow_loopback) for ip in addr.teredo):
            return True
    return False


def check_safe_monitor_url(url: str) -> Optional[str]:
    """Block non-HTTP URLs and destinations that resolve to restricted addresses."""
    parsed = urlparse(url.strip())
    if parsed.scheme.lower() not in ("http", "https") or not parsed.hostname:
        return "Only HTTP and HTTPS monitor URLs are allowed"
    allow_loopback = os.environ.get("MINERIOT_ALLOW_LOOPBACK_MONITOR", "").strip().lower() in ("1", "true", "yes")
    try:
        infos = socket.getaddrinfo(parsed.hostname, parsed.port or None, type=socket.SOCK_STREAM)
        if not infos:
            return f"Could not resolve monitor hostname: {parsed.hostname}"
        for info in infos:
            address = info[4][0].split("%", 1)[0]
            try:
                addr = ipaddress.ip_address(address)
            except ValueError:
                return f"Invalid resolved monitor destination: {address}"
            if _is_blocked_monitor_ip(addr, allow_loopback):
                return f"Restricted monitor destination is blocked: {address}"
    except socket.gaierror:
        return f"Could not resolve monitor hostname: {parsed.hostname}"
    return None


class SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req: urllib.request.Request, fp: Any, code: int, msg: str, headers: Any, newurl: str) -> Optional[urllib.request.Request]:
        if check_safe_monitor_url(newurl):
            raise urllib.error.URLError("Redirect blocked by monitor SSRF protection")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch_url(
    url: str,
    headers: Optional[Dict[str, str]] = None,
    timeout: int = 12,
) -> Tuple[int, int, str, str]:
    """Fetch URL and return (status_code, latency_ms, decoded_body, final_url)."""
    ssrf_error = check_safe_monitor_url(url)
    if ssrf_error:
        raise urllib.error.URLError(ssrf_error)
    req = urllib.request.Request(url, headers=headers or {"User-Agent": DEFAULT_USER_AGENT})
    started = time.monotonic()
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), SafeRedirectHandler())
    with opener.open(req, timeout=timeout) as resp:
        raw_bytes = resp.read(MAX_MONITOR_RESPONSE_BYTES + 1)
        if len(raw_bytes) > MAX_MONITOR_RESPONSE_BYTES:
            raise ValueError("Monitor response exceeded size limit")
        latency_ms = int((time.monotonic() - started) * 1000)
        encoding = (resp.headers.get("Content-Encoding") or "").lower()
        if "gzip" in encoding:
            raw_bytes = gzip.decompress(raw_bytes)
            if len(raw_bytes) > MAX_MONITOR_RESPONSE_BYTES:
                raise ValueError("Decompressed monitor response exceeded size limit")
        charset = resp.headers.get_content_charset() or "utf-8"
        text = raw_bytes.decode(charset, errors="replace")
        return resp.status, latency_ms, text, resp.geturl()


def extract_json_path(data: Any, path: str) -> Any:
    """Resolve dot/index JSON paths like 'slideshow.slides[0].title' or '*'."""
    if path.strip() == "*":
        return data
    current = data
    for key, index in PATH_TOKEN_PATTERN.findall(path):
        if key:
            if not isinstance(current, dict) or key not in current:
                return None
            current = current[key]
        elif index:
            idx = int(index)
            if not isinstance(current, list) or idx >= len(current):
                return None
            current = current[idx]
    return current


def extract_from_json(body: str, rules: Dict[str, str]) -> Tuple[Dict[str, Any], Optional[str]]:
    """Parse JSON response and extract configured fields (or compact summary)."""
    parsed = json.loads(body)
    if not rules:
        if isinstance(parsed, dict):
            summary = {k: parsed[k] for k in list(parsed.keys())[:5]}
            return summary, None
        if isinstance(parsed, list):
            return {"count": len(parsed), "first": parsed[0] if parsed else None}, None
        return {"value": parsed}, None

    extracted: Dict[str, Any] = {}
    for label, path in rules.items():
        val = extract_json_path(parsed, path)
        extracted[label] = val
    return extracted, None


def match_html_selector(collector: HTMLNodeCollector, raw_html: str, selector: str) -> Optional[str]:
    """Extract first match for title, tag, #id, .class, meta:<key>, or regex:<pat>."""
    sel = selector.strip()
    if sel == "title":
        return collector.title or None
    if sel.startswith("meta:"):
        return collector.meta.get(sel[5:].strip().lower())
    if sel.startswith("regex:"):
        match = re.search(sel[6:], raw_html, flags=re.IGNORECASE | re.DOTALL)
        if not match:
            return None
        return (match.group(1) if match.lastindex else match.group(0)).strip()
    if sel.startswith("#"):
        target_id = sel[1:]
        for _, elem_id, _, text in collector.elements:
            if elem_id == target_id and text:
                return text
        return None
    if sel.startswith("."):
        target_class = sel[1:]
        for _, _, classes, text in collector.elements:
            if target_class in classes and text:
                return text
        return None

    target_tag = sel.lower()
    for tag, _, _, text in collector.elements:
        if tag == target_tag and text:
            return text
    return None


def extract_from_html(body: str, rules: Dict[str, str]) -> Tuple[Dict[str, Any], Optional[str]]:
    """Parse HTML and extract title plus configured selectors."""
    collector = HTMLNodeCollector()
    collector.feed(body)
    collector.close()

    extracted: Dict[str, Any] = {}
    if collector.title:
        extracted["title"] = collector.title

    for label, selector in rules.items():
        extracted[label] = match_html_selector(collector, body, selector)

    hint: Optional[str] = None
    has_missing = any(v is None for k, v in extracted.items() if k != "title")
    looks_spa = (
        len(collector.elements) < 8
        and ("id=\"root\"" in body or "id=\"app\"" in body or "__NEXT_DATA__" in body)
    )
    if has_missing and looks_spa:
        hint = "Page JS-rendered (SPA) lag raha hai; static HTML se kuch fields miss ho sakti hain."
    return extracted, hint


EXTRACTORS: Dict[str, Callable[[str, Dict[str, str]], Tuple[Dict[str, Any], Optional[str]]]] = {
    "json": extract_from_json,
    "html": extract_from_html,
}


def find_node_binary() -> Optional[str]:
    """Locate Node.js even when Finder launches .command with a minimal PATH."""
    found = shutil.which("node")
    if found:
        return found
    for candidate in ("/usr/local/bin/node", "/opt/homebrew/bin/node"):
        if Path(candidate).exists():
            return candidate
    return None


class BrowserWorkerClient:
    """Manages a persistent headless-Chrome worker process over stdio JSON."""

    def __init__(self, worker_script: Path = BROWSER_WORKER) -> None:
        self.worker_script = worker_script
        self._proc: Optional[subprocess.Popen[str]] = None
        self._next_id = 0

    def _ensure_started(self) -> None:
        if self._proc is not None and self._proc.poll() is None:
            return
        node_bin = find_node_binary()
        if not node_bin:
            raise RuntimeError("Node.js nahi mila (browser mode ke liye /usr/local/bin/node chahiye).")
        if not self.worker_script.exists():
            raise RuntimeError(f"Browser worker script missing: {self.worker_script}")
        self._proc = subprocess.Popen(
            [node_bin, str(self.worker_script)],
            cwd=str(self.worker_script.parent),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            bufsize=1,
        )

    def check(self, site: Dict[str, Any]) -> Dict[str, Any]:
        """Reload or open the site in Chrome and return extracted visible data."""
        self._ensure_started()
        assert self._proc is not None and self._proc.stdin is not None and self._proc.stdout is not None
        self._next_id += 1
        req = {
            "id": self._next_id,
            "name": site.get("name") or site["url"],
            "url": site["url"],
            "extract": site.get("extract") or {},
            "wait_ms": int(site.get("wait_ms", 800)),
            "wait_for": site.get("wait_for"),
            "timeout_ms": int(site.get("timeout_seconds", 20)) * 1000,
        }
        self._proc.stdin.write(json.dumps(req, ensure_ascii=False) + "\n")
        self._proc.stdin.flush()

        line = self._proc.stdout.readline()
        if not line:
            err_tail = (self._proc.stderr.read() if self._proc.stderr else "").strip()
            self.close()
            raise RuntimeError(err_tail or "Browser worker closed unexpectedly")
        return json.loads(line)

    def close(self) -> None:
        """Gracefully shut down the persistent Chrome worker."""
        if self._proc is None:
            return
        try:
            if self._proc.poll() is None and self._proc.stdin:
                self._proc.stdin.write('{"cmd":"quit"}\n')
                self._proc.stdin.flush()
                self._proc.wait(timeout=3)
        except Exception:  # noqa: BLE001
            if self._proc.poll() is None:
                self._proc.kill()
        finally:
            for stream in (self._proc.stdin, self._proc.stdout, self._proc.stderr):
                if stream is not None:
                    try:
                        stream.close()
                    except Exception:  # noqa: BLE001
                        pass
            self._proc = None


def format_short_value(val: Any, limit: int = 110) -> str:
    """Compact any extracted scalar/object for single-line short-form output."""
    if val is None:
        return "—"
    text = json.dumps(val, ensure_ascii=False) if isinstance(val, dict) else str(val)
    text = " ".join(text.split())
    return text if len(text) <= limit else f"{text[: limit - 1]}…"


def compute_change(name: str, data: Dict[str, Any], previous_hashes: Dict[str, str]) -> Tuple[str, str]:
    """Hash normalized extracted data and classify NEW / CHANGED / UNCHANGED."""
    digest = hashlib.sha256(
        json.dumps(data, sort_keys=True, ensure_ascii=False).encode("utf-8")
    ).hexdigest()[:12]
    prev = previous_hashes.get(name)
    change = "NEW" if prev is None else ("CHANGED" if prev != digest else "UNCHANGED")
    previous_hashes[name] = digest
    return digest, change


def apply_row_filter(data: Dict[str, Any], row_filter: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Filter extracted list fields using optional include_regex / exclude_regex rules."""
    if not row_filter:
        return data
    field = row_filter.get("field")
    if not field or not isinstance(data.get(field), list):
        return data

    inc_pat = re.compile(row_filter["include_regex"], re.IGNORECASE) if row_filter.get("include_regex") else None
    exc_pat = re.compile(row_filter["exclude_regex"], re.IGNORECASE) if row_filter.get("exclude_regex") else None

    filtered = []
    for row in data[field]:
        text = str(row)
        if exc_pat and exc_pat.search(text):
            continue
        if inc_pat and not inc_pat.search(text):
            continue
        filtered.append(row)

    updated = dict(data)
    updated[field] = filtered
    return updated


def make_error_result(
    name: str,
    url: str,
    site_type: str,
    error: str,
    status: Optional[int] = None,
    hint: Optional[str] = None,
) -> Dict[str, Any]:
    """Create a uniform error snapshot entry."""
    return {
        "name": name,
        "url": url,
        "type": site_type,
        "ok": False,
        "status": status,
        "latency_ms": None,
        "change": "ERROR",
        "data": {},
        "error": error,
        "hint": hint,
        "checked_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }


def check_site(
    site: Dict[str, Any],
    previous_hashes: Dict[str, str],
    browser_client: Optional[BrowserWorkerClient] = None,
) -> Dict[str, Any]:
    """Poll one site config (http/json/browser) and return a normalized snapshot."""
    name = site.get("name") or site["url"]
    url = site["url"]
    site_type = (site.get("type") or "html").lower()
    now_iso = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    if site_type == "browser":
        if browser_client is None:
            return make_error_result(name, url, site_type, "Browser worker not initialized")
        try:
            resp = browser_client.check(site)
            if not resp.get("ok"):
                return make_error_result(
                    name,
                    url,
                    site_type,
                    resp.get("error") or "Browser check failed",
                    status=resp.get("status"),
                    hint=resp.get("hint"),
                )
            data = apply_row_filter(resp.get("data") or {}, site.get("row_filter"))
            digest, change = compute_change(name, data, previous_hashes)
            return {
                "name": name,
                "url": url,
                "type": site_type,
                "ok": True,
                "status": resp.get("status", 200),
                "latency_ms": resp.get("latency_ms"),
                "change": change,
                "hash": digest,
                "data": data,
                "error": None,
                "hint": resp.get("hint"),
                "checked_at": now_iso,
            }
        except Exception as exc:  # noqa: BLE001
            return make_error_result(name, url, site_type, f"{type(exc).__name__}: {exc}")

    extractor = EXTRACTORS.get(site_type)
    if extractor is None:
        return make_error_result(
            name,
            url,
            site_type,
            f"Unsupported type '{site_type}' (use 'browser', 'html', or 'json')",
        )

    headers, missing_vars = resolve_headers(site.get("headers") or {})
    if missing_vars:
        return make_error_result(
            name,
            url,
            site_type,
            f"Missing env var(s): {', '.join(missing_vars)}",
            hint="Run with env var set, e.g. MY_TOKEN=... python3 monitor.py",
        )

    try:
        status, latency_ms, body, _ = fetch_url(
            url,
            headers=headers,
            timeout=int(site.get("timeout_seconds", 12)),
        )
        data, hint = extractor(body, site.get("extract") or {})
        data = apply_row_filter(data, site.get("row_filter"))
        digest, change = compute_change(name, data, previous_hashes)
        return {
            "name": name,
            "url": url,
            "type": site_type,
            "ok": True,
            "status": status,
            "latency_ms": latency_ms,
            "change": change,
            "hash": digest,
            "data": data,
            "error": None,
            "hint": hint,
            "checked_at": now_iso,
        }
    except urllib.error.HTTPError as exc:
        code = exc.code
        reason = exc.reason
        exc.close()
        return make_error_result(
            name,
            url,
            site_type,
            f"HTTP {code}: {reason}",
            status=code,
            hint="If HTTP 401/403 occurs, switch to browser mode or configure login session.",
        )
    except Exception as exc:  # noqa: BLE001
        return make_error_result(name, url, site_type, f"{type(exc).__name__}: {exc}")


def load_config(config_path: Path) -> Dict[str, Any]:
    """Load JSON configuration from disk."""
    with config_path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def save_snapshot(snapshot_path: Path, results: List[Dict[str, Any]]) -> None:
    """Atomically save the latest polling cycle results as JSON and JS fallback."""
    payload = {
        "updated_at": datetime.now().isoformat(timespec="seconds"),
        "results": results,
    }
    serialized = json.dumps(payload, indent=2, ensure_ascii=False)
    tmp_path = snapshot_path.with_suffix(".tmp")
    with tmp_path.open("w", encoding="utf-8") as fh:
        fh.write(serialized)
    os.replace(tmp_path, snapshot_path)

    js_path = snapshot_path.with_name("snapshot_data.js")
    js_tmp = js_path.with_suffix(".tmp")
    with js_tmp.open("w", encoding="utf-8") as fh:
        fh.write(f"window.__LATEST_SNAPSHOT__ = {serialized};\n")
    os.replace(js_tmp, js_path)


def print_cycle(results: List[Dict[str, Any]], cycle: int, interval: int, once: bool) -> None:
    """Print short-form real-time monitoring output to stdout."""
    now = datetime.now().strftime("%H:%M:%S")
    mode_note = "Single Test Run" if once else f"Live Poll #{cycle} (every {interval}s, Ctrl+C to stop)"
    print(f"\n[{now}] === Website Monitor | {mode_note} ===")
    for item in results:
        if item["ok"]:
            badge = f"{item['type'].upper()} | OK {item['status']} | {item['latency_ms']}ms | {item['change']}"
            print(f"  ● {item['name']} ({badge})")
            for key, val in item["data"].items():
                if isinstance(val, list):
                    print(f"      {key}:")
                    for idx, row in enumerate(val, 1):
                        print(f"        {idx}. {format_short_value(row, limit=260)}")
                else:
                    print(f"      {key}: {format_short_value(val)}")
            if item.get("hint"):
                print(f"      ! Note: {item['hint']}")
        else:
            print(f"  ✖ {item['name']} (ERROR: {item['error']})")
            if item.get("hint"):
                print(f"      ! Hint: {item['hint']}")
    sys.stdout.flush()


def run_setup_wizard(config_path: Path) -> int:
    """Interactive no-code prompt to add a new site/API to sites.json."""
    print("\n=== Nayi Website / API Add Karein (Zero Coding) ===")
    config = load_config(config_path) if config_path.exists() else {"interval_seconds": 15, "sites": []}

    name = input("1. Is monitor ka naam (e.g. WhatToMine): ").strip()
    url = input("2. Website ya API URL paste karein (https://...): ").strip()
    if not url:
        print("URL khali nahi ho sakta. Cancelled.")
        return 1

    kind_raw = input(
        "3. Mode chunein — [1] Browser Reload (No API, JS/Login), [2] Simple HTML, [3] JSON API (default 1): "
    ).strip()
    site_type = {"2": "html", "3": "json"}.get(kind_raw, "browser")

    extract: Dict[str, str] = {}
    print("4. Optional fields to extract (blank chhodne ke liye bas Enter dabayein):")
    if site_type == "json":
        print("   Example: label = price, JSON path = bitcoin.usd")
    else:
        print("   Example: label = top_coins, selector = rows:5:table tbody tr  (ya h1 / .class / #id)")

    while True:
        label = input("   Field label (Enter to finish): ").strip()
        if not label:
            break
        rule = input(f"   '{label}' ke liye path/selector: ").strip()
        if rule:
            extract[label] = rule

    headers: Dict[str, str] = {}
    if site_type != "browser":
        auth = input("5. Agar API key / Authorization header chahiye toh daalein (warna Enter): ").strip()
        if auth:
            header_name = input("   Header name (default: Authorization): ").strip() or "Authorization"
            headers[header_name] = auth

    entry: Dict[str, Any] = {
        "name": name or url,
        "url": url,
        "type": site_type,
        "enabled": True,
        "extract": extract,
    }
    if headers:
        entry["headers"] = headers

    config.setdefault("sites", []).append(entry)
    with config_path.open("w", encoding="utf-8") as fh:
        json.dump(config, fh, indent=2, ensure_ascii=False)

    print(f"\nSaved '{entry['name']}' in {config_path.name}! Abhi 1 test check chala rahe hain...")
    client = BrowserWorkerClient() if site_type == "browser" else None
    try:
        result = check_site(entry, {}, browser_client=client)
        print_cycle([result], cycle=1, interval=config.get("interval_seconds", 15), once=True)
        return 0 if result["ok"] else 1
    finally:
        if client is not None:
            client.close()


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Real-time website & API test monitor")
    parser.add_argument("--config", type=Path, default=DEFAULT_CONFIG, help="Path to sites.json")
    parser.add_argument("--snapshot", type=Path, default=SNAPSHOT_FILE, help="Snapshot output JSON")
    parser.add_argument("--once", action="store_true", help="Run a single check cycle and exit")
    parser.add_argument("--site", type=str, default=None, help="Filter by site name substring")
    parser.add_argument("--interval", type=int, default=None, help="Override poll interval seconds")
    parser.add_argument("--setup", action="store_true", help="Interactive no-code site setup")
    args = parser.parse_args(argv)

    if args.setup:
        return run_setup_wizard(args.config)

    if not args.config.exists():
        print(f"Config file nahi mili: {args.config}", file=sys.stderr)
        return 1

    stop_requested = False

    def _handle_sig(_signum: int, _frame: Any) -> None:
        nonlocal stop_requested
        stop_requested = True

    signal.signal(signal.SIGINT, _handle_sig)
    signal.signal(signal.SIGTERM, _handle_sig)

    previous_hashes: Dict[str, str] = {}
    cycle = 0
    browser_client = BrowserWorkerClient()
    wrote_pid = False
    if not args.once:
        PID_FILE.write_text(str(os.getpid()), encoding="utf-8")
        wrote_pid = True

    try:
        while not stop_requested:
            cycle += 1
            config = load_config(args.config)
            interval = max(2, int(args.interval or config.get("interval_seconds", 15)))
            sites = [s for s in config.get("sites", []) if s.get("enabled", True)]
            if args.site:
                needle = args.site.lower()
                sites = [s for s in sites if needle in (s.get("name") or s.get("url", "")).lower()]

            if not sites:
                print("Koi enabled site config mein nahi mili.")
                return 1

            needs_browser = any((s.get("type") or "html").lower() == "browser" for s in sites)
            active_browser = browser_client if needs_browser else None
            results = [check_site(site, previous_hashes, browser_client=active_browser) for site in sites]
            save_snapshot(args.snapshot, results)
            print_cycle(results, cycle=cycle, interval=interval, once=args.once)

            if args.once:
                return 0 if all(r["ok"] for r in results) else 1

            for _ in range(interval * 5):
                if stop_requested:
                    break
                time.sleep(0.2)
    finally:
        browser_client.close()
        if wrote_pid and PID_FILE.exists():
            try:
                if PID_FILE.read_text(encoding="utf-8").strip() == str(os.getpid()):
                    PID_FILE.unlink()
            except OSError:
                pass

    print("\nMonitor safely band ho gaya.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
