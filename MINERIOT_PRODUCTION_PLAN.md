# MINERIOT — Production Architecture & Rollout Plan

## 1. Conceptual masterclass: what “production” means here

### The actual system boundary

MINERIOT currently has a React/Vite dashboard, Firebase Auth/Firestore client
integration, and a deterministic ASIC telemetry simulator. A static-site deploy
would make the interface reachable, but it would not make miner readings real,
persist the full application state, provision investor accounts, or safely
calculate investor returns.

Real operation needs three independently trusted paths:

1. **Hardware → ingestion:** miners and pool/accounting sources send actual,
   timestamped observations through an outbound-only site connector.
2. **User intent → backend:** authenticated, role-checked API requests change
   inventory, approvals, or accounting records; a browser is never trusted to
   set roles, telemetry, balances, or profit.
3. **Ledger → investor view:** user-visible figures are derived from recorded,
   attributable receipts and approved costs, not catalog yield estimates or
   live spot prices presented as realized income.

The site connector matters because ASIC control interfaces normally live on a
private LAN. Exposing their web/API ports to the public internet creates an
avoidable takeover path. The collector should initiate authenticated outbound
connections; the cloud should not initiate direct connections to miners.

### Recommended hosting: Google Cloud, with Firebase Hosting retained

Use the existing Firebase Hosting setup for the Vite SPA, and add backend
services in the same Google Cloud project (or a separately named production
project). This is the least disruptive route because the repository already
contains Firebase Auth/Firestore integration, Firebase Hosting configuration,
and GitHub Actions workflows that authenticate to Google Cloud. Cloudflare can
remain an optional DNS/CDN layer later; it does not replace the missing private
hardware collector, trusted API, or accounting ledger.

Recommended production boundaries:

- **Firebase Hosting:** static frontend, HTTPS, SPA routing.
- **Firebase Authentication:** identity only. A trusted backend provisions
  access and roles; user registration must not grant site or investor access.
- **Cloud Run:** versioned API for account approval, fleet administration,
  investment records, ledger reads, and privileged commands.
- **Outbound site connector:** one controlled process on the mining-site network
  reads supported ASIC/pool/meter sources and sends signed/authenticated
  telemetry to the cloud. Start read-only.
- **Pub/Sub (or an equivalent authenticated queue):** buffers ingestion and
  separates devices from application processing.
- **Cloud SQL for PostgreSQL:** transactional inventory, memberships,
  investment agreements/allocations, financial ledger, and audit records.
- **Realtime projection:** publish the latest validated device status to a
  low-latency read model (Firestore is an option if load/cost tests justify it);
  retain/downsample history separately from the transaction ledger.
- **Secret Manager, IAM, Cloud Logging/Monitoring:** protect service credentials,
  narrow service identities, and make ingest/API health observable.

Do not select a telemetry database/retention interval until the owner supplies
miner count, reporting interval, and history/retention requirements. High-rate
raw readings can become the dominant cost. Persist operationally useful
intervals and rollups; make the retention policy explicit.

### Financial truth and investor accounting

An estimate is not a payout. The product should distinguish:

- **Estimated yield/profit:** modeled using network difficulty, market price,
  efficiency assumptions, pool fee, and estimated electricity cost; visibly
  labeled as an estimate and never described as owed money.
- **Realized proceeds:** pool-reported rewards reconciled to wallet/payout
  transactions, with source, asset, amount, timestamp, and transaction reference.
- **Net distributable amount:** realized proceeds less contractually defined
  fees, electricity, operating costs, reserves, and other authorized deductions.
- **Investor allocation and payout:** calculated from an approved agreement and
  a fixed period close, then recorded as an auditable, immutable ledger event.

Before user-facing allocations are implemented, the owner must choose the
allocation denominator (for example, funded capital share or a specific rig
participation), fee/cost allocation, loss/reserve treatment, valuation currency,
rounding rules, and payout approval flow. Do not silently infer these from
investment amount or displayed ASIC estimates. Obtain jurisdiction-specific
legal/accounting advice on offering, custody, marketing, tax, and payout
obligations before accepting funds or promising returns.

