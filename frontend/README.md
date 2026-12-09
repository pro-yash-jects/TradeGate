# TradeGate Frontend

React 19 + Vite trading terminal and compliance dashboard for TradeGate.

## Features

- **Portfolio & Market Dashboard**: KPI valuation strip, normalized real-time/simulated quotes, multi-range Recharts price history (`7D`–`1Y`), capital allocation chart, holdings table, and batch-priced watchlist.
- **Order Execution Terminal**: Market & limit buy/sell tickets with live quote lookup, quick position sizing (`25%`, `50%`, `Max`), pre-trade Risk Gate previews, idempotent submissions, limit fill evaluation, and CSV ledger export.
- **Compliance Operations Console**: Admin approval queue with native `<dialog>` audit review modals, live Risk Policy configuration (notional threshold & circuit breaker halt), and user capital/status controls.
- **Theme & Accessibility**: FOUC-free Light/Dark/System `color-scheme` syncing, post-interaction `:user-invalid` validation, and keyboard-accessible regions.

## Local Development

```bash
npm install
cp .env.example .env
npm run dev
```

Runs on `http://localhost:5173` and proxies `/api` requests to `http://localhost:3000`.

## Scripts

- `npm run dev` — Start Vite dev server
- `npm run build` — Build production bundle with route-level code splitting
- `npm run preview` — Preview production build
- `npm run lint` — Run ESLint
