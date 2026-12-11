# Changelog

All notable changes across the InsparX security hardening, parametric engine, PWA redesign, and test suite are documented here.

## [2.1.0] — 2026-12-11

### Added (P1–P3 Feature Upgrades)
- **Shift Mode (`server/services/shiftService.ts`, `server/routes/shifts.ts`):** Added Home `"Go On Shift"` toggle with live shift timer, weekly covered-hours counter, 14-hour automatic shift cap (`autoEndExpiredShifts`), shift-window enforcement in `parametricEngine`, and Pay-Per-Active-Hour pricing (`₹1.2/hr` Essential, `₹1.6/hr` Shield Plus, `₹2.4/hr` Sanctuary Pro).
- **Wallet & Premium Ledger (`server/services/walletService.ts`, `server/routes/wallet.ts`, `src/components/Wallet.tsx`):** Added running-balance wallet ledger (`PREMIUM_DEBIT`, `PAYOUT_CREDIT`, `REFUND`, `REFERRAL_BONUS`), Monday 06:00 IST billing simulation (skipping `PAUSED` cover), UPI AutoPay mandate lifecycle (`create`, `pause`, `revoke`), unpaid-premium deduction from next payout, filterable statement with `jsPDF` monthly statement PDF, and real ledger loss ratio in Admin analytics.
- **Forecast Alerts & Web Push (`server/services/forecastService.ts`, `server/services/pushService.ts`, `public/sw.js`):** Added 24-hour Open-Meteo hourly forecast probability scoring, Home forecast card with Monsoon Surge rider suggestion, daily `>= 60%` `WEATHER` notifications, and `web-push` VAPID support with graceful in-app fallback.
- **Claim Evidence + AI Verification (`server/services/evidenceService.ts`, `server/routes/claims.ts`):** Added `multer` photo uploads (up to 3 jpeg/png/webp photos, max 5 MB), EXIF timestamp/GPS extraction (`exifr`) + EXIF stripping (`sharp`), >24h stale / >25 km GPS flagging, perceptual hashing (`dHash`), Gemini Vision JSON assessment with deterministic fallback, and admin review-queue evidence display.
- **Fraud & Anomaly Scoring (`server/services/fraudService.ts`, `server/routes/admin.ts`):** Added 0–100 claim/user fraud scoring (velocity, dry-day mismatches, duplicate photo pHash, shared device/IP, early onboarding payouts, repeated rejections), forced human review at `>= 70`, Admin `"Risk & Fraud"` tab, and audit-logged payout freeze/unfreeze.
- **InsparX Assistant (`server/services/assistantService.ts`, `server/routes/assistant.ts`, `src/components/AssistantDrawer.tsx`):** Added global multilingual (`en`/`hi`/`te`) chat drawer with Web Speech API voice input, `speechSynthesis` read-aloud, user-scoped server tool calls (`get_policy`, `get_claims`, `get_weather`, `get_wallet`) with tool call logging, confirmation-card manual claim drafting, and FAQ fallback without Gemini.
- **Safe Rider Rewards (`server/services/rewardsService.ts`, `server/routes/rewards.ts`):** Added weekly safety streaks (`safetyDrivingScore >= 85 && harshBraking <= 2`), 4/12/26-week badges, ₹1–₹5 pricing discount lines & reasoning, and initials-only opt-in city leaderboard.
- **Referral Program (`server/routes/referrals.ts`):** Added unique referral codes, share links, and ₹50 `REFERRAL_BONUS` to both users on the referred rider's first premium collection with self-referral, repeat-device, and double-reward protection.
- **Nominee & Personal Accident Add-on (`server/routes/profile.ts`, `server/services/riskEngine.ts`):** Added nominee details on profile and the `Accident & Hospital Cash` (+₹9/week) rider paying ₹500/hospital day (up to 10 days) with required document upload and admin review.
- **Trigger Rules Admin (`server/services/triggerRulesService.ts`):** Moved parametric thresholds, active IST hours, and tier gates into versioned rules editable in Admin Console with audit metadata, 7-day dry-run preview, and non-retroactive evaluation.
- **Public Transparency Log (`server/routes/public.ts`, `src/components/PublicTriggers.tsx`):** Added unauthenticated `/triggers` page and `GET /api/public/triggers` listing fired trigger metrics and worker payout counts with zero PII.
- **Fleet / Platform Partner Portal (`server/routes/partner.ts`, `src/components/PartnerPortal.tsx`):** Added `partner` role (`partner@insparx.in`), bulk CSV rider enrollment & premium billing, and privacy-safe aggregate coverage/payout analytics.
- **Database Migration (`supabase/migrations/003_insparx_v3_features.sql`):** Added v3 columns and tables with automatic fallback detection.

## [2.0.0] — 2026-12-11