## 2. Surgical critique and red-team risks

### Ground truth found in the repository

- [src/App.tsx](./src/App.tsx) deliberately labels the footer “SIMULATED NODE”
  and says there is “NO LIVE MINER OR POOL CONNECTION.” In development, the UI
  can run without Firebase; a production build without Firebase config blocks
  access rather than claiming production readiness.
- [src/data/mockData.ts](./src/data/mockData.ts) supplies hard-coded miners,
  pool, telemetry history, rewards, and other initial records.
- [src/services/telemetrySimulator.ts](./src/services/telemetrySimulator.ts)
  synthesizes miner status, temperatures, shares, and pool behavior;
  [src/tests/telemetrySimulator.test.ts](./src/tests/telemetrySimulator.test.ts)
  verifies that simulator. Keep this useful demo/test path isolated; do not
  relabel its output as live telemetry.
- [src/firebase/config.ts](./src/firebase/config.ts) considers Auth/Firestore
  configured only when required Vite values exist. Its fallback Firebase
  initialization is for local development and must never be treated as a
  production data source.
- [src/firebase/auth.ts](./src/firebase/auth.ts) has sign-in methods but no
  public account-creation method. Profiles are administrator-provisioned;
  missing/unapproved profiles receive no access.
- [firestore.rules](./firestore.rules) already denies client writes for miners
  and telemetry, and reserves user provisioning for trusted administration.
  Preserve that boundary. The current roles are viewer/operator/admin and do
  not model an investor's own private account and allocation.
- [src/firebase/firestoreService.ts](./src/firebase/firestoreService.ts)
  persists only selected site records; the main fleet and most dashboard state
  are not backed by a real-device ingestion pipeline.
- [firebase.json](./firebase.json), [.firebaserc](./.firebaserc), and
  [.github/workflows/ci-cd.yml](./.github/workflows/ci-cd.yml) show an existing
  Firebase Hosting + Google Cloud Actions deployment path, conditional on
  correctly configured GitHub environments, project variables, and service
  account credentials.
- [src/components/miners/MinersView.tsx](./src/components/miners/MinersView.tsx)
  exposes controls whose present behavior is simulator/context behavior, not a
  safe production hardware command channel.
- [src/components/profitability/ProfitabilityView.tsx](./src/components/profitability/ProfitabilityView.tsx)
  models returns from catalog yield estimates, difficulty multipliers, and
  market prices. This is not a user-specific realized-profit ledger.

### Owner decisions captured

- **Hosting:** GCP, retaining Firebase Hosting for the SPA and adding trusted
  backend services.
- **Project identifier:** `mineriotadhd`. Confirm this is the intended
  production project and that it is owned/controlled by you before deployment;
  the repository currently selects this Firebase project by default.
- **Initial ASIC scope:** Z15, Z15Pro, and X9 as supplied names. Exact
  manufacturer is reported as Antminer. Exact model identifiers, firmware
  versions, telemetry interfaces, miner count, and network arrangement remain
  to be verified before selecting or enabling adapters.
- **Account onboarding:** invitation-only. Invited users still require explicit
  approval and receive only their own approved records.
- **Initial investor output:** clearly labeled estimates only; no realized
  earnings statements or payout allocations in the first release.
- **Electricity input:** UPPCL rural billing, owner-reported at ₹700/month.
  Verify the current bill, actual kWh, applicable tariff, and fixed charges
  before using this amount in any estimate; do not treat it as metered cost.
- **Not yet defined:** GCP region, exact ASIC models/firmware and quantities,
  pool data source, telemetry cadence/retention, and a documented investment
  weighting for estimates.

### Failure vectors and required mitigations

