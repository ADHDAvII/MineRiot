# MINERIOT — Unified Live LAN Miner & Telemetry Companion (`v2.1.5`)

A unified, real-time monitoring application combining live market feeds, ASIC/GPU profitability, device telemetry, and private `.zip` inspection.

1. **Unified MINERIOT Web App & iPhone Safari PWA:** Served by `dashboard_server.py` on `0.0.0.0:8787` (`MINERIOT/dist`), with Live Feed, device telemetry, profitability, and themed navigation.
2. **Android 16 App (`v2.1.5`):** Bundles the current Vite SPA and its assets in an AndroidX WebView. It includes the refreshed circuit-M branding, theme-tinted vector banner, phone-sized navigation controls, and cache invalidation on app upgrades; ZIP file selection is supported. API-dependent features such as live LAN miner polling, IAM, and ZIP analysis are not available in the standalone package without additional backend integration.

---

## Key Capabilities

- **Real Hardware IP Telemetry (No Simulations):**
  - Add any local miner (`192.168.1.50`, `host:4028`, or `http://...`) in `NOC OVERVIEW`, `LIVE FEED`, or `⚙️ Settings`.
  - Polls live CGMiner/BMMiner (`{"command":"summary+stats+pools"}`) or HTTP JSON endpoints concurrently.
  - Unreachable IPs explicitly show `OFFLINE` with socket/HTTP error details — no fabricated sensor data.
- **Centralized Brand Assets:**
  - Web/PWA emblem and wordmark are vector assets rendered by `src/components/common/BrandLogo.tsx`.
  - Android launcher uses the current circuit-M vector drawable.
- **Consolidated `⚙️` Settings Drawer:** Theme modes (`AMOLED`, `Dark`, `Light`, `Glass` + opacity slider), 4 color accents, auto-refresh interval, `+ Add Miner IP`, `+ Add URL`, `📦 Upload .zip`, `README.md`, and platform-gated Android APK downloads (omitted on iOS).

---

## How to Run & Install

### Mac Local Server
```bash
python3 dashboard_server.py
```
- Open `http://127.0.0.1:8787` (or `Open Dashboard.app`).

### iPhone (Safari PWA — Same Wi-Fi / Hotspot)
- Open `http://<MAC-LAN-IP>:8787` in **Safari** → tap **Share (`↑`)** → **`Add to Home Screen`** (APK links automatically stripped).

### Android 16 Phone
- Download latest `v2.1.5` APK at `/apk` (`releases/ASIC-Telemetry-Android16-v2.1.5.apk`); previous APKs remain in `releases/`.

---

## Verification
- **Python Tests (`test_monitor.py`):** `python3 -m unittest test_monitor.py -v` (`17/17` passing including local TCP `4028` socket test & offline test).
- **Web App (`MINERIOT`):** `npm run lint && npm test && npm run build` (`43/43` tests passing, clean Vite production build).
- **Android (`v2.1.5`):** `./gradlew testDebugUnitTest assembleDebug --no-daemon` builds the Vite SPA assets and then the APK; verify package metadata and signing with Android SDK tools.