### Fixed (Phase 0 Security & Reliability)
- **Claim Fraud Prevention:** Locked `POST /api/claims` to `MANUAL` submissions only; rejected client `amountValue` and `ZERO_TOUCH` via strict Zod schemas (`400`). Added server-side payout formula (`0.85` standard / `1.0` with Zero-Deductible Express), `workingHours` capping, coverage-remaining clamping, rolling 7-day 3-claim cap, and `PAUSED`/`REVIEW` policy blocking (`409`).
- **Strict Claim State Machine:** Enforced `PENDING -> PROCESSING -> APPROVED -> PAID` (with `REJECTED` admin-only from `APPROVED`) for both workers and admins; invalid transitions now return `409 Conflict`.
- **Dynamic Telemetry Confidence:** Replaced hard-coded `89.2%` confidence with live weather + behavioral corroboration across `WEATHER`, `HEALTH`, `TRAFFIC`, and `ACCIDENT` (auto-approve `>= 80 && <= ₹1,500`, auto-reject `< 50`, human review queue otherwise and for all `ACCIDENT` claims).
- **Auth, OTP, JWT & Rate Limiting:** Added `express-rate-limit` for auth, OTP, and `/api`; switched OTP generation to `crypto.randomInt` with `timingSafeEqual`, 5-attempt lockout, and non-prod-only `123456` bypass (`DEMO_OTP_BYPASS`); enforced `>= 32`-char `JWT_SECRET` in production, pinned `HS256`, masked JWT errors, and added dummy `scryptSync` timing-leak protection on unknown email login.
- **Headers, Validation & Payload Limits:** Added `helmet` with production CSP, `100kb` JSON body limit, global JSON error handler, and Zod validation middleware (`server/middleware/validate.ts`) requiring 8+ character passwords with a letter and a number.
- **Metrics, Seeding & Policy State:** Restricted sample claim seeding to `seedUsers.ts` demo accounts; fixed `paidThisMonth` to sum current IST-month `PAID` claims separately from `paidTotal` and `coverageRemaining`; preserved `PAUSED` status during reassessment and marked prior `Active` premium history rows `Adjusted`.
- **Frontend Error Handling & Banner:** Added `sonner` toasts, visible error/retry states across every screen (including `Monitoring.tsx`), and status-colored Latest Claim banners.

### Added (Phases 1–5)
- **Live Weather Service (`server/services/weatherService.ts`):** Open-Meteo Forecast, Air Quality, and IN Geocoding integration with 20+ built-in Indian city coordinates (including Kurnool), 10-minute cache, 4.5s timeout, deterministic offline fallback, and admin event simulation.
- **Parametric Zero-Touch Engine (`server/services/parametricEngine.ts`):** Automated triggers (`HEAVY_RAIN`, `STORM`, `HEATWAVE`, `SEVERE_AQI`), `Monsoon Surge Cover` threshold/hours adjustment, tier & consent gates, IST daily idempotency (`triggerKey`), `Sanctuary Pro` UPI instant auto-payout, scheduled city sweeps, and `/api/weather/live`, `/api/weather/triggers`, `/api/claims/auto-check`.
- **Real-Time Notifications (`server/services/notificationService.ts`):** Persistent notifications across all 3 backends with 2-minute SSE-scoped tokens (`POST /api/auth/stream-token`), `GET /api/notifications/stream`, 25s heartbeats, header bell dropdown, and live toasts.
- **Admin Module (`server/routes/admin.ts`):** Mounted at `/api/admin` and `/api/auth/admin` with analytics (14-day payouts, status/category/risk distributions, loss ratio, zero-touch share), formula-escaped CSV export, weather event simulation, manual sweep, and persistent audit logs.
- **Profile & Policy Enhancements:** Validated & masked UPI IDs, weekly cover `pause`/`resume`, and idempotent Supabase migration `002_insparx_v2_features.sql` with graceful fallback detection and atomic JSON store writes (`INSPARX_DATA_DIR`).
- **Frontend & PWA Redesign:** `react-router-dom` URL routing, `ErrorBoundary`, Leaflet corridor map, Recharts analytics & premium trend charts, `jsPDF` A4 Policy Certificate, mobile-first dark mode, `en`/`hi`/`te` i18n, skeleton loaders, animated money counters, PWA manifest/Service Worker, and `React.lazy` code-splitting (`< 150 kB` gzip main chunk).
- **Automated Testing & CI:** Vitest + Supertest backend suite, React Testing Library frontend tests, Playwright E2E smoke test, and GitHub Actions CI (`.github/workflows/ci.yml`).

### Follow-Ups (Production Roadmap)
- Integrate a transactional SMS OTP provider (e.g., MSG91 / Twilio / Kaleyra) with DLT-registered templates.
- Connect a live UPI payout gateway (Razorpay X or Cashfree Payouts) with webhook reconciliation for `PAYOUT` settlement.
- Enable recurring weekly premium collection via UPI AutoPay mandates and webhook-driven policy renewal/suspension.