| Failure vector | Why it matters | Required mitigation |
|---|---|---|
| Simulated values are mistaken for live data | Users or investors could rely on fabricated hashrate, shares, rewards, or profit | Distinct demo/live mode, source and freshness on every reading, no demo fallback in production, and a visible stale/offline state |
| Publicly exposing miner management ports | A compromised miner can disrupt the farm or leak credentials | Outbound-only connector, network isolation, per-site identity, allowlisted device protocols, no public ASIC ports |
| Client-side role or balance manipulation | Browser code is user-controlled; investor funds and private data are at stake | Backend authorization on every request; trusted role provisioning; ledger writes only by server; negative authorization tests |
| Cross-user leakage in shared collections | Current viewer access is site-wide, not investor-scoped | Explicit tenant/owner relationship on every investor record and server-side ownership filters; test IDOR/cross-account access |
| Estimated returns presented as guaranteed | Yield changes with pool performance, difficulty, fees, uptime, power tariff, and price | Separate forecast from realized payout, disclose assumptions/period, use reconciled data, and require reviewed contract/accounting rules |
| High-volume telemetry makes the system expensive or unreadable | Per-second writes and unbounded history cause cost, query, and retention problems | Confirm cadence/scale, batch ingestion, retain raw data only for a defined period, and create rollups |
| Remote controls cause unsafe state changes | A timeout/retry may repeat or obscure a reboot/configuration action | Begin read-only; later use an allowlisted command queue, idempotency key, operator confirmation, device acknowledgement, timeout, and immutable audit |
| Auth account exists but is not approved | Current sign-in does not itself provision a role; users can mistake identity for access | Admin-reviewed approval workflow, status messaging, recovery/audit, no self-assigned role |
| Investor agreement or payout method is undefined | Allocation arithmetic could be internally consistent but legally/economically wrong | Block investor payout implementation until the owner and professional advisers approve the policy and contract terms |

### Scope guardrails for the first release

- Do not accept deposits, custody assets, initiate transfers, or promise a return.
- Do not expose miner IP addresses, pool passwords, API keys, or device endpoints
  to the browser or general logs.
- Do not enable internet-reachable ASIC control, arbitrary shell commands, or
  automatic power/pool changes.
- Do not mix demo records with production records or import the mock rewards as
  real history.
- Do not migrate all telemetry to a new vendor before measuring expected volume,
  storage cost, recovery needs, and freshness requirements.

## 3. Implementation blueprint and state contracts

```mermaid
flowchart LR
  ASIC[ASICs / pool / meter on private LAN] -->|local read-only adapters| Connector[Site connector]
  Connector -->|authenticated outbound telemetry| Queue[Pub/Sub]
  Queue --> Ingest[Cloud Run ingestion API]
  Ingest --> SQL[(Cloud SQL: inventory + financial ledger)]
  Ingest --> Live[Latest validated status projection]
  Browser[Firebase Hosting SPA] -->|Firebase ID token| API[Cloud Run application API]
  API -->|verify identity + role + ownership| SQL
  API --> Live
  API --> Audit[Append-only audit events]
  Auth[Firebase Auth] --> Browser
  Auth --> API
  API -->|approved command only; later phase| CommandQueue[Command queue]
  CommandQueue --> Connector
```

### Phased delivery and gates

1. **Gate 0 — owner decisions and cloud inventory**
   - Confirm production Google Cloud project/region, domain, account owner,
     expected miner count, models/firmware, pool(s), power meter source, and
     reporting cadence.
   - Verify current Firebase project access, billing/quotas, GitHub Actions
     environments, service-account scopes, domain ownership, backup policy, and
     production/staging separation. Do not paste credentials into chat or source.
   - Establish demo/production separation and written telemetry freshness and
     retention requirements.
2. **Phase 1 — trustworthy, read-only real monitoring**
   - Implement device adapters for confirmed ASIC models and a site connector
     that can run behind the user's firewall and reconnect safely.
   - Validate and timestamp every reading; include source/device ID, schema
     version, receive time, sequence/duplicate identity, and quality/freshness.
   - Ingest over an authenticated queue/API; update live status and persist
     bounded history/rollups. Display stale, disconnected, and unknown states
     distinctly from zero-valued measurements.
   - Keep demo mode separately selectable for local development only.
