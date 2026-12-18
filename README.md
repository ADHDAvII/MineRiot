# MINERIOT — Unified Live LAN Miner & Telemetry Platform

**MINERIOT** (`v2.1.5`) is a real-time cryptocurrency mining operations, hardware telemetry, and FinOps platform combining direct LAN ASIC polling, live market & hardware profitability feeds, self-hosted RBAC/IAM, optional Firebase cloud persistence, an iPhone Safari PWA, and an Android 16 companion app.

Unreachable LAN miners explicitly report `OFFLINE` with diagnostic error details rather than fabricated metrics.

---

## 1. Architecture Overview

| Component | Path | Purpose |
|---|---|---|
| **Web SPA** | `src/` | React 19 + TypeScript + Vite 8 + Tailwind CSS v4 NOC dashboard (`14` grouped workspace views + `Account & IAM`). |
| **Local LAN Server & Poller** | `telemetry-suite/` | Python `ThreadingHTTPServer` (`0.0.0.0:8787`) serving the built SPA (`dist/`) or responsive AMOLED live UI (`simple_dashboard.html`), CGMiner TCP `4028` / HTTP JSON LAN polling (`miner_poller.py`), SQLite IAM & Google SSO (`iam_store.py`), Stripe Embedded Form 2 checkout & verified webhooks (`stripe_billing.py`), and market telemetry (`monitor.py`, `browser_worker.mjs`). |
| **Firebase Cloud Layer** | `firebase.json`, `firestore.rules`, `src/firebase/` | Static SPA Hosting with CSP & baseline security headers, Firebase Auth, and Firestore persistence for shared `wallets`, `expenses`, `incidents`, `auditLogs`, and `electricityConfig/primary`. |
| **Android 16 Companion** | `telemetry-suite/android-app/` | Kotlin Android app (SDK 36, `versionName = "2.1.5"`) bundling `dist/` in an AndroidX `WebViewAssetLoader` shell with ZIP file picker and home-screen telemetry widget. |

---

## 2. Core Features

- **Unified Workspace Navigation & Cross-Platform UX (`src/App.tsx`, `telemetry-suite/simple_dashboard.html`):**
  - Grouped sidebar / slide-out hamburger drawer (`#navDrawer`), clickable MINERIOT home logo (`#brandHomeBtn`), `Ctrl+K` Command Palette (`CommandPalette.tsx`), smooth scroll-spy section tracking, animated refresh indicators, pointer spotlight & ripple physics, and a safe-area bottom touch dock for iOS, Android, and tablets.
  - Centralized HD AMOLED branding (`BrandMark`, `BrandLogo`, `BrandBanner`, and `BrandCover` in `src/components/common/BrandLogo.tsx` backed by `public/mineriot-logo-hd.jpg`, `public/mineriot-banner-hd.jpg`, and `public/mineriot-cover-hd.jpg`).
- **Stripe Embedded Form 2 Subscriptions (`src/components/billing/BillingView.tsx`, `telemetry-suite/stripe_billing.py`):**
  - Integrates Stripe Dahlia Embedded Checkout (`https://js.stripe.com/dahlia/stripe.js`, `Stripe-Version: 2026-11-18.endive`, `integration_identifier: custom_embedded_web_0002`), tier cards (`Telemetry Core`, `Operator Pro`, `Facility Enterprise`), and HMAC-verified idempotent webhook processing (`/api/stripe/webhook`).
- **Essential Commercial Preferences (`src/components/noc/SettingsModal.tsx`):**
  - 4 theme modes (`AMOLED`, `Dim Slate`, `Frosted`, `Light`), 5 accent palettes, live `USD ($)` / `INR (₹)` fiat currency toggle, sync cadence (`15s`–`5m`), alert toggles, and platform-specific Android APK / iOS PWA setup links.
- **Self-Hosted IAM, RBAC & Google SSO (`telemetry-suite/iam_store.py`, `telemetry-suite/dashboard_server.py`):**
  - Supports **Google Identity SSO** (`/api/auth/sso/google` verified server-side via `GOOGLE_OAUTH_CLIENT_ID`), **Email / Username / Phone + Password** authentication, one-time `iam_bootstrap.key` Admin setup, `admin` / `operator` / `viewer` RBAC, `PBKDF2-SHA256` (260k iterations) + `HttpOnly` SQLite sessions, per-user miner isolation, and security audit logging.
  - Optional demo login (`demo` / `demo@mineriot.local`) is disabled by default and enabled only when `MINERIOT_ENABLE_DEMO_USER=1`.
- **Multi-Platform Mobile Delivery (`telemetry-suite/`):**
  - **iPhone / iPad PWA:** Serve over LAN (`http://<LAN-IP>:8787`) and add via Safari **Share → Add to Home Screen** (APK links hidden automatically on iOS/`/ios`).
  - **Android 16 APK (`v2.1.5`):** Stored in `telemetry-suite/releases/ASIC-Telemetry-Android16-v2.1.5.apk` and served at `/apk` from the local server.

---

## 3. Local Development & Verification

### Prerequisites
- **Node.js 22+** (`npm`)
- **Python 3.11+**
- **Java 21+** (optional, required only for `npm run test:rules` Firebase Firestore emulator tests)

### Web SPA (Repository Root)

```bash
npm ci
npm run lint
npm test
npm run build
npm run dev
```

To run Firestore security rules tests locally (requires Java 21+):

```bash
npm run test:rules
```

### Local Telemetry & IAM Server (`telemetry-suite/`)

```bash
cd telemetry-suite
npm ci --prefix .
python -m unittest test_monitor.py -v
python dashboard_server.py
```

By default, `dashboard_server.py` listens on `http://0.0.0.0:8787` and prints a one-time `Admin Setup Key` if no admin account exists yet in `iam.db`.

---

## 4. Environment Configuration

Copy `.env.example` to `.env` and configure as needed:

- `MINERIOT_ENABLE_DEMO_USER` — set to `"1"` only in local development if you want the seeded `viewer` demo account active.
- `MINERIOT_COOKIE_SECURE` — set to `"1"` when terminating HTTPS in front of `dashboard_server.py`.
- `MINERIOT_ALLOW_LOOPBACK_MONITOR` — keep `"0"` in production (tests enable `"1"` for local stub checks).
- `GOOGLE_OAUTH_CLIENT_ID` & `MINERIOT_SSO_ADMIN_EMAILS` — optional Google Identity SSO OAuth client ID and comma-separated admin email allowlist.
- `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` (`VITE_STRIPE_PUBLISHABLE_KEY`), `STRIPE_WEBHOOK_SECRET`, `STRIPE_DEFAULT_PRICE_ID` — environment variables for Stripe Embedded Form 2 subscriptions and webhook verification.
- `VITE_FIREBASE_*` — Firebase web app credentials for cloud Hosting/Auth/Firestore deployments.

---

## 5. Production Deployment & Architecture

- Staging & production Firebase Hosting pipeline: [`docs/production-deployment.md`](./docs/production-deployment.md)
- Production backend & collector architecture notes: [`MINERIOT_PRODUCTION_PLAN.md`](./MINERIOT_PRODUCTION_PLAN.md)
- Vulnerability reporting & security controls: [`SECURITY.md`](./SECURITY.md)
- Release history (`telemetry-v1.0` → `telemetry-v2.1.5`): [`telemetry-suite/VERSIONS.md`](./telemetry-suite/VERSIONS.md)
