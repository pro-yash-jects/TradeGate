# TradeGate — Risk-Gated Paper Trading & Portfolio Execution Platform

TradeGate is a full-stack equity paper-trading terminal and pre-trade compliance platform built with **Node.js, Express 5, MongoDB, React 19, Vite, Tailwind CSS, and Recharts**.

Every buy and sell order is validated against server-side market quotes, evaluated by a configurable **Risk Gate Engine**, and settled atomically with escrow reservations and weighted-average cost-basis accounting.

---

## Architecture Overview

```mermaid
flowchart LR
  UI["React 19 Terminal<br/>(Dashboard / Order Ticket / Admin Ops)"] -->|JWT + Idempotency-Key| API["Express 5 REST API<br/>(Helmet, Rate Limit, Zod)"]
  API --> Market["MarketDataService<br/>(TTL Cache + Coalescing)"]
  Market -->|Primary| Twelve["TwelveData / Finnhub / Yahoo Finance"]
  Market -->|Fallback| Sim["Deterministic Equity Simulator"]
  API --> Risk["RiskGateService<br/>(Halt, Limits, Threshold, Limit Match)"]
  Risk -->|Within Limits| Exec["TradingService<br/>(Atomic $gte Settlement)"]
  Risk -->|Escalated / Limit| Escrow["Escrow Hold<br/>(reservedCash / reservedQuantity)"]
  Escrow -->|Admin Approve/Reject| Exec
  Exec --> DB[(MongoDB<br/>Users, Holdings, Transactions, RiskPolicy)]
```

### Order Execution Pipeline

1. **Pre-Trade Validation & Idempotency**: Requests are schema-validated via Zod (`validate.js`), authenticated against live MongoDB account status, and deduplicated via `Idempotency-Key` / `clientOrderId` compound indexes.
2. **Authoritative Server Pricing**: Market and marketable-limit orders never trust client-submitted prices; quotes are resolved via `marketDataService` (with 20s TTL caching and concurrent request coalescing).
3. **Risk Gate Evaluation**:
   - **Auto-Execute (`approved`)**: Market or immediately marketable limit orders within `autoApproveMaxNotional` execute instantaneously.
   - **Compliance Queue (`pending`)**: Orders exceeding `autoApproveMaxNotional` (default `$10,000`) or submitted while `gateAllOrders` is enabled lock cash/shares in escrow until reviewed by an administrator.
   - **Resting Limit (`pending`)**: Non-marketable limit orders lock escrow and can be cancelled by the owner or triggered when market prices cross the limit.
4. **Concurrency-Safe Settlement**: Conditional `findOneAndUpdate` filters (`cashBalance: { $gte: totalAmount }`, `quantity: { $gte: quantity }`, `status: 'pending'`) prevent double-spend races and double-approval bugs.

---

## Key Engineering Highlights

- **Atomic Escrow & Cost-Basis Accounting**: Tracks `cashBalance`, `reservedCash`, per-symbol `quantity`, `reservedQuantity`, weighted-average `avgBuyPrice`, `totalCostBasis`, and `realizedPnl`.
- **Resilient Market Data Adapter**: Supports **TwelveData**, **Finnhub**, **Yahoo Finance** (zero-key live quotes & OHLCV), and a deterministic intraday simulator fallback (`MARKET_PROVIDER=auto|yahoo|twelvedata|finnhub|simulated`) with in-flight request coalescing to avoid rate-limit exhaustion.
- **Compliance & Risk Operations Console**: Administrators can approve/reject queued orders with audit notes, tune risk thresholds or trigger an emergency `tradingHalted` circuit breaker live, and inspect/fund/suspend trader accounts.
- **Accessible, Modern Frontend**: Built with native `<dialog>` modals (`showModal()` + light-dismiss fallback), `:user-invalid` post-interaction form validation, `color-scheme` dark/light persistence without FOUC, route-level code splitting, and CSV ledger export.
- **Automated Verification**: Backend unit & HTTP/MongoDB integration test suite (`node --test`, `supertest`, `mongodb-memory-server`), ESLint, Vite production build checks, and GitHub Actions CI.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Backend** | Node.js 22, Express 5, Mongoose 9, Zod, JWT, bcrypt, Helmet, express-rate-limit |
| **Database** | MongoDB 8 (Users, Holdings, Transactions, RiskPolicy) |
| **Frontend** | React 19, Vite 7, React Router 7, Tailwind CSS v4, Recharts 3, Lucide Icons |
| **Testing & DevOps** | `node:test`, Supertest, MongoDB Memory Server, Docker Compose, Nginx, GitHub Actions |

---

## Quick Start

### Option 1: Docker Compose (Recommended)

```bash
docker compose up --build
```

- Frontend Terminal: `http://localhost:8080`
- Backend API & Health Check: `http://localhost:3000/api/health`
- OpenAPI 3.0 Spec: `http://localhost:3000/api/docs/openapi.json`

### Option 2: Local Development

**1. Backend setup**

```bash
cd backend
cp .env.example .env
npm install
npm run seed    # Seeds demo Trader & Compliance Admin accounts + sample portfolio
npm run dev
```

**2. Frontend setup**

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173`.

### Seeded Demo Accounts

| Role | Email | Password |
| --- | --- | --- |
| **Trader** | `trader@tradegate.io` | `Trader@1234` |
| **Compliance Admin** | `admin@tradegate.io` | `Admin@1234` |

---

## Running Tests & Quality Checks

```bash
# Backend unit + MongoDB integration test suite
cd backend && npm test

# Frontend lint & production build
cd frontend && npm run lint && npm run build
```

---

## Core API Endpoints

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Service, MongoDB, and market provider health |
| `GET` | `/api/docs/openapi.json` | Public | OpenAPI 3.0 contract |
| `POST` | `/api/auth/signup` | Public | Register trader account (`$100,000` paper capital) |
| `POST` | `/api/auth/login` | Public | Authenticate and receive JWT |
| `GET` | `/api/auth/me` | Bearer | Current profile and cash/escrow balances |
| `GET` | `/api/stocks/search?q=` | Public | Search tickers by symbol, company, or sector |
| `GET` | `/api/stocks/search/:symbol` | Public | Normalized quote for a symbol |
| `GET` | `/api/stocks/quotes?symbols=` | Public | Batch quote lookup |
| `GET` | `/api/stocks/history/:symbol?days=` | Public | Historical OHLCV series (`7`, `30`, `90`, `365`) |
| `GET/POST/DELETE` | `/api/stocks/watchlist` | Bearer | Persist user watchlist tickers |
| `GET` | `/api/transactions/portfolio` | Bearer | Computed equity, allocation, and P&L |
| `POST` | `/api/transactions/buy` \| `/sell` | Bearer | Place market or limit order (`Idempotency-Key` supported) |
| `POST` | `/api/transactions/:id/cancel` | Bearer | Cancel own pending order and release escrow |
| `POST` | `/api/transactions/match-limits` | Bearer | Evaluate open limit orders against live quotes |
| `GET` | `/api/transactions/all` | Admin | View all platform orders |
| `PATCH` | `/api/transactions/:id` | Admin | Approve or reject pending compliance order |
| `GET/PATCH` | `/api/transactions/policy` | Admin | View/update TradeGate risk policy & circuit breaker |
| `GET/PATCH` | `/api/auth/users` | Admin | View trader directory, fund wallets, suspend/activate |
