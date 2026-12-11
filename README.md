# InsparX — Parametric Micro-Insurance for Indian Gig Workers

**InsparX** is a mobile-first PWA and full-stack parametric insurance platform built for Indian gig-economy riders (Swiggy, Zomato, Uber, Zepto, Blinkit, Dunzo). It pairs live weather/air-quality telemetry with behavioral risk scoring, zero-touch parametric triggers, human-reviewed manual claims, and instant UPI payouts.

---

## Architecture

```text
+-----------------------------------------------------------------------+
|  React 19 PWA (Vite 6 · Tailwind v4 · React Router · Leaflet · Recharts)
|  - Dark/Light theme, EN/HI/TE i18n, Service Worker shell, SSE client   |
+-----------------------------------+-----------------------------------+
                                    | HTTPS / REST + SSE (/api/*)
+-----------------------------------v-----------------------------------+
|  Express 4 Server (server.ts)                                         |
|  - Helmet CSP · express-rate-limit · Zod validation · HS256 JWT       |
|                                                                       |
|  Routes: /auth · /profile · /policies · /claims · /weather            |
|          /notifications · /shifts · /wallet · /rewards · /referrals   |
|          /assistant · /public · /partner · /admin (and /auth/admin)   |
|                                                                       |
|  Services:                                                            |
|   ├─ weatherService     (Open-Meteo Forecast/AQI/Geo + sim fallback)  |
|   ├─ forecastService    (24h hourly probabilities + >=60% alerts)     |
|   ├─ pushService        (VAPID Web Push + in-app fallback)            |
|   ├─ shiftService       (Shift windows, 14h auto-end, hourly rates)   |
|   ├─ walletService      (Running ledger, Mon 06:00 IST billing, UPI)  |
|   ├─ evidenceService    (Multer, EXIF parse/strip, pHash, Gemini AI)  |
|   ├─ fraudService       (0-100 anomaly score & payout freeze)         |
|   ├─ assistantService   (Scoped EN/HI/TE tools + FAQ fallback)        |
|   ├─ rewardsService     (Safe Rider streaks & initials leaderboard)   |
|   ├─ triggerRulesService (Versioned rules, IST hours & 7d dry run)    |
|   ├─ parametricEngine   (Zero-touch triggers + shift & rule gates)    |
|   ├─ claimService       (Server payouts, telemetry score, state FSM)  |
|   ├─ riskEngine         (Gemini AI + heuristic dynamic pricing)       |
|   └─ notificationService (SSE fan-out + 25s heartbeats)               |
+-----------------------------------+-----------------------------------+
                                    | Priority Fallback Chain
        +---------------------------+---------------------------+
        v                           v                           v
  1. Supabase Postgres        2. MongoDB (Mongoose)      3. Local JSON
  (migrations 001 & 002)      (MONGODB_URI)              (INSPARX_DATA_DIR/store.json)
```

---

## Parametric Zero-Touch Triggers

| Trigger | Fires When | Category | Lost Hours | Minimum Tier |
| :--- | :--- | :--- | :--- | :--- |
| `HEAVY_RAIN` | Rain ≥ 7.5 mm/h (≥ 5.0 mm/h with **Monsoon Surge Cover**, +1 h) | `WEATHER` | 3 h (+1 h rider) | `Essential` |
| `STORM` | Wind speed ≥ 50 km/h | `WEATHER` | 3 h | `Essential` |
| `HEATWAVE` | Temperature ≥ 40°C | `HEALTH` | 2 h | `Shield Plus` |
| `SEVERE_AQI` | US AQI ≥ 300 | `HEALTH` | 2 h | `Shield Plus` |

- **Eligibility:** Worker must be onboarded, on an active shift (`Shift Mode`, auto-ends at 14h), policy status must be `ACTIVE`, tier must meet the minimum tier, and `locationPermission` must be enabled.
- **Billing Options:** Weekly plan (Monday 06:00 IST, skipped when `PAUSED`) or Pay-Per-Active-Hour (`₹1.2/hr` Essential, `₹1.6/hr` Shield Plus, `₹2.4/hr` Sanctuary Pro).
- **Idempotency:** Each claim stores `triggerKey = TRIGGER:city:IST-date` so a worker receives at most one payout per trigger, city, and IST calendar day.
- **Auto-Settlement:** `Sanctuary Pro` members with a configured UPI ID (and unfrozen payouts) are automatically settled (`PAID`) on trigger fire and credited to the Wallet Ledger.
- **Server Payout Formula:** `max(₹80, round((dailyEarnings / workingHours) * hours * ratio))`, where `ratio = 1.0` with `Zero-Deductible Express` and `0.85` otherwise, plus `₹500/hospital day` (up to 10 days) for `ACCIDENT` claims with the `Accident & Hospital Cash` (+₹9/wk) rider, capped at remaining policy coverage.

