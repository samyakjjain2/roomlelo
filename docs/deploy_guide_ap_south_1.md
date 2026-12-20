# RoomRenter Production Deployment Guide (Mumbai `ap-south-1`)

> **Before Flipping `NODE_ENV=production`:** Complete every compliance & persistence check below.

## 1. Recommended Cloud Topology (Low-Latency India Region)
| Service | Provider (`ap-south-1` / India) | Notes |
| :--- | :--- | :--- |
| **Web (`apps/web`)** | Vercel (Mumbai `bom1`) or Cloudflare | Edge-cached SSR locality pages (`/rooms-in/[locality]`) |
| **API (`apps/api`)** | Railway / Fly.io (`bom`) / AWS ECS (`ap-south-1`) | Deploy via `Dockerfile.api`; `>= 512 MB` RAM |
| **PostgreSQL + PostGIS** | Supabase / Neon / AWS RDS (`ap-south-1`) | Run `npm run db:migrate` (`docs/schema_v1.sql`) |
| **Redis** | Upstash Redis / AWS ElastiCache | Refresh token families, locks, dispatch `k-ring` cache |
| **Search** | Typesense Cloud (`ap-south-1`) | Sync `active_verified` listings on every state change |
| **Media Storage** | Cloudflare R2 + CDN | Zero egress fees for photo/video walkthroughs |

## 2. Mandatory India Compliance & Third-Party Keys
- [ ] **MSG91 / DLT Registration:** Register entity, header & OTP SMS template (takes 1–2 weeks).
- [ ] **Razorpay Route / Cashfree Easy Split:** Complete business KYB — **NEVER** pool rent/tokens in a standard startup current account.
- [ ] **HMAC Webhook Secret:** Set `RAZORPAY_WEBHOOK_SECRET` and point Razorpay webhook to `https://api.roomrenter.in/api/v1/webhooks/payments`.
- [ ] **Leegality / Digio:** Connect state-wise e-Stamp + Aadhaar e-Sign API credentials.
- [ ] **Exotel:** Provision virtual number (`EXOTEL_VIRTUAL_NUMBER`) for masked calls.
- [ ] **Ola Maps / Mappls:** Add `OLA_MAPS_API_KEY` inside `interactive-map.tsx` base layer.
- [ ] **DPDP Act 2023 Readiness:** Publish Grievance Officer contact, enable KMS encryption for `user_kyc`, enforce retention TTLs, move refresh token to `HttpOnly; Secure; SameSite=Lax` cookie.
- [ ] **Replace Dev Fallbacks:** Verify `NODE_ENV=production` refuses boot when `DATABASE_URL` is missing, disables `/simulate-step`, `/simulate-payment`, and dev OTP `123456`.

## 3. Observability & Alerts
- Uptime probe: `GET /api/v1/health` (alert if `status !== "ok"` for 2 consecutive checks)
- Runtime metrics: `GET /api/v1/health/metrics` (track RSS/heap & uptime)
- Add **Sentry** (errors) and **PostHog** (funnel analytics: Map → View → Visit → Escrow Token → Move-In)

## 4. Phase 2 Flutter Mobile App Readiness Checklist
Your NestJS `/api/v1` API is already **100% mobile-ready** — reuse the exact same contracts!
- Generate Dart models from Swagger OpenAPI (`http://localhost:4000/api/docs-json`).
- **Seeker App:** Phone OTP → Map/Search → Detail → Live Visit Tracker (SSE/WebSocket) → Safe Chat → Escrow Vault.
- **Visit Captain App:** High-contrast dark theme, `geolocator` foreground location stream, camera live-capture, 100m geofence OTP check-in.
