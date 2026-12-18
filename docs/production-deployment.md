# Production deployment on Google Cloud

MINERIOT's browser application is deployed to Firebase Hosting. The pipeline
uses GitHub Actions OpenID Connect (OIDC) and Google Cloud Workload Identity
Federation (WIF), so deployments do not need long-lived service-account keys.

## Deployment boundary

This deployment publishes the Vite single-page application and its Firebase
Hosting configuration. It does not deploy a Cloud Run API, site connector,
Pub/Sub ingestion pipeline, or financial ledger. The dashboard's miner,
pool, and profitability data remain simulated, even when Firebase
Authentication and Firestore are configured. Do not describe the current
deployment as live miner monitoring or use its modeled outputs as realized
income or investor statements.

Do not deploy to a Google Cloud/Firebase project until its owner has verified
project ownership, billing, and the intended production target. The repository
currently selects `mineriotadhd` as its default Firebase project.

## One-time setup

1. Create separate Firebase projects for staging and production. Keep the
   staging project ID in the repository variable `STAGING_FIREBASE_PROJECT_ID`.
   The production workflow fails if this variable is missing or matches the
   production project ID.
2. Register a Firebase web app in each project. Configure its Authentication
   providers and authorized domains in the Firebase console. Do not use
   production credentials in staging.
3. Create a GitHub Actions environment named `hosting-staging` and another
   named `production`. In each environment, set these **variables**:
   - `FIREBASE_PROJECT_ID`
   - `FIREBASE_API_KEY`
   - `FIREBASE_AUTH_DOMAIN`
   - `FIREBASE_STORAGE_BUCKET`
   - `FIREBASE_MESSAGING_SENDER_ID`
   - `FIREBASE_APP_ID`
   - `GCP_WORKLOAD_IDENTITY_PROVIDER` — full provider resource name
   - `GCP_DEPLOYER_SERVICE_ACCOUNT` — deployer service-account email
4. Configure a WIF OIDC provider for `https://token.actions.githubusercontent.com`
   with attribute mappings for `google.subject=assertion.sub`,
   `attribute.repository=assertion.repository`,
   `attribute.ref=assertion.ref`, and
   `attribute.environment=assertion.environment`. Restrict it to this repository
   and these claims:
   - `hosting-staging` may deploy `main` and same-repository pull-request
     previews (`refs/pull/*`).
   - `production` may deploy only `refs/heads/main`.

   Bind separate staging and production service accounts to the corresponding
   environment claim and repository. Grant only the project-level permissions
   needed to publish Hosting releases and deploy Firestore rules/indexes. Do
   not grant Owner or Editor just to make deployment work.
5. Protect the `production` GitHub environment with required reviewers and
   restrict deployment branches to `main`. Protect `main` with your normal
   review and status-check requirements.
6. Add the production project's hosted domain to Firebase Authentication's
   authorized domains. Configure any custom domain and DNS in Firebase
   Hosting; its managed certificates require DNS verification and provisioning.
7. Create a Google Cloud billing budget with alert thresholds for both projects
   and assign an owner to review cost and availability alerts.

Firebase web configuration is compiled into the browser bundle and is not a
secret. Restrict its use with Firebase/Google Cloud application settings and
Authentication/Firestore security rules. Never place service-account JSON,
private keys, or other server credentials in `VITE_*` variables.

## Automated rollout

- Pull requests run TypeScript checks, application tests, Firestore rules tests,
  and a Firebase-configured build. Same-repository pull requests also receive
  an expiring Hosting preview.
- A push to `main` publishes Firestore rules/indexes and a versioned staging
  Hosting channel.
- After the `production` environment's approval, the workflow confirms that
  the release is still the latest `main` commit, verifies production Firebase
  configuration and project separation, rebuilds with production settings,
  then deploys rules/indexes and the SPA.
- Each deploy targets the project configured for its GitHub environment.
  Staging and production credentials are separate short-lived WIF identities.

The production workflow currently deploys Firebase Hosting and Firestore rules
only. There is no backend service or production database migration in this
pipeline.

## Rollback and operational limits

Use Firebase Hosting's release history to restore a previous Hosting release.
Do not roll back Firestore rules independently if the deployed frontend
requires the newer rules; validate a compatible release pair. Keep rule
changes backward-compatible and run `npm run test:rules` before promotion.

Before enabling actual mining operations, complete the owner decisions and
gates in the production plan: confirm hardware and data sources, define
telemetry freshness and retention, implement a trusted backend and outbound-only
site connector, and test authorization, backups, restore, monitoring, and
cost controls. Until then, the current static deployment is an authenticated
simulation dashboard, not a production mining control plane.
