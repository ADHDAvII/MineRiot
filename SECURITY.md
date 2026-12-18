# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `telemetry-v2.1.x` (`2.1.5`) | Supported |
| `< 2.1.0` | Unsupported |

## Security Architecture & Boundaries

- **Self-Hosted LAN IAM (`telemetry-suite/iam_store.py`):** Uses `PBKDF2-SHA256` (260,000 iterations) password hashing, `HttpOnly; SameSite=Lax` SHA-256 session cookies, one-time `iam_bootstrap.key` admin setup, IP-based login/registration throttling, and per-user device isolation (`owner_id`).
- **SSRF & Archive Protections (`miner_poller.py`, `monitor.py`, `dashboard_server.py`, `browser_worker.mjs`):** Blocks cloud metadata/link-local (`169.254.x.x`), multicast/reserved/unspecified addresses, IPv6-embedded private/loopback targets, non-HTTP redirects, and ZIP bombs (`25 MB` archive limit, `50 MB` decompressed cap, `512 KB` per-entry read cap, symlink/path-traversal filtering).
- **Cloud Auth & Rules (`firestore.rules`, `firebase.json`):** Public self-provisioning is disabled; Firestore profiles (`users/{uid}`) require trusted administrator provisioning (`accessApproved: true`), client writes to `miners` and `telemetry` are denied, and Firebase Hosting enforces `Content-Security-Policy`, `X-Frame-Options: DENY`, HSTS, and `nosniff`.

## Reporting a Vulnerability

Do **not** open a public GitHub issue for security vulnerabilities. Report issues privately to the repository maintainer via GitHub Security Advisories (**Security → Advisories → Report a vulnerability**) with:
1. Affected component (`src/`, `telemetry-suite/`, `firestore.rules`, or `android-app/`)
2. Reproduction steps or proof of concept
3. Potential impact and suggested remediation