3. **Phase 2 — owner/admin fleet operations**
   - Add owner/admin inventory management for ASIC model, serial, site, network
     alias, expected hashrate/power, firmware, pool binding, installation date,
     and lifecycle state.
   - Admin actions go through the backend with role checks and an audit record.
     Use non-sensitive connection references; never store pool credentials in
     public documents.
   - Add role administration: owner (immutable/break-glass protected), admin,
     operator, viewer, and investor/customer. Use least privilege; require
     explicit approval and MFA for privileged accounts where supported.
   - Do not enable actual remote commands until hardware compatibility,
     confirmation UX, timeouts, command acknowledgements, and recovery are tested.
4. **Phase 3 — investor accounts and clearly labeled estimates**
   - Add account registration/invitation, verified identity, pending approval,
     and explicit account-to-investment/farm relationships. Registration never
     grants access to other investor accounts.
   - Owner-approved estimation policy defines each investor's hypothetical
     share basis, cost treatment, currency, and period. Clearly label outputs
     as estimates with assumptions and data freshness; never describe them as
     realized, owed, or guaranteed returns.
   - Use measured miner performance and verified cost inputs where available;
     do not treat the reported UPPCL monthly amount as a validated tariff or
     meter reading until checked against source bills.
   - Limit the first release to estimates. Do not expose realized earnings,
     downloadable financial statements, or payout controls until pool/wallet
     receipts are reconciled and a separate accounting/legal design is approved.
5. **Phase 4 — production hardening and operations**
   - Separate staging/production projects and databases; deploy immutable
     artifacts through protected GitHub environments with approval gates.
   - Add database backups/PITR, restore drills, rate limits, alerting, cost
     budgets, dependency patching, and incident/runbook ownership.
   - Conduct access-control, reconnect/outage, load/cost, backup-restore,
     financial reconciliation, and owner acceptance tests before inviting users.

### Data and permission contracts

- **Identity:** Firebase UID is the stable principal. The server verifies ID
  tokens. Only trusted owner/admin workflows can approve accounts or change
  roles; a signed-in identity alone grants no data access.
- **Role boundary:** server-side authorization is authoritative. UI navigation
  can hide unavailable actions but is not a security control. Investor access is
  record-scoped and enforced on every read/write, not just by filtering a page.
- **Device record:** owner-defined inventory metadata is separate from
  ingestion-owned telemetry. Device status and readings are writable only by
  validated ingestion services, never by client controls.
- **Telemetry record:** immutable observation identity, device, measured time,
  received time, units, value, source, and quality marker. Duplicate deliveries
  are idempotent. Current state is a projection; history has a documented
  retention and downsampling policy.
- **Financial ledger:** amounts use fixed-precision decimal/currency fields,
  stable external-source references, period and account IDs, actor, timestamps,
  and immutable correction linkage. No browser-supplied “profit” value is
  authoritative.
- **Audit:** record actor, action, affected entity, request/idempotency ID,
  result, and timestamp. Never record passwords, tokens, private keys, or
  unnecessary personal data.

### File mutation manifest for the implementation (not changed in this plan)

- `[NEW]` `server/` or a separately deployed backend package: authenticated
  APIs, role/ownership enforcement, data validation, ingestion and ledger
  services. Final layout depends on the selected runtime.
- `[NEW]` `connector/`: private-LAN device/pool/meter adapters, outbound
  authentication, buffering, and reconnect behavior. Exact adapter files depend
  on confirmed models and source protocols.
- `[NEW]` database migrations and schema: transactional inventory, memberships,
  investor agreements, ledger, telemetry projections, and audit records.
- `[MODIFY]` `src/context/MineriotContext.tsx`: replace production simulator
  data source with API/live subscriptions while retaining an explicit demo path.
- `[MODIFY]` `src/firebase/auth.ts`, `src/context/AuthContext.tsx`, and
  `src/components/auth/AuthModal.tsx`: account lifecycle and approved roles;
  never introduce client-side role assignment.
- `[MODIFY]` `src/App.tsx`: role-aware owner/admin/operator/investor screens and
  explicit live/demo status.
- `[MODIFY]` miner, profitability, wallet, and rewards views: use persisted,
  authorized, source-labeled data; split forecast from reconciled realized
  results.
