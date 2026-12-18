# Copilot Instructions

## Project architecture

- This is a Vite React/TypeScript single-page application. The browser entry is `src/main.tsx`; `src/App.tsx` wraps the layout in `AuthProvider` and `MineriotProvider`, then selects the active screen from the dashboard navigation.
- Screen components live in `src/components/<area>/` and read shared fleet, telemetry, and finance state through `useMineriot()` from `src/context/MineriotContext.tsx`. Keep shared state and cross-screen actions in that context rather than duplicating them in individual views.
- `src/types/mineriot.ts` defines the shared domain types. `src/data/mockData.ts` provides the initial fleet, pool, telemetry, wallet, expense, alert, and audit data; `src/data/asicCatalog.ts` provides coin and ASIC catalog data.
- `MineriotContext` defaults to mock-miner mode and updates simulated telemetry on an interval. `src/services/cryptoPrices.ts` fetches CoinGecko prices, caches successful results, and falls back to baseline catalog prices.
- Firebase integration is split between `src/firebase/auth.ts` and `src/firebase/firestoreService.ts`, with initialization and `VITE_FIREBASE_*` configuration in `src/firebase/config.ts`. Fleet snapshots and selected miner, incident, and audit operations use Firestore when Firebase credentials are configured; most screen state is maintained in React context.

## Build, test, and lint

- `npm run dev` — start Vite on port 3000.
- `npm run build` — create the production bundle in `dist/`.
- `npm run preview` — serve the production bundle on `0.0.0.0` for local or forwarded-port access.
- `npm run lint` — run the TypeScript compiler with `--noEmit`.
- `npm test` — run the TypeScript tests under `src/tests/` with Node's test runner through `tsx`.
- Run one test file with `npx tsx --test src/tests/cryptoPrices.test.ts` (replace the path with the desired file under `src/tests/`).

## Repository conventions

- Keep UI-specific rendering in the relevant component under `src/components/`; shared state, simulation, derived fleet KPIs, and actions belong in `MineriotContext`.
- Reuse domain types from `src/types/mineriot.ts` and initial values from `src/data/` rather than introducing competing shapes or duplicating seed data in views.
- Tests use `node:test` (`describe`/`it`) and `node:assert/strict`; test files are TypeScript and run through `tsx`.
- Styling uses Tailwind CSS v4 through `@tailwindcss/vite`. Global theme values and base styles are in `src/index.css`; `font-mono` and `tabular-nums` are used for telemetry values.
- The `@` import alias points to the repository root in both `vite.config.ts` and `tsconfig.json`.
- Firebase web settings are supplied through `VITE_FIREBASE_*` environment variables; preserve the existing no-credentials behavior for local development.
