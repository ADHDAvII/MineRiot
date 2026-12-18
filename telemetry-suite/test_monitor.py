#!/usr/bin/env python3
"""Unit and local-server integration tests for monitor.py."""

from __future__ import annotations

import io
import json
import os
import threading
import unittest
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory

import monitor
import dashboard_server


class _StubHandler(BaseHTTPRequestHandler):
    state = {"count": 1}

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/api":
            payload = json.dumps({
                "metrics": {"active": self.state["count"], "revenue": 1250},
                "items": [{"name": "Orders"}],
            }).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(payload)
            return

        html = (
            "<html><head><title>Store Live</title>"
            "<meta name='description' content='Realtime KPI'></head>"
            "<body><h1>Dashboard</h1><span class='price'>₹999</span>"
            f"<div id='orders'>{self.state['count']} orders</div>"
            "<table><tbody>"
            f"<tr><td>BTC</td><td>${47000 + self.state['count']}</td></tr>"
            "</tbody></table></body></html>"
        ).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(html)

    def log_message(self, format: str, *args: object) -> None:
        return


class MonitorTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.old_loopback_setting = os.environ.get("MINERIOT_ALLOW_LOOPBACK_MONITOR")
        os.environ["MINERIOT_ALLOW_LOOPBACK_MONITOR"] = "1"
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), _StubHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        if cls.old_loopback_setting is None:
            os.environ.pop("MINERIOT_ALLOW_LOOPBACK_MONITOR", None)
        else:
            os.environ["MINERIOT_ALLOW_LOOPBACK_MONITOR"] = cls.old_loopback_setting

    def test_json_extraction_and_change_detection(self) -> None:
        hashes: dict[str, str] = {}
        site = {
            "name": "Local API",
            "url": f"http://127.0.0.1:{self.port}/api",
            "type": "json",
            "extract": {
                "active": "metrics.active",
                "first_item": "items[0].name",
            },
        }
        _StubHandler.state["count"] = 5
        first = monitor.check_site(site, hashes)
        self.assertTrue(first["ok"])
        self.assertEqual(first["change"], "NEW")
        self.assertEqual(first["data"], {"active": 5, "first_item": "Orders"})

        second = monitor.check_site(site, hashes)
        self.assertEqual(second["change"], "UNCHANGED")

        _StubHandler.state["count"] = 6
        third = monitor.check_site(site, hashes)
        self.assertEqual(third["change"], "CHANGED")
        self.assertEqual(third["data"]["active"], 6)

    def test_html_selectors_and_regex(self) -> None:
        _StubHandler.state["count"] = 42
        site = {
            "name": "Local HTML",
            "url": f"http://127.0.0.1:{self.port}/",
            "type": "html",
            "extract": {
                "heading": "h1",
                "price": ".price",
                "orders": "#orders",
                "desc": "meta:description",
                "digits": r"regex:(\d+)\s+orders",
            },
        }
        result = monitor.check_site(site, {})
        self.assertTrue(result["ok"])
        self.assertEqual(result["data"]["title"], "Store Live")
        self.assertEqual(result["data"]["heading"], "Dashboard")
        self.assertEqual(result["data"]["price"], "₹999")
        self.assertEqual(result["data"]["orders"], "42 orders")
        self.assertEqual(result["data"]["desc"], "Realtime KPI")
        self.assertEqual(result["data"]["digits"], "42")

    def test_browser_reload_updates_data(self) -> None:
        hashes: dict[str, str] = {}
        with TemporaryDirectory() as profile_tmp:
            old_profile = os.environ.get("CHROME_PROFILE_DIR")
            os.environ["CHROME_PROFILE_DIR"] = profile_tmp
            client = monitor.BrowserWorkerClient()
            try:
                site = {
                    "name": "Local Browser Tab",
                    "url": f"http://127.0.0.1:{self.port}/",
                    "type": "browser",
                    "wait_ms": 50,
                    "extract": {
                        "orders": "#orders",
                        "rows": "rows:2:table tbody tr",
                    },
                }
                _StubHandler.state["count"] = 10
                first = monitor.check_site(site, hashes, browser_client=client)
                self.assertTrue(first["ok"], first.get("error"))
                self.assertEqual(first["change"], "NEW")
                self.assertEqual(first["data"]["orders"], "10 orders")
                self.assertEqual(first["data"]["rows"], ["BTC | $47010"])

                _StubHandler.state["count"] = 25
                second = monitor.check_site(site, hashes, browser_client=client)
                self.assertTrue(second["ok"], second.get("error"))
                self.assertEqual(second["change"], "CHANGED")
                self.assertEqual(second["data"]["orders"], "25 orders")
                self.assertEqual(second["data"]["rows"], ["BTC | $47025"])
            finally:
                client.close()
                if old_profile is None:
                    os.environ.pop("CHROME_PROFILE_DIR", None)
                else:
                    os.environ["CHROME_PROFILE_DIR"] = old_profile

    def test_main_once_writes_snapshot(self) -> None:
        with TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            cfg = tmp_dir / "sites.json"
            snap = tmp_dir / "latest_snapshot.json"
            cfg.write_text(
                json.dumps({
                    "interval_seconds": 5,
                    "sites": [{
                        "name": "API Check",
                        "url": f"http://127.0.0.1:{self.port}/api",
                        "type": "json",
                        "extract": {"revenue": "metrics.revenue"},
                    }],
                }),
                encoding="utf-8",
            )
            exit_code = monitor.main(["--config", str(cfg), "--snapshot", str(snap), "--once"])
            self.assertEqual(exit_code, 0)
            saved = json.loads(snap.read_text(encoding="utf-8"))
            self.assertEqual(saved["results"][0]["data"]["revenue"], 1250)

    def test_dashboard_parses_whattomine_widgets(self) -> None:
        parsed = dashboard_server.parse_whattomine_data({
            "tickers": ["BTC: $47,655 0.8%", "RVN: $0.00 -1.2%"],
            "top_5_coins": [
                "Pearl(PRL) Pearl 207.00 Th/s @ 360W | BT: 3m 11s | $2.79 $1.93 | 5644% | 5358%",
                "Ryo(RYO) CryptoNightGPU 8.70 kh/s @ 540W | $0.83 -$0.47 | 1592%",
            ],
        })
        self.assertIsNotNone(parsed)
        assert parsed is not None
        self.assertEqual(parsed["tickers"][0], {"symbol": "BTC", "price": "$47,655", "change": "0.8%"})
        self.assertEqual(parsed["coins"][0]["name"], "Pearl(PRL)")
        self.assertEqual(parsed["coins"][0]["revenue"], "$2.79")
        self.assertEqual(parsed["coins"][0]["profit"], "$1.93")
        self.assertEqual(parsed["coins"][0]["profitability"], "5644%")
        self.assertEqual(parsed["coins"][1]["profit"], "-$0.47")

    def test_build_dashboard_payload_from_files(self) -> None:
        with TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            cfg = tmp_dir / "sites.json"
            snap = tmp_dir / "latest_snapshot.json"
            cfg.write_text(json.dumps({"interval_seconds": 120, "sites": []}), encoding="utf-8")
            snap.write_text(
                json.dumps({
                    "updated_at": "2026-12-08T00:46:29",
                    "results": [{
                        "name": "WhatToMine Live",
                        "ok": True,
                        "data": {"tickers": ["BTC: $47,655 0.8%"], "top_5_coins": []},
                    }],
                }),
                encoding="utf-8",
            )
            payload = dashboard_server.build_dashboard_payload(cfg, snap, False, 90, 8787)
            self.assertEqual(payload["interval_seconds"], 120)
            self.assertEqual(payload["next_refresh_in_sec"], 90)
            self.assertEqual(payload["sites"][0]["parsed_whattomine"]["tickers"][0]["symbol"], "BTC")

    def test_dashboard_parses_asics_widgets(self) -> None:
        parsed = dashboard_server.parse_whattomine_asics({
            "tickers": ["BTC: $47,651 0.9%"],
            "filtered_asics": [
                "Bitmain Antminer Z15 Pro Jun 2023 | 840.00 kh/s @ 2560W Equihash | $0.42/kWh 3.05 W/kh | $26.01 | $26.01 | Nicehash Equihash $26.01 ZEC Equihash $23.61 | Nicehash Equihash $26.01 ZEC Equihash $23.61"
            ],
        })
        self.assertIsNotNone(parsed)
        assert parsed is not None
        self.assertEqual(parsed["tickers"][0]["symbol"], "BTC")
        self.assertEqual(parsed["asics"][0]["model"], "Bitmain Antminer Z15 Pro Jun 2023")
        self.assertEqual(parsed["asics"][0]["revenue"], "$26.01")
        self.assertEqual(parsed["asics"][0]["profit"], "$26.01")
        self.assertEqual(parsed["asics"][0]["top_coin"], "Nicehash Equihash $26.01 · ZEC Equihash $23.61")
        self.assertIn("ZEC Equihash $23.61", parsed["asics"][0]["top_coins_profit"])

    def test_dashboard_parses_gpus_widgets(self) -> None:
        parsed = dashboard_server.parse_whattomine_gpus({
            "top_gpus": [
                "GeForce RTX 5090 (*) Jan 2025 | 415.00 Th/s Pearl · 560W | $1,999.95 483d | $0.41/kWh 1.35 W/Th | $5.48 | $4.14 | PRL Pearl $5.48 QUANTUS QPoW $3.86 | PRL Pearl $4.14 QUANTUS QPoW $2.47"
            ]
        })
        self.assertIsNotNone(parsed)
        assert parsed is not None
        gpu = parsed["gpus"][0]
        self.assertEqual(gpu["model"], "GeForce RTX 5090 (*) Jan 2025")
        self.assertEqual(gpu["price_breakeven"], "$1,999.95 483d")
        self.assertEqual(gpu["revenue"], "$5.48")
        self.assertEqual(gpu["profit"], "$4.14")
        self.assertEqual(gpu["top_coin"], "PRL Pearl $4.14 · QUANTUS QPoW $2.47")

    def test_row_filter_excludes_sha256_and_keeps_selected_miners(self) -> None:
        data = {
            "filtered_asics": [
                "MicroBT Whatsminer M79S Dec 2025 | 1.35 Ph/s @ 20000W SHA-256",
                "Bitmain Antminer Z15 Pro Jun 2023 | 840.00 kh/s @ 2560W Equihash",
                "Bitmain Antminer X9 Jul 2026 | 1.00 Mh/s @ 2500W RandomX",
                "Bitmain Antminer Z15 Jun 2020 | 420.00 kh/s @ 1510W Equihash",
                "Bitmain Antminer U2L9H Nov 2025 | 27.00 Gh/s @ 5670W Scrypt",
                "Bitmain Antminer L9 17.6Gh May 2024 | 17.60 Gh/s @ 3570W Scrypt",
            ]
        }
        filtered = monitor.apply_row_filter(
            data,
            {
                "field": "filtered_asics",
                "include_regex": r"\b(Z15\s+Pro|Z15|X9|L9)\b",
                "exclude_regex": "SHA-256",
            },
        )
        models = [row.split(" | ")[0] for row in filtered["filtered_asics"]]
        self.assertEqual(
            models,
            [
                "Bitmain Antminer Z15 Pro Jun 2023",
                "Bitmain Antminer X9 Jul 2026",
                "Bitmain Antminer Z15 Jun 2020",
                "Bitmain Antminer L9 17.6Gh May 2024",
            ],
        )

    def test_parse_crypto_markets_includes_zcash_and_volatile_tags(self) -> None:
        parsed = dashboard_server.parse_crypto_markets({
            "coins": [
                {"symbol": "zec", "name": "Zcash", "current_price": 739.01, "price_change_percentage_24h": -12.17, "high_24h": 840, "low_24h": 720},
                {"symbol": "btc", "name": "Bitcoin", "current_price": 47703, "price_change_percentage_24h": 2.01, "high_24h": 48700, "low_24h": 45900},
            ]
        })
        self.assertIsNotNone(parsed)
        assert parsed is not None
        self.assertEqual(parsed["coins"][0]["symbol"], "ZEC")
        self.assertEqual(parsed["coins"][0]["tag"], "🔥 Volatile")
        self.assertEqual(parsed["coins"][1]["symbol"], "BTC")
        self.assertEqual(parsed["coins"][1]["tag"], "⛏️ PoW")

    def test_analyze_zip_bytes_extracts_json_and_urls(self) -> None:
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as zf:
            zf.writestr("my-repo/.agents/skills/doc.md", "Ignore http://localhost:8000 and https://yourdomain.com")
            zf.writestr("my-repo/.firebaserc", json.dumps({"projects": {"default": "mineriotadhd"}}))
            zf.writestr("my-repo/README.md", "# Fleet Telemetry\nLive: https://pool.example.org/stats")
            zf.writestr("my-repo/devices.json", json.dumps({"rigs": 2, "model": "Antminer Z15"}))

        summary = dashboard_server.analyze_zip_bytes("my-repo.zip", buf.getvalue())
        self.assertEqual(summary["filename"], "my-repo.zip")
        self.assertEqual(summary["total_files"], 3)
        self.assertIn("https://mineriotadhd.web.app", summary["detected_urls"])
        self.assertIn("https://pool.example.org/stats", summary["detected_urls"])
        self.assertNotIn("http://localhost:8000", summary["detected_urls"])

    def test_parse_mineriot_live_extracts_tiwaripur_rigs(self) -> None:
        sample = "\n".join([
            "MINERIOT",
            "NEXT PAYOUT:",
            "02h 05m 18s",
            "2 / 2 Mining",
            "UNPAID MINING BALANCE",
            "0.08420000 ZEC",
            "~₹5,696 INR ($61.43 USD)",
            "ACTUAL PROFITABILITY / 24H",
            "₹19517.46 INR/day",
            "~0.2986 ZEC/day",
            "TOTAL RIG SPEED",
            "841.2 kSol/s",
            "Power: 3200 W (0.263 Sol/W)",
            "Z15-Alpha",
            "Bitmain Antminer Z15 • 192.168.30.101",
            "SPEED",
            "421.4 kSol/s",
            "TEMP / FANS",
            "68.2°C",
            "(76%)",
            "POWER",
            "1512 W",
            "Daily Power Cost:",
            "₹681.93 / day",
            "Monthly Projected Bill:",
            "₹20458",
        ])
        parsed = dashboard_server.parse_mineriot_live({"page_text": sample})
        self.assertIsNotNone(parsed)
        assert parsed is not None
        self.assertEqual(parsed["rigs_status"], "2 / 2 Mining")
        self.assertEqual(parsed["rigs"][0]["name"], "Z15-Alpha")
        self.assertEqual(parsed["rigs"][0]["speed"], "421.4 kSol/s")

    def test_cloned_mineriot_summary_reflects_z15_pro(self) -> None:
        summary = dashboard_server.get_cloned_mineriot_summary()
        self.assertIsNotNone(summary)
        assert summary is not None
        self.assertIn("Bitmain Antminer Z15 Pro", summary["fleet_model"])
        self.assertEqual(summary["firebase_project"], "mineriotadhd")

    def test_pwa_icons_and_release_archive_exist(self) -> None:
        self.assertTrue(dashboard_server.ICON_180.exists())
        self.assertTrue(dashboard_server.ICON_512.exists())
        self.assertTrue((dashboard_server.RELEASES_DIR / "ASIC-Telemetry-Android16-v1.5.apk").exists())
        self.assertTrue((dashboard_server.RELEASES_DIR / "ASIC-Telemetry-Android16-v1.7.apk").exists())
        self.assertTrue((dashboard_server.RELEASES_DIR / "ASIC-Telemetry-Android16-v2.1.1.apk").exists())
        self.assertTrue((dashboard_server.RELEASES_DIR / "ASIC-Telemetry-Android16-v2.1.2.apk").exists())
        self.assertTrue((dashboard_server.RELEASES_DIR / "ASIC-Telemetry-Android16-v2.1.3.apk").exists())
        self.assertTrue((dashboard_server.RELEASES_DIR / "ASIC-Telemetry-Android16-v2.1.4.apk").exists())
        self.assertTrue((dashboard_server.RELEASES_DIR / "ASIC-Telemetry-Android16-v2.1.5.apk").exists())

    def test_apk_download_routes_serve_current_and_archived_builds(self) -> None:
        import http.client
        import iam_store

        with TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            cfg = tmp / "sites.json"
            cfg.write_text(json.dumps({"interval_seconds": 60, "sites": []}), encoding="utf-8")
            coordinator = dashboard_server.MonitorCoordinator(
                cfg,
                tmp / "snapshot.json",
                port=0,
                miners_path=tmp / "miners.json",
                iam=iam_store.IamStore(tmp / "iam.db", tmp / "iam_bootstrap.key"),
            )
            server = ThreadingHTTPServer(("127.0.0.1", 0), dashboard_server.make_handler(coordinator))
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()

            try:
                for route, filename, download_name in (
                    ("/apk", "ASIC-Telemetry-Android16-v2.1.5.apk", "MINERIOT-Android16-v2.1.5.apk"),
                    (
                        "/apk/v2.1.4",
                        "ASIC-Telemetry-Android16-v2.1.4.apk",
                        "ASIC-Telemetry-Android16-v2.1.4.apk",
                    ),
                ):
                    connection = http.client.HTTPConnection("127.0.0.1", server.server_address[1], timeout=5)
                    connection.request("GET", route)
                    response = connection.getresponse()
                    payload = response.read()
                    self.assertEqual(response.status, 200)
                    self.assertEqual(
                        payload,
                        (dashboard_server.RELEASES_DIR / filename).read_bytes(),
                    )
                    self.assertIn(download_name, response.getheader("Content-Disposition", ""))
                    connection.close()
            finally:
                server.shutdown()
                server.server_close()
                thread.join(timeout=2)

    def test_ios_html_strips_android_apk_links(self) -> None:
        ios_html = dashboard_server.render_dashboard_html(is_ios=True, prefer_legacy=True).decode("utf-8")
        self.assertIn("apple-touch-icon.png", ios_html)
        self.assertIn('data-platform="ios"', ios_html)
        self.assertNotIn("ASIC-Telemetry-Android16.apk", ios_html)
        self.assertNotIn("/apk/v1.5", ios_html)

    def test_poll_miner_ip_cgminer_tcp_and_offline_behavior(self) -> None:
        import socket
        import miner_poller

        server_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        server_sock.bind(("127.0.0.1", 0))
        server_sock.listen(1)
        tcp_port = server_sock.getsockname()[1]

        sample_resp = json.dumps({
            "summary": [{"SUMMARY": [{"KHS 5s": 845.2, "Accepted": 1200, "Rejected": 2, "Hardware Errors": 0, "Elapsed": 3600}]}],
            "stats": [{"STATS": [{"Type": "Bitmain Antminer Z15 Pro", "temp1": 64.5, "temp2": 67.0, "fan1": 5200, "fan2": 5300, "chain_power": 2780}]}],
            "pools": [{"POOLS": [{"Status": "Alive", "URL": "stratum+tcp://zec.pool.example:3333", "User": "t1worker"}]}],
        }).encode("utf-8") + b"\x00"

        def _serve_one() -> None:
            conn, _ = server_sock.accept()
            with conn:
                _ = conn.recv(1024)
                conn.sendall(sample_resp)

        t = threading.Thread(target=_serve_one, daemon=True)
        t.start()
        try:
            live = miner_poller.poll_miner_ip({"name": "Z15-Test", "ip": "127.0.0.1", "port": tcp_port}, timeout=1.5)
        finally:
            server_sock.close()

        self.assertTrue(live["online"])
        self.assertEqual(live["status"], "ONLINE")
        self.assertEqual(live["model"], "Bitmain Antminer Z15 Pro")
        self.assertEqual(live["hashrate_display"], "845.20 kSol/s")
        self.assertEqual(live["temp_max_c"], 67.0)
        self.assertEqual(live["fan_avg_rpm"], 5250)
        self.assertEqual(live["power_w"], 2780.0)
        self.assertEqual(live["accepted_shares"], 1200)

        # Unreachable port must return OFFLINE with zero fabricated numbers
        dead_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        dead_sock.bind(("127.0.0.1", 0))
        dead_port = dead_sock.getsockname()[1]
        dead_sock.close()

        offline = miner_poller.poll_miner_ip({"name": "Dead-Rig", "ip": "127.0.0.1", "port": dead_port}, timeout=0.6)
        self.assertFalse(offline["online"])
        self.assertEqual(offline["status"], "OFFLINE")
        self.assertIsNone(offline["hashrate"])
        self.assertIsNone(offline["temp_max_c"])
        self.assertEqual(offline["hashrate_display"], "—")
        self.assertIsNotNone(offline["error"])

    def test_stratum_nicehash_cgminer_and_diagnose(self) -> None:
        import socket
        import miner_poller

        nh = miner_poller.parse_miner_endpoint("stratum+tcp://equihash.auto.nicehash.com:9200")
        self.assertEqual(nh["protocol"], "nicehash")
        self.assertEqual(nh["port"], 9200)

        st_ep = miner_poller.parse_miner_endpoint("stratum+tcp://zec.2miners.com:2020")
        self.assertEqual(st_ep["protocol"], "stratum")
        self.assertEqual(st_ep["port"], 2020)

        srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        srv.bind(("127.0.0.1", 0))
        srv.listen(4)
        s_port = srv.getsockname()[1]

        def _serve_stratum() -> None:
            for _ in range(4):
                try:
                    conn, _ = srv.accept()
                except OSError:
                    break
                with conn:
                    conn.settimeout(0.6)
                    try:
                        req = conn.recv(2048)
                    except OSError:
                        continue
                    if not req:
                        continue
                    conn.sendall(
                        (json.dumps({"id": 1, "result": [[["mining.notify", "sub1"]], "beef01", 4], "error": None}) + "\n").encode("utf-8")
                    )
                    conn.sendall((json.dumps({"id": None, "method": "mining.set_difficulty", "params": [64.0]}) + "\n").encode("utf-8"))
                    conn.sendall((json.dumps({"id": 2, "result": True, "error": None}) + "\n").encode("utf-8"))
                    # Drain trailing bytes cleanly so Windows never sends RST while client reads
                    try:
                        conn.recv(1024)
                    except OSError:
                        pass

        thr = threading.Thread(target=_serve_stratum, daemon=True)
        thr.start()
        try:
            diag = miner_poller.diagnose_miner_target(
                {"target": f"stratum+tcp://127.0.0.1:{s_port}", "protocol": "nicehash", "worker": "btcTest.rig1"},
                timeout=1.5,
                allow_loopback=True,
            )
        finally:
            srv.close()

        self.assertTrue(diag["healthy"])
        self.assertTrue(all(c["ok"] for c in diag["checks"]))
        self.assertEqual(diag["miner"]["status"], "STRATUM LIVE")
        self.assertEqual(diag["miner"]["extranonce1"], "beef01")
        self.assertEqual(diag["miner"]["stratum_difficulty"], 64.0)
        self.assertTrue(diag["miner"]["stratum_authorized"])

    def test_coordinator_add_and_delete_miner_persists_without_fakes(self) -> None:
        import iam_store

        with TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            cfg = tmp / "sites.json"
            snap = tmp / "snap.json"
            miners_file = tmp / "miners.json"
            iam = iam_store.IamStore(tmp / "iam.db", tmp / "key")
            cfg.write_text(json.dumps({"interval_seconds": 60, "sites": []}), encoding="utf-8")

            coord = dashboard_server.MonitorCoordinator(cfg, snap, port=8787, miners_path=miners_file, iam=iam)
            self.assertEqual(coord.get_live_miners()["miners"], [])
            added = coord.add_miner("Lab Z15 Pro", "127.0.0.1:49999", model="Bitmain Antminer Z15 Pro")
            self.assertEqual(added["status"], "OFFLINE")
            self.assertEqual(len(coord.get_live_miners()["miners"]), 1)
            remaining = coord.delete_miner("127.0.0.1:49999")
            self.assertEqual(remaining, [])

    def test_http_iam_bootstrap_user_isolation_and_device_toggle(self) -> None:
        import http.client
        import iam_store
        import os

        old_demo_setting = os.environ.get("MINERIOT_ENABLE_DEMO_USER")
        os.environ["MINERIOT_ENABLE_DEMO_USER"] = "1"
        with TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            cfg = tmp / "sites.json"
            snap = tmp / "snap.json"
            miners_file = tmp / "miners.json"
            iam = iam_store.IamStore(tmp / "iam.db", tmp / "iam_bootstrap.key")
            setup_key = iam.bootstrap_key_hint or ""
            cfg.write_text(json.dumps({"interval_seconds": 60, "sites": []}), encoding="utf-8")

            coord = dashboard_server.MonitorCoordinator(cfg, snap, port=0, miners_path=miners_file, iam=iam)
            srv = ThreadingHTTPServer(("127.0.0.1", 0), dashboard_server.make_handler(coord))
            srv_port = srv.server_address[1]
            t = threading.Thread(target=srv.serve_forever, daemon=True)
            t.start()

            def call(method: str, path: str, body: dict | None = None, cookie: str = "") -> tuple[int, dict, str]:
                conn = http.client.HTTPConnection("127.0.0.1", srv_port, timeout=5)
                headers = {"Content-Type": "application/json"}
                if cookie:
                    headers["Cookie"] = cookie
                conn.request(method, path, body=json.dumps(body) if body is not None else None, headers=headers)
                resp = conn.getresponse()
                raw = resp.read().decode("utf-8")
                set_cookie = resp.getheader("Set-Cookie") or ""
                cookie_pair = set_cookie.split(";", 1)[0] if set_cookie else ""
                conn.close()
                return resp.status, (json.loads(raw) if raw else {}), cookie_pair

            try:
                st, data, _ = call("GET", "/api/auth/status")
                self.assertEqual(st, 200)
                self.assertFalse(data["hasAdmin"])

                st, _, _ = call("GET", "/api/miners")
                self.assertEqual(st, 401)

                # Bad setup key rejected
                st, _, _ = call("POST", "/api/auth/register-admin", {
                    "email": "admin@example.com", "password": "Password123!", "setupKey": "wrong"
                })
                self.assertEqual(st, 403)

                # Valid admin bootstrap
                st, data, admin_cookie = call("POST", "/api/auth/register-admin", {
                    "email": "admin@example.com", "password": "Password123!", "displayName": "Owner", "setupKey": setup_key
                })
                self.assertEqual(st, 200)
                self.assertEqual(data["user"]["role"], "admin")
                self.assertTrue(admin_cookie.startswith("mineriot_session="))

                # Admin adds loopback test miner
                st, _, _ = call("POST", "/api/miners", {"target": "127.0.0.1:49997", "name": "AdminRig"}, admin_cookie)
                self.assertEqual(st, 200)

                # Public signup defaults to viewer; viewer cannot add miner
                st, user_res, user_cookie = call("POST", "/api/auth/register", {
                    "email": "alice@example.com", "password": "UserPass123!", "displayName": "Alice"
                })
                self.assertEqual(st, 200)
                self.assertEqual(user_res["user"]["role"], "viewer")
                st, _, _ = call("POST", "/api/miners", {"target": "192.168.55.10:4028"}, user_cookie)
                self.assertEqual(st, 403)

                # Admin promotes Alice to operator
                st, promoted, _ = call("POST", "/api/admin/users/role", {
                    "userId": user_res["user"]["id"], "role": "operator", "approved": True
                }, admin_cookie)
                self.assertEqual(st, 200)
                self.assertEqual(promoted["user"]["role"], "operator")

                # Operator blocked from SSRF loopback / metadata
                st, _, _ = call("POST", "/api/miners", {"target": "169.254.169.254:80"}, user_cookie)
                self.assertEqual(st, 403)

                # Operator adds own LAN IP; tenant isolation hides AdminRig from Alice
                st, op_add, _ = call("POST", "/api/miners", {"target": "192.168.55.10:4028", "name": "AliceRig"}, user_cookie)
                self.assertEqual(st, 200)
                self.assertEqual(len(op_add["miners"]), 1)
                self.assertEqual(op_add["miners"][0]["name"], "AliceRig")

                # Operator cannot disconnect Admin's miner; can disconnect own
                st, _, _ = call("POST", "/api/miners/toggle", {"id": "127.0.0.1:49997", "enabled": False}, user_cookie)
                self.assertEqual(st, 403)
                st, toggled, _ = call("POST", "/api/miners/toggle", {"id": "192.168.55.10:4028", "enabled": False}, user_cookie)
                self.assertEqual(st, 200)
                self.assertEqual(toggled["miner"]["status"], "DISCONNECTED")

                # Demo user pre-seeded before Admin exists, while hasAdmin stays False
                st, demo_login, _ = call("POST", "/api/auth/login", {"identifier": "demo", "password": "DemoUser123!"})
                self.assertEqual(st, 200)
                self.assertEqual(demo_login["user"]["role"], "viewer")
                self.assertEqual(demo_login["user"]["username"], "demo")

                # Strict per-user device isolation: Admin /api/miners hides AliceRig; Alice sees only AliceRig; Admin overview retains global fleet
                st, admin_personal, _ = call("GET", "/api/miners", cookie=admin_cookie)
                self.assertEqual(st, 200)
                self.assertEqual([m["name"] for m in admin_personal["miners"]], ["AdminRig"])
                st, alice_personal, _ = call("GET", "/api/miners", cookie=user_cookie)
                self.assertEqual(st, 200)
                self.assertEqual([m["name"] for m in alice_personal["miners"]], ["AliceRig"])

                # Public live feed returns HTTP 200 without auth & omits private IPs/owner emails
                st, pub_feed, _ = call("GET", "/api/public-feed")
                self.assertEqual(st, 200)
                self.assertEqual(len(pub_feed["live_miners"]), 2)
                for pub_dev in pub_feed["live_miners"]:
                    self.assertNotIn("owner_id", pub_dev)
                    self.assertNotIn("owner_email", pub_dev)
                    self.assertEqual(pub_dev["ip"], "LAN Protected")

                # Admin overview sees admin + demo + alice
                st, ov, _ = call("GET", "/api/admin/overview", cookie=admin_cookie)
                self.assertEqual(st, 200)
                self.assertEqual(len(ov["users"]), 3)
                self.assertEqual(len(ov["miners"]), 2)

                # Admin creates operator account with username + phone (no email)
                st, created_bob, _ = call("POST", "/api/admin/users", {
                    "username": "bob_ops",
                    "phone": "+91 98111-22233",
                    "displayName": "Bob Ops",
                    "password": "BobUser123!",
                    "role": "operator",
                }, admin_cookie)
                self.assertEqual(st, 200)
                bob_id = created_bob["user"]["id"]
                self.assertEqual(created_bob["user"]["username"], "bob_ops")
                self.assertEqual(created_bob["user"]["phone"], "+919811122233")

                # Bob signs in using phone number OR username
                st, bob_phone_login, _ = call("POST", "/api/auth/login", {"identifier": "+919811122233", "password": "BobUser123!"})
                self.assertEqual(st, 200)
                self.assertEqual(bob_phone_login["user"]["id"], bob_id)
                st, bob_user_login, bob_cookie = call("POST", "/api/auth/login", {"identifier": "bob_ops", "password": "BobUser123!"})
                self.assertEqual(st, 200)
                self.assertEqual(bob_user_login["user"]["id"], bob_id)

                # Admin disables Bob -> login rejected & session cleared; re-enable -> works; delete -> removed
                st, dis, _ = call("POST", "/api/admin/users/role", {"userId": bob_id, "approved": False}, admin_cookie)
                self.assertEqual(st, 200)
                self.assertFalse(dis["user"]["approved"])
                st, _, _ = call("POST", "/api/auth/login", {"identifier": "bob_ops", "password": "BobUser123!"})
                self.assertEqual(st, 401)
                st, _me_after_disable, _ = call("GET", "/api/miners", cookie=bob_cookie)
                self.assertEqual(st, 401)

                st, re_en, _ = call("POST", "/api/admin/users/role", {"userId": bob_id, "approved": True}, admin_cookie)
                self.assertEqual(st, 200)
                self.assertTrue(re_en["user"]["approved"])
                st, _, bob_cookie = call("POST", "/api/auth/login", {"identifier": "bob_ops", "password": "BobUser123!"})
                self.assertEqual(st, 200)

                # User updates own phone and password via /api/auth/profile
                st, prof_res, _ = call("POST", "/api/auth/profile", {
                    "phone": "+919777766666",
                    "currentPassword": "BobUser123!",
                    "newPassword": "BobUpdated99!",
                }, bob_cookie)
                self.assertEqual(st, 200)
                self.assertEqual(prof_res["user"]["phone"], "+919777766666")
                st, _, _ = call("POST", "/api/auth/login", {"identifier": "+919777766666", "password": "BobUpdated99!"})
                self.assertEqual(st, 200)

                # Admin resets user password via /api/admin/users/update
                st, reset_res, _ = call("POST", "/api/admin/users/update", {
                    "userId": bob_id,
                    "newPassword": "AdminReset88!",
                }, admin_cookie)
                self.assertEqual(st, 200)
                st, _, _ = call("POST", "/api/auth/login", {"identifier": "bob_ops", "password": "AdminReset88!"})
                self.assertEqual(st, 200)

                st, del_res, _ = call("POST", "/api/admin/users/delete", {"userId": bob_id}, admin_cookie)
                self.assertEqual(st, 200)
                self.assertTrue(del_res["ok"])
            finally:
                srv.shutdown()
                srv.server_close()
        if old_demo_setting is None:
            os.environ.pop("MINERIOT_ENABLE_DEMO_USER", None)
        else:
            os.environ["MINERIOT_ENABLE_DEMO_USER"] = old_demo_setting

    def test_stripe_embedded_form_params_webhooks_and_routes(self) -> None:
        import hashlib
        import hmac
        import time
        import urllib.error
        import urllib.request
        from unittest import mock
        import iam_store
        import stripe_billing

        params = stripe_billing.build_embedded_form_checkout_params(
            price_id="price_test_123",
            user={"id": "usr-1", "email": "ops@mineriot.test", "displayName": "Ops Lead"},
            plan_id="pro",
        )
        self.assertEqual(params["mode"], "subscription")
        self.assertEqual(params["ui_mode"], "form")
        self.assertEqual(params["billing_address_collection"], "auto")
        self.assertEqual(params["payment_method_collection"], "always")
        self.assertEqual(params["submit_type"], "auto")
        self.assertEqual(params["integration_identifier"], "custom_embedded_web_0002")
        self.assertEqual(params["line_items[0][price]"], "price_test_123")
        self.assertEqual(params["line_items[0][quantity]"], "1")

        secret = "whsec_unit_test_secret"
        payload = b'{"id":"evt_1","type":"checkout.session.completed"}'
        ts = 1700000000
        sig = hmac.new(secret.encode("utf-8"), f"{ts}.".encode("utf-8") + payload, hashlib.sha256).hexdigest()
        header = f"t={ts},v1={sig}"
        self.assertTrue(stripe_billing.verify_stripe_signature(payload, header, secret, now_ts=ts + 10))
        self.assertFalse(stripe_billing.verify_stripe_signature(payload, header, secret, now_ts=ts + 500))
        self.assertFalse(stripe_billing.verify_stripe_signature(payload + b" ", header, secret, now_ts=ts + 10))

        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            cfg = root / "config.json"
            snap = root / "snapshot.json"
            cfg.write_text('{"interval_seconds": 300, "sites": []}', encoding="utf-8")

            env_patch = {
                "STRIPE_SECRET_KEY": "sk_test_mocked_only",
                "STRIPE_PUBLISHABLE_KEY": "pk_test_mocked_only",
                "STRIPE_WEBHOOK_SECRET": secret,
                "STRIPE_DEFAULT_PRICE_ID": "price_pro_unit",
                "STRIPE_PRO_PRICE_ID": "price_pro_unit",
            }
            iam = iam_store.IamStore(root / "iam.db", root / "iam_bootstrap.key")
            setup_key = iam.bootstrap_key_hint or ""
            with mock.patch.dict(os.environ, env_patch, clear=False):
                coord = dashboard_server.MonitorCoordinator(cfg, snap, port=0, miners_path=root / "miners.json", iam=iam)
                srv = ThreadingHTTPServer(("127.0.0.1", 0), dashboard_server.make_handler(coord))
                port = srv.server_address[1]
                threading.Thread(target=srv.serve_forever, daemon=True).start()

                def call(method: str, path: str, body=None, cookie=None, raw_bytes=None, extra_headers=None):
                    headers = dict(extra_headers or {})
                    data = raw_bytes
                    if body is not None:
                        data = json.dumps(body).encode("utf-8")
                        headers["Content-Type"] = "application/json"
                    if cookie:
                        headers["Cookie"] = cookie
                    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=data, headers=headers, method=method)
                    try:
                        with urllib.request.urlopen(req, timeout=5) as resp:
                            return resp.status, json.loads(resp.read().decode("utf-8")), resp.headers.get("Set-Cookie")
                    except urllib.error.HTTPError as exc:
                        try:
                            return exc.code, json.loads(exc.read().decode("utf-8")), exc.headers.get("Set-Cookie")
                        finally:
                            exc.close()

                try:
                    # 1. Public Stripe config masks secret keys & returns catalog
                    st, cfg_res, _ = call("GET", "/api/stripe/config")
                    self.assertEqual(st, 200)
                    self.assertTrue(cfg_res["configured"])
                    self.assertEqual(cfg_res["stripeVersion"], "2026-11-18.endive")
                    self.assertEqual(cfg_res["integrationIdentifier"], "custom_embedded_web_0002")
                    self.assertNotIn("secretKey", cfg_res)

                    # 2. Register user and create checkout session (mocking Stripe HTTP API call)
                    st, reg, cookie = call("POST", "/api/auth/register-admin", {
                        "email": "billing@mineriot.test",
                        "password": "StrongPassword123!",
                        "displayName": "Billing Admin",
                        "setupKey": setup_key,
                    })
                    self.assertEqual(st, 200)
                    user_id = reg["user"]["id"]
                    cookie_pair = cookie.split(";", 1)[0]

                    with mock.patch.object(stripe_billing, "_stripe_request", return_value={
                        "id": "cs_test_001",
                        "client_secret": "cs_test_001_secret_xyz",
                        "status": "open",
                        "payment_status": "unpaid",
                    }) as mock_stripe:
                        st, ses_res, _ = call("POST", "/api/stripe/create-checkout-session", {"planId": "pro"}, cookie_pair)
                        self.assertEqual(st, 200)
                        self.assertTrue(ses_res["ok"])
                        self.assertEqual(ses_res["sessionId"], "cs_test_001")
                        self.assertEqual(ses_res["clientSecret"], "cs_test_001_secret_xyz")
                        self.assertEqual(mock_stripe.call_args.kwargs["form_params"]["integration_identifier"], "custom_embedded_web_0002")

                    # 3. Signed webhook delivery transitions incomplete -> active -> past_due -> canceled & dedupes replays
                    now_ts = int(time.time())
                    events = [
                        {
                            "id": "evt_cs_done",
                            "type": "checkout.session.completed",
                            "data": {"object": {
                                "id": "cs_test_001",
                                "customer": "cus_001",
                                "subscription": {"id": "sub_001", "status": "active", "current_period_end": now_ts + 2592000, "items": {"data": [{"price": {"id": "price_pro_unit"}}]}},
                                "metadata": {"user_id": user_id, "plan_id": "pro"},
                            }},
                        },
                        {
                            "id": "evt_inv_fail",
                            "type": "invoice.payment_failed",
                            "data": {"object": {"subscription": "sub_001", "customer": "cus_001"}},
                        },
                        {
                            "id": "evt_inv_paid",
                            "type": "invoice.paid",
                            "data": {"object": {"subscription": "sub_001", "customer": "cus_001"}},
                        },
                        {
                            "id": "evt_sub_del",
                            "type": "customer.subscription.deleted",
                            "data": {"object": {"id": "sub_001", "customer": "cus_001", "status": "canceled"}},
                        },
                    ]
                    expected_statuses = ["active", "past_due", "active", "canceled"]
                    for ev, exp_status in zip(events, expected_statuses):
                        raw = json.dumps(ev).encode("utf-8")
                        s = hmac.new(secret.encode("utf-8"), f"{now_ts}.".encode("utf-8") + raw, hashlib.sha256).hexdigest()
                        st, wh_res, _ = call("POST", "/api/stripe/webhook", raw_bytes=raw, extra_headers={
                            "Stripe-Signature": f"t={now_ts},v1={s}",
                            "Content-Type": "application/json",
                        })
                        self.assertEqual(st, 200)
                        self.assertTrue(wh_res["received"])
                        self.assertFalse(wh_res["deduplicated"])
                        st, sub_res, _ = call("GET", "/api/stripe/subscription", cookie=cookie_pair)
                        self.assertEqual(st, 200)
                        self.assertEqual(sub_res["subscription"]["status"], exp_status)

                    # Duplicate replay is deduplicated cleanly
                    dup_raw = json.dumps(events[0]).encode("utf-8")
                    dup_sig = hmac.new(secret.encode("utf-8"), f"{now_ts}.".encode("utf-8") + dup_raw, hashlib.sha256).hexdigest()
                    st, dup_res, _ = call("POST", "/api/stripe/webhook", raw_bytes=dup_raw, extra_headers={
                        "Stripe-Signature": f"t={now_ts},v1={dup_sig}",
                        "Content-Type": "application/json",
                    })
                    self.assertEqual(st, 200)
                    self.assertTrue(dup_res["deduplicated"])

                    # Tampered signature rejected 400
                    st, _, _ = call("POST", "/api/stripe/webhook", raw_bytes=dup_raw, extra_headers={
                        "Stripe-Signature": f"t={now_ts},v1=deadbeef",
                        "Content-Type": "application/json",
                    })
                    self.assertEqual(st, 400)
                finally:
                    srv.shutdown()
                    srv.server_close()

    def test_google_sso_config_and_verified_login(self) -> None:
        import urllib.error
        import urllib.request
        from unittest import mock
        import iam_store

        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            cfg = root / "sites.json"
            snap = root / "snap.json"
            cfg.write_text('{"interval_seconds": 300, "sites": []}', encoding="utf-8")
            iam = iam_store.IamStore(root / "iam.db", root / "iam_bootstrap.key")
            coord = dashboard_server.MonitorCoordinator(cfg, snap, port=0, miners_path=root / "miners.json", iam=iam)
            srv = ThreadingHTTPServer(("127.0.0.1", 0), dashboard_server.make_handler(coord))
            port = srv.server_address[1]
            threading.Thread(target=srv.serve_forever, daemon=True).start()

            def call(method: str, path: str, body=None):
                data = json.dumps(body).encode("utf-8") if body is not None else None
                headers = {"Content-Type": "application/json"} if body is not None else {}
                req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=data, headers=headers, method=method)
                try:
                    with urllib.request.urlopen(req, timeout=5) as r:
                        return r.status, json.loads(r.read().decode("utf-8")), r.headers.get("Set-Cookie") or ""
                except urllib.error.HTTPError as exc:
                    try:
                        return exc.code, json.loads(exc.read().decode("utf-8")), ""
                    finally:
                        exc.close()

            try:
                # 1. Without GOOGLE_OAUTH_CLIENT_ID -> SSO reports disabled cleanly (503 on POST)
                with mock.patch.dict(os.environ, {"GOOGLE_OAUTH_CLIENT_ID": ""}, clear=False):
                    st, cfg_res, _ = call("GET", "/api/auth/sso/config")
                    self.assertEqual(st, 200)
                    self.assertFalse(cfg_res["googleEnabled"])
                    st, _, _ = call("POST", "/api/auth/sso/google", {"idToken": "dummy"})
                    self.assertEqual(st, 503)

                # 2. With client ID & verified token -> creates session + honors MINERIOT_SSO_ADMIN_EMAILS
                with mock.patch.dict(os.environ, {
                    "GOOGLE_OAUTH_CLIENT_ID": "client-123.apps.googleusercontent.com",
                    "MINERIOT_SSO_ADMIN_EMAILS": "lead@mineriot.test",
                }, clear=False):
                    st, cfg_res, _ = call("GET", "/api/auth/sso/config")
                    self.assertEqual(st, 200)
                    self.assertTrue(cfg_res["googleEnabled"])

                    with mock.patch.object(
                        dashboard_server,
                        "_verify_google_id_token",
                        return_value={"email": "lead@mineriot.test", "name": "Lead Admin"},
                    ):
                        st, sso_res, cookie = call("POST", "/api/auth/sso/google", {"idToken": "valid.jwt.token"})
                        self.assertEqual(st, 200)
                        self.assertEqual(sso_res["user"]["role"], "admin")
                        self.assertIn("mineriot_session=", cookie)
            finally:
                srv.shutdown()
                srv.server_close()

    def test_founder_cto_rbac_hierarchy_and_invite_flow(self) -> None:
        import urllib.error
        import urllib.request
        import iam_store

        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            cfg = root / "sites.json"
            snap = root / "snap.json"
            cfg.write_text('{"interval_seconds": 300, "sites": []}', encoding="utf-8")
            iam = iam_store.IamStore(root / "iam.db", root / "iam_bootstrap.key")
            setup_key = iam.bootstrap_key_hint or ""
            coord = dashboard_server.MonitorCoordinator(cfg, snap, port=0, miners_path=root / "miners.json", iam=iam)
            srv = ThreadingHTTPServer(("127.0.0.1", 0), dashboard_server.make_handler(coord))
            port = srv.server_address[1]
            threading.Thread(target=srv.serve_forever, daemon=True).start()

            def call(method: str, path: str, body=None, cookie=""):
                data = json.dumps(body).encode("utf-8") if body is not None else None
                headers = {"Content-Type": "application/json"} if body is not None else {}
                if cookie:
                    headers["Cookie"] = cookie
                req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=data, headers=headers, method=method)
                try:
                    with urllib.request.urlopen(req, timeout=5) as r:
                        c = (r.headers.get("Set-Cookie") or "").split(";", 1)[0]
                        return r.status, json.loads(r.read().decode("utf-8")), c
                except urllib.error.HTTPError as exc:
                    try:
                        return exc.code, json.loads(exc.read().decode("utf-8")), ""
                    finally:
                        exc.close()

            try:
                # 1. Bootstrap directly as Global Admin (Founder & CTO)
                st, f_res, f_cookie = call("POST", "/api/auth/register-admin", {
                    "email": "founder@mineriot.io",
                    "password": "FounderSecret123!",
                    "displayName": "Awanish Tripathi",
                    "setupKey": setup_key,
                    "asFounder": True,
                })
                self.assertEqual(st, 200)
                self.assertEqual(f_res["user"]["role"], "founder_cto")
                self.assertTrue(f_res["user"]["isGlobalAdmin"])
                self.assertEqual(f_res["user"]["permissions"], ["*"])

                # 2. Founder issues an invite for a Workspace Admin & accepts it
                st, inv_res, _ = call("POST", "/api/admin/invites/create", {
                    "email": "ops_admin@mineriot.io",
                    "role": "admin",
                    "title": "VP Infrastructure",
                }, f_cookie)
                self.assertEqual(st, 200)
                invite_token = inv_res["inviteToken"]

                # Mismatched email rejected
                st, _, _ = call("POST", "/api/auth/accept-invite", {
                    "inviteToken": invite_token,
                    "email": "wrong@mineriot.io",
                    "password": "AdminPassword123!",
                })
                self.assertEqual(st, 403)

                st, acc_res, admin_cookie = call("POST", "/api/auth/accept-invite", {
                    "inviteToken": invite_token,
                    "email": "ops_admin@mineriot.io",
                    "password": "AdminPassword123!",
                    "displayName": "Ops Lead",
                })
                self.assertEqual(st, 200)
                self.assertEqual(acc_res["user"]["role"], "admin")

                # 3. Standard admin CANNOT demote or delete Global Admin Founder & CTO
                st, _, _ = call("POST", "/api/admin/users/role", {
                    "userId": f_res["user"]["id"],
                    "role": "viewer",
                }, admin_cookie)
                self.assertEqual(st, 403)
                st, _, _ = call("POST", "/api/admin/users/delete", {
                    "userId": f_res["user"]["id"],
                }, admin_cookie)
                self.assertEqual(st, 403)

                # 4. Revoked invite cannot be redeemed
                st, rev_inv, _ = call("POST", "/api/admin/invites/create", {
                    "email": "auditor@mineriot.io",
                    "role": "sec_auditor",
                }, admin_cookie)
                self.assertEqual(st, 200)
                st, _, _ = call("POST", "/api/admin/invites/revoke", {"inviteId": rev_inv["invite"]["id"]}, admin_cookie)
                self.assertEqual(st, 200)
                st, _, _ = call("POST", "/api/auth/accept-invite", {
                    "inviteToken": rev_inv["inviteToken"],
                    "email": "auditor@mineriot.io",
                    "password": "AuditPassword123!",
                })
                self.assertEqual(st, 403)
            finally:
                srv.shutdown()
                srv.server_close()

    def test_encrypted_vault_gpu_ai_compute_and_db_maintenance(self) -> None:
        import http.client
        import iam_store
        from http.server import BaseHTTPRequestHandler

        class MockOllamaHandler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:  # noqa: N802
                payload = json.dumps({
                    "models": [{"name": "llama3.1:70b"}, {"name": "qwen2.5-coder:32b"}]
                }).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)

            def log_message(self, format: str, *args: object) -> None:  # noqa: A002
                return

        ollama_srv = ThreadingHTTPServer(("127.0.0.1", 0), MockOllamaHandler)
        ollama_port = int(ollama_srv.server_address[1])
        threading.Thread(target=ollama_srv.serve_forever, daemon=True).start()

        with TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            cfg = tmp / "sites.json"
            snap = tmp / "snap.json"
            miners_file = tmp / "miners.json"
            iam = iam_store.IamStore(tmp / "iam.db", tmp / "iam_bootstrap.key")
            setup_key = iam.bootstrap_key_hint or ""
            cfg.write_text(json.dumps({"interval_seconds": 60, "sites": []}), encoding="utf-8")

            coord = dashboard_server.MonitorCoordinator(cfg, snap, port=0, miners_path=miners_file, iam=iam)
            srv = ThreadingHTTPServer(("127.0.0.1", 0), dashboard_server.make_handler(coord))
            port = int(srv.server_address[1])
            threading.Thread(target=srv.serve_forever, daemon=True).start()

            def call(method: str, path: str, body: dict | None = None, cookie: str | None = None) -> tuple[int, dict, str | None]:
                conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                headers = {"Content-Type": "application/json"}
                if cookie:
                    headers["Cookie"] = cookie
                conn.request(method, path, json.dumps(body) if body is not None else None, headers)
                resp = conn.getresponse()
                raw = resp.read().decode("utf-8", errors="replace")
                set_cookie = resp.getheader("Set-Cookie")
                parsed_cookie = set_cookie.split(";", 1)[0] if set_cookie else None
                conn.close()
                return resp.status, json.loads(raw or "{}"), parsed_cookie

            try:
                st, f_res, f_cookie = call("POST", "/api/auth/register-admin", {
                    "username": "founder_ops",
                    "displayName": "Founder Ops",
                    "password": "FounderPass!2026",
                    "setupKey": setup_key,
                    "asFounder": True,
                })
                self.assertEqual(st, 200)
                self.assertEqual(f_res["user"]["role"], "founder_cto")

                # Direct user setup by Founder & CTO
                st, v_res, _ = call("POST", "/api/admin/users", {
                    "displayName": "Viewer One",
                    "username": "viewer1",
                    "password": "ViewerPass!2026",
                    "role": "viewer",
                }, f_cookie)
                self.assertEqual(st, 200)
                self.assertEqual(v_res["user"]["role"], "viewer")
                st, _, v_cookie = call("POST", "/api/auth/login", {
                    "identifier": "viewer1",
                    "password": "ViewerPass!2026",
                })
                self.assertEqual(st, 200)

                # Viewer is forbidden from DB management
                st, _, _ = call("GET", "/api/admin/database", None, v_cookie)
                self.assertEqual(st, 403)
                st, _, _ = call("POST", "/api/admin/database/action", {"action": "backup"}, v_cookie)
                self.assertEqual(st, 403)

                # Founder adds GPU AI Inference node with wallet + API token stored in AEAD vault
                st, gpu_add, _ = call("POST", "/api/miners", {
                    "deviceKind": "gpu",
                    "workloadMode": "ai_inference",
                    "computeProvider": "Ollama Local AI",
                    "vramGb": 24,
                    "powerLimitW": 420,
                    "protocol": "ai_inference",
                    "target": f"http://127.0.0.1:{ollama_port}/api/tags",
                    "name": "AI-Node-4090",
                    "model": "NVIDIA RTX 4090 24GB",
                    "walletAddress": "0x1234567890abcdef1234567890abcdef",
                    "apiKey": "secret_gpu_api_key_998877",
                }, f_cookie)
                self.assertEqual(st, 200)
                miner = gpu_add["miner"]
                self.assertTrue(miner["online"])
                self.assertEqual(miner["status"], "AI_READY")
                self.assertEqual(miner["hashrate_display"], "2 AI Models Ready")
                self.assertEqual(miner["device_kind"], "gpu")
                self.assertEqual(miner["workload_mode"], "ai_inference")
                self.assertEqual(miner["wallet_masked"], "0x1234...cdef")
                self.assertTrue(miner["has_secret"])

                # Plaintext secret/wallet MUST never appear inside miners.json on disk
                disk_text = miners_file.read_text(encoding="utf-8")
                self.assertNotIn("secret_gpu_api_key_998877", disk_text)
                self.assertNotIn("0x1234567890abcdef1234567890abcdef", disk_text)

                # Reconfigure GPU node workload + power limit via /api/miners/update
                st, gpu_upd, _ = call("POST", "/api/miners/update", {
                    "id": miner["id"],
                    "workloadMode": "compute_rental",
                    "powerLimitW": 350,
                }, f_cookie)
                self.assertEqual(st, 200)
                self.assertEqual(gpu_upd["miner"]["workload_mode"], "compute_rental")
                self.assertEqual(gpu_upd["miner"]["power_limit_w"], 350)

                # Database status & backup maintenance works for Founder & CTO
                st, db_st, _ = call("GET", "/api/admin/database", None, f_cookie)
                self.assertEqual(st, 200)
                self.assertEqual(db_st["database"]["journalMode"], "WAL")
                self.assertGreaterEqual(db_st["database"]["counts"]["deviceSecrets"], 1)

                st, db_bak, _ = call("POST", "/api/admin/database/action", {"action": "backup"}, f_cookie)
                self.assertEqual(st, 200)
                self.assertIn("backup", db_bak["detail"].lower())
            finally:
                srv.shutdown()
                srv.server_close()
                ollama_srv.shutdown()
                ollama_srv.server_close()


if __name__ == "__main__":
    unittest.main()