- `[MODIFY]` `firestore.rules`: keep clients from writing server-owned telemetry,
  account roles, device state, or ledger records; add rules only for deliberately
  client-readable projections.
- `[MODIFY]` `firebase.json`, `.github/workflows/ci-cd.yml`, and deployment
  configuration: preserve static hosting, add backend/connector build and
  staged deployment only after project/environment IDs and identities are
  confirmed.
- `[NEW]` tests for API authorization, cross-account isolation, ingest
  validation/idempotency, ledger allocation/reconciliation, and command safety.

The path above is a proposed manifest, not an instruction to create a particular
runtime package before the deployment and device choices are confirmed.

## 4. Validation protocol and acceptance criteria

### Automated checks

- Preserve the existing `npm run lint`, `npm test`, and
  `npm run test:rules` gates.
- Test that production builds fail closed when cloud configuration is missing
  and never display simulator fixtures as live.
- Test anonymous, pending, viewer, operator, admin, owner, and investor
  permissions at the API/rules boundary, including cross-user ID substitution.
- Test telemetry schemas, invalid units/ranges, duplicate/replayed events,
  delayed/out-of-order readings, connector reconnection, queue retries, and
  stale-state thresholds.
- Test investment allocation with decimal rounding, zero/negative/no-revenue
  periods, changes in participation effective dates, expense caps, corrections,
  and repeat period-close requests.
- Test restore from backup and reconciliation from raw source statements.

### Owner acceptance checks

1. Register a test ASIC using the exact supported model and confirm the screen
   identifies its data source and last-seen timestamp.
2. Disconnect the connector and verify the UI turns stale/offline rather than
   continuing to animate plausible readings.
3. Confirm an investor sees only their own approved investment and statement;
   changing identifiers in requests never exposes another user's data.
4. Compare a sample distribution to independently approved pool, wallet, power,
   and expense source records; the forecast is visibly separate.
5. Confirm an operator cannot approve accounts or change investment ledger
   entries, and an investor cannot invoke admin or miner controls.
6. Confirm no privileged action reaches a miner without an explicit confirmation
   and a logged acknowledgement.
7. Verify staging and production use different data stores and that a restore
   drill meets the agreed recovery-point/recovery-time objectives.

## 5. Rollback and failure containment

- Deploy backward-compatible schema changes first; take a verified backup before
  any migration that changes production records.
- Keep the prior Hosting release and backend revision available for rollback.
  Promote frontend and API revisions as a compatible pair; do not roll back
  database changes destructively.
- Feature-flag live ingestion, investor statements, and remote commands
  separately. If telemetry is invalid or stale, fail visibly to “unknown/stale”;
  never fall back to simulated readings in production.
- On collector failure, buffer a bounded amount locally, alert on data age, and
  replay with idempotent event IDs after reconnect. Do not let a queue outage
  block miner operation.
- On accounting discrepancy, freeze period close/distribution, preserve source
  records, and require owner/accountant review. Correct with linked reversal
  entries rather than edits.
- Keep remote hardware control disabled until a separately reviewed rollout.
  Provide a kill switch that stops command dispatch without stopping read-only
  monitoring.
- Establish explicit SLOs, alert thresholds, backup retention, and spend caps
  before launch; assign a human owner for every production alert.

## Decisions required before implementation

1. **Production region and ownership:** confirm the GCP region and that
   `mineriotadhd` is your intended production project, with billing, Firebase
   services, and domain under your control. Never send keys or service-account
   JSON in chat.
2. **Device adapter validation:** provide exact ASIC manufacturer/model names,
   firmware versions, miner count, and whether the site can run a small
   outbound-only connector.
3. **Source and retention requirements:** identify the pool(s), meter or bill
   source, desired telemetry interval, and raw/history retention.
4. **Estimate policy:** estimate-only is confirmed. Define and disclose the
   hypothetical investment weighting, cost assumptions, currency, reporting
   period, and the source/freshness of each input. A later realized earnings or
   payout feature requires a separate approved agreement and qualified local
   legal/accounting review. Do not accept funds or promise returns based on
   estimates.