---

## Claim State Machine

```text
PENDING ──▶ PROCESSING ──▶ APPROVED ──▶ PAID
   │            │             │
   └────────────┴─────────────┴──▶ REJECTED (admin-only from APPROVED)
```

- Workers can submit `MANUAL` claims only (max 3 per rolling 7 days; blocked when policy is `PAUSED` or `REVIEW`).
- Manual telemetry confidence is computed dynamically from live/simulated weather and worker behavioral metrics:
  - `confidence >= 80 && amount <= ₹1,500` (non-`ACCIDENT`): eligible for worker `Verify & Approve`.
  - `confidence < 50` (non-`ACCIDENT`): auto-rejected on telemetry verification.
  - `50 <= confidence < 80`, `amount > ₹1,500`, or `ACCIDENT`: `reviewRequired = true`, routed to the admin review queue.
- `PAYOUT` is strictly allowed only from `APPROVED`. Invalid transitions return `409 Conflict`.

---

## Storage Setup

InsparX requires **no `.env` file** to run locally (it defaults to local JSON persistence, simulated offline/Open-Meteo weather, and dev OTP `123456`).

### 1. Local JSON Store (Zero Config)
- Stores data atomically (`.tmp` write + rename) in `$INSPARX_DATA_DIR/store.json` (defaults to `./data/store.json`).

### 2. MongoDB
- Set `MONGODB_URI` in `.env` (e.g. `mongodb://127.0.0.1:27017/insparx`).

### 3. Supabase Postgres
- Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in `.env`.
- Run all three idempotent SQL migrations in the Supabase SQL Editor:
  1. [`supabase/migrations/001_insparx_schema.sql`](supabase/migrations/001_insparx_schema.sql)
  2. [`supabase/migrations/002_insparx_v2_features.sql`](supabase/migrations/002_insparx_v2_features.sql)
  3. [`supabase/migrations/003_insparx_v3_features.sql`](supabase/migrations/003_insparx_v3_features.sql)
- If migration `002` or `003` has not yet been applied, InsparX logs a clear startup warning and gracefully falls back until applied.

---

## Demo Accounts

| Role | Email | Password |
| :--- | :--- | :--- |
| **Worker Demo** | `demo.worker@insparx.in` | `Demo@1234` |
| **Operations Admin** | `admin@insparx.in` | `Admin@1234` |
| **Fleet Partner** | `partner@insparx.in` | `Partner@1234` |

---

## Scripts & Testing

```bash
# Development server (Express + Vite HMR)
npm run dev

# Production build & server
npm run build
npm start

# Typecheck, unit/integration tests, and production build
npm run lint
npm test
npm run check

# Playwright E2E smoke test
npm run test:e2e
```

---

## Security Notes

- **Server-Side Money Logic:** Client-submitted `amountValue` or `triggerSource: "ZERO_TOUCH"` on `POST /api/claims` are rejected (`400`) via strict Zod schemas.
- **Auth & OTP Hardening:** `NODE_ENV=production` refuses startup without a `>= 32`-character `JWT_SECRET`. JWTs pin `HS256`, stream tokens (`scope: "sse"`, 2-minute TTL) are rejected on normal API routes, login runs a constant-time `scryptSync` dummy check on unknown emails, and OTPs use `crypto.randomInt`, `crypto.timingSafeEqual`, a 2-minute TTL, and a 5-attempt lockout.
- **Rate Limiting & Headers:** `express-rate-limit` protects Auth (`20 / 15m`), OTP (`10 / 10m`), and `/api` (`300 / 1m`). `helmet` enforces a production CSP and `express.json` enforces a `100kb` payload limit.
- **CSV Export Safety:** `/api/admin/claims.csv` neutralizes formula injection on cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r`.
