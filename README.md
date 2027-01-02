# KamraLelo — Verified Rooms & Flats, On Demand

> **Scope (v1.1):** Private Rooms & Whole Flats (`1RK / 1BHK / 2BHK / 3BHK+`) only.  
> **Launch City:** **Indore, Madhya Pradesh** (clean zero-demo-data pilot).  
> **Live Pilot:** Web on Vercel (`kamralelo.vercel.app`) · API on Render Singapore (`roomlelo-api.onrender.com`) · Neon PostgreSQL (`ap-southeast-1`)  
> **Docs:** [Research Blueprint](./docs/roomrenter_research_blueprint.md) · [PostGIS Schema](./docs/schema_v1.sql) · [Technical Spec](./docs/tech_spec_v1.md)

## Monorepo Structure
- `apps/web` — Next.js **15.5.31** App Router (SSR SEO, Map Discovery with Google Maps + CARTO/OSM fallback, Landlord Portal, Captain App, Inbox, Vault, Admin, Tools, Legal)
- `apps/api` — NestJS **11** Modular Monolith (`auth`, `inventory`, `media`, `search`, `engagement`, `visits`, `comms`, `ledger`, `booking`, `trust`, `health`)
- `packages/contracts` — Shared Zod schemas & TypeScript types
- `packages/geo-utils` — Canonical `INDORE_LOCALITIES`, Uber H3 Res-8/9 indices, k-ring dispatch helpers, Haversine, INR/paise formatting
- `packages/ui` — Design tokens (`#085F55` Deep Teal, `#F59E0B` Amber) & shared React primitives
- `infra/` — `docker-compose.yml` (`PostGIS 16`, `Redis 7`, `Typesense 27`, `MinIO`) + DB migrations (`v1`–`v6`), `deploy_check.mjs`, & `migrate_uploads_to_r2.mjs`
- `tests/` — Automated unit tests (`node:test`, 25 passing) & Playwright E2E smoke tests (`tests/e2e/smoke.spec.mjs`)

## Live App Routes
| Route | Description |
| :--- | :--- |
| `/` | Homepage, search command box, live Indore locality stats & transparent fee disclosures |
| `/login` | Google Sign-In (one free account for Seeker & Landlord) + DPDP consent |
| `/account` | Role mode switcher, profile & DPDP consent preferences |
| `/landlord` & `/landlord/new` | Listings dashboard, *Still Available* / *Mark Available Again*, 5-step 60-sec wizard |
| `/explore` | Split-view H3 Cluster / Price-Pin map (Google Maps JS API or CARTO/OSM fallback) & smart filters |
| `/listings/[slug]` | Listing detail, true monthly cost (+ electricity), straight-line commute est., Visit/Chat CTAs |
| `/rooms-in/[locality]` | 11 canonical Indore locality hubs (`old-palasia`/`new-palasia` → `308` redirect to `/rooms-in/palasia`) |
| `/saved` | Saved shortlist & listing alerts |
| `/visits` & `/visits/[id]` | Live visit tracker (SSE + 100 m geofence + HMAC check-in OTP) |
| `/captain` | Visit Captain console (duty toggle, H3 dispatch, check-in) |
| `/inbox` | Masked SSE chat (blocks phone/Devanagari/Hinglish/email/UPI/social links) & masked call logs |
| `/vault` & `/vault/[id]` | Escrow booking vault & double-entry ledger (gated by `NEXT_PUBLIC_ESCROW_ENABLED`) |
| `/admin` | Moderation queue, reports, disputes, H3 heatmap, funnel & integration readiness |
| `/tools/hra-receipt` | Free HRA Rent Receipt Generator (**Income-tax Act, 2025 · Form 124**) |
| `/tools/rent-agreement` | Free 11-Month Rent Agreement Generator (Indore, MP) |
| `/tools/rent-estimator` | Indore Fair Rent Estimator (`min ₹3,000` for private rooms) |
| `/terms`, `/privacy`, `/sitemap`, `/status` | Landlord & Tenant Terms, DPDP Privacy Policy, HTML Site Map & System Status |

## Canonical Indore Localities (`packages/geo-utils`)
`Vijay Nagar`, `Palasia`, `Bhawarkua`, `Saket Nagar`, `Scheme 54`, `Scheme 78`, `Geeta Bhawan`, `Sudama Nagar`, `Rajendra Nagar`, `Super Corridor`, `Rau`

## Production Hardening Built In
- **Crash recovery & error tracking:** Branded `error.tsx`, `global-error.tsx`, `not-found.tsx`, NestJS `GlobalExceptionFilter` with `X-Request-Id` & Postgres error mapping, plus zero-dependency Sentry Envelope alerting (`SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN`).
- **Security:** Domain-separated `HMAC-SHA256` OTPs (`OTP_HMAC_SECRET`), DB-backed OTP attempt counters (`v6`), strict JWT header/claim validation, `SameSite=None; Secure` rotating refresh cookies, magic-byte + 26 MB upload caps, per-IP OTP & event rate limits, HSTS + `nosniff`.
- **Cloud Storage:** Ready for Cloudflare R2 (`S3_*` vars) with `npm run r2:migrate` (`--dry-run` supported).

## Phase 2 / Business-Gated Adapters (Safely Mocked Until Approved)
- **SMS OTP (`MSG91`):** Requires India DLT registration.
- **Online Escrow (`Razorpay Route`):** Requires business KYB (`NEXT_PUBLIC_ESCROW_ENABLED=false` until live).
- **e-Stamp & Aadhaar e-Sign (`Leegality`):** Requires business KYB & approved templates.
- **Masked Voice Calls (`Exotel`):** Requires virtual number & KYC.
- **Scale & Fraud v2:** Redis + Typesense (optional at pilot scale), perceptual image hashing (`pHash` — exact SHA-256 duplicate checks active today), legal review of `/terms` by an Indian advocate.

## Commands
```powershell
npm install          # Install monorepo deps
npm run build        # Build all packages & apps (or per-workspace: -w @roomrenter/api)
npm run typecheck    # Typecheck all 5 workspaces
npm test             # Run unit tests (ledger, PII redactor, JWT, H3, Sentry, adapters)
npm run test:e2e     # Run Playwright E2E smoke tests (also runs in GitHub Actions CI)
npm run db:migrate:all  # Apply schema migrations v1 -> v6
npm run r2:migrate   # Migrate verified local uploads/ photos to Cloudflare R2
npm run dev          # Start Web (:3000) & API (:4000/api/docs)
```
