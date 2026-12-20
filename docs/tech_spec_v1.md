# RoomRenter v1.1 — Phase 1 Technical & API Specification

> **Locked Scope:** Private Rooms & Whole Flats (`1RK / 1BHK / 2BHK / 3BHK+`) only.  
> **Reference Blueprint:** [roomrenter_research_blueprint.md](./roomrenter_research_blueprint.md)  
> **Reference Schema:** [schema_v1.sql](./schema_v1.sql)

*Default architecture choices below (Next.js Web/PWA + NestJS Modular Monolith + PostgreSQL/PostGIS + Redis + Typesense) optimize for solo/small-team launch velocity, SEO, and clean scalability. They can be swapped before Day 1 scaffolding if you prefer Go or Flutter-first.*

---

## 1. Monorepo Folder Layout (Turborepo + pnpm)

```text
roomrenter/
├── apps/
│   ├── web/                  # Next.js (App Router, TS) — SEO Discovery + Seeker PWA + Landlord + Admin
│   └── api/                  # NestJS Modular Monolith (REST + WebSockets + BullMQ workers)
│   # (Phase 2) mobile/       # Flutter monorepo apps (seeker, captain)
├── packages/
│   ├── ui/                   # Shared Tailwind + shadcn/ui design system tokens & components
│   ├── contracts/            # Zod schemas + OpenAPI 3.1 generated types (single source of truth!)
│   └── geo-utils/            # Shared H3 helpers, bounding-box math, INR/paise formatting
├── docs/
│   ├── roomrenter_research_blueprint.md
│   ├── schema_v1.sql
│   └── tech_spec_v1.md
└── infra/
    ├── docker-compose.yml    # Local Postgres+PostGIS, Redis, Typesense, MinIO (R2 emulator)
    └── migrations/           # Versioned SQL migrations (Drizzle or Prisma or node-pg-migrate)
```

---

## 2. Backend Module Boundaries (`apps/api/src/modules/`)

Strict rule: **No module imports another module's repository directly.** Cross-module interaction goes through exported service interfaces or internal domain events (`EventEmitter2` / BullMQ).

| Module | Owns Tables | Key Responsibilities |
| :--- | :--- | :--- |
| `auth` | `users`, `user_roles`, `consent_records` | Phone OTP, JWT + rotating refresh, RBAC guards, DPDP consent ledger |
| `kyc` | `user_kyc`, `payout_accounts` | DigiLocker/PAN/penny-drop, owner-doc verification, KMS envelope refs |
| `inventory` | `properties`, `units`, `rooms`, `listings` | CRUD, H3 index computation, state machine transitions, SEO slug gen |
| `media` | `media_assets` | R2 presigned URLs, async EXIF check, `pHash` dup radar, watermark, WebP/AVIF |
| `search` | *(Typesense sync + Redis)* | Faceted search, price-pin clustering, ranking formula, saved alert matcher |
| `visits` | `visit_requests`, `captains`, `dispatch_assignments` | Hybrid scheduling, 1-tap owner WhatsApp confirm, Uber-style H3 dispatch, geofence OTP check-in |
| `booking` | `offers`, `agreements`, `invoices` | Concurrency-safe reserve lock, PA checkout order, e-Sign/e-Stamp trigger, GST invoices |
| `ledger` | `ledger_entries` | Immutable double-entry postings, Razorpay Route / Cashfree split reconciliation |
| `comms` | `chat_threads`, `chat_messages`, `masked_call_logs` | Masked phone calls, chat PII redaction regex pre-booking, WA/SMS/Push dispatch |
| `trust` | `reviews`, `reports_flags`, `audit_logs` | Freshness decay cron, ghost-listing auto-pause, moderation queue, admin audit log |

---

## 3. Core API Contract (`/api/v1`)

### Standard Headers & Envelopes
- Auth: `Authorization: Bearer <access_jwt>` (15 min expiry)
- Idempotency: `Idempotency-Key: <uuid>` (required on `POST /visits`, `POST /offers`, `POST /offers/:id/pay-token`)
- Pagination: Cursor-based `?cursor=<opaque>&limit=20` → `{ items: [...], nextCursor: "..." | null }`
- Errors: `{ "code": "LISTING_RESERVED", "message": "...", "requestId": "..." }`

### Endpoint Inventory

#### A. Auth & Consent
- `POST /auth/otp/send` — `{ phoneE164 }` (rate-limited: 3/10m per phone, 10/h per IP)
- `POST /auth/otp/verify` — `{ phoneE164, otp, deviceInfo }` → `{ accessToken, refreshToken, user }`
- `POST /auth/refresh` — rotate refresh token (reuse invalidates token family!)
- `POST /consents` — `{ purpose, policyVersion, granted }`

#### B. Discovery & Geo Search (Public + Cached)
- `GET /search/listings` — Query: `lat, lng, radiusKm, bbox, bhk[], minRent, maxRent, furnishing[], tenantPref[], bathroom, kitchen, parking, verifiedOnly, instantVisit, sort, cursor`
- `GET /search/map-clusters` — Query: `bbox (swLng,swLat,neLng,neLat), zoom, ...filters` → returns price pins at `zoom >= 15` or H3 count clusters at `zoom < 15`
- `GET /listings/:slugOrId` — Full detail, true monthly cost object, appliances, rules, freshness timestamp, transit/commute estimates, owner SLA badge
- `GET /localities/:slug` — SEO landing metadata + aggregates (median 1BHK rent, active verified count)

#### C. Supply & Media (Landlord / Broker)
- `POST /properties` — Geocode pin → auto-compute `h3_res8` & `h3_res9`
- `POST /properties/:id/units` — Create flat unit (and optional `rooms`)
- `POST /listings` — Create draft listing (validates true monthly cost breakdown)
- `POST /media/presign` — Returns R2 PUT URL + required metadata headers
- `POST /media/:id/complete` — Enqueues async EXIF/pHash/watermark/WebP worker
- `POST /listings/:id/submit` — Moves `draft` → `pending_verification`
- `POST /listings/:id/confirm-availability` — Resets `freshness_score = 100` (also callable via signed WA webhook token `/webhooks/whatsapp/confirm`)

#### D. Visits & Hybrid Dispatch
- `POST /visits` — `{ listingId, mode: 'instant_captain' | 'scheduled_captain' | 'scheduled_owner', scheduledStart }`
- `POST /visits/:id/owner-confirm` — Landlord confirms slot (or suggests alternate / marks rented)
- `POST /captains/duty` — `{ isOnline: boolean, lat, lng }`
- `WS /ws/v1` — Streams `captain.location`, `visit.status`, `dispatch.offer`, `chat.message`
- `POST /dispatches/:id/respond` — `{ accept: boolean }` (atomic Redis lock so only 1 captain wins!)
- `POST /visits/:id/checkin` — `{ otp, lat, lng }` → server checks `ST_Distance <= 100m` + bcrypt OTP match
- `POST /visits/:id/complete` — `{ accuracyRating, notes, checkPhotoMediaId? }`

#### E. Offers, Escrow & Double-Entry Settlement
- `POST /offers` — Creates offer against a listing
- `POST /offers/:id/accept` — Landlord accepts terms
- `POST /offers/:id/pay-token` — Acquires Redis lock + `SELECT ... FOR UPDATE`, transitions listing to `reserved`, creates Razorpay/Cashfree split order
- `POST /webhooks/payments` — HMAC-verified idempotent webhook: captures token into regulated escrow, writes balanced `ledger_entries` (`debit pg_clearing`, `credit escrow:offer:<id>`)
- `POST /offers/:id/agreement/init` — Triggers Leegality/Digio e-Stamp + Aadhaar e-Sign
- `POST /offers/:id/move-in-confirm` — Seeker enters handover OTP → releases escrow split to landlord, platform fee (+ 18% GST), and closing captain bonus via immutable ledger entries!
- `POST /offers/:id/dispute` — Freezes escrow payout pending T&S review

#### F. Comms & Trust
- `POST /calls/masked-bridge` — Initiates Exotel virtual-number bridge call between seeker and landlord/captain
- `GET /chats` & `POST /chats/:threadId/messages` — Auto-redacts phone numbers/UPI/emails while `offer.status < 'token_paid_escrow'`
- `POST /reports` — Flags fake/stale/scam listing or user
- `GET /admin/moderation-queue`, `POST /admin/listings/:id/verify`, `GET /admin/geo-heatmap`, `POST /admin/disputes/:id/resolve`

---

## 4. Key Algorithms & Background Jobs (BullMQ)

### A. Freshness Decay & Ghost-Listing Killer (Hourly Cron)
1. Compute age since `last_confirmed_at`:
   - `0–3 days`: `100` | `4–7 days`: decays smoothly `95 → 60`
   - Day `7` (`active_verified`): Send **1-tap WhatsApp ping** (*"Is Flat 302 still available? [Yes] [Rented]"*), transition to `stale_warning`.
   - Day `9` (no reply after 48h): Transition to `auto_paused`, remove from Typesense index immediately!
2. Recalculate `owner_sla_pct` over trailing 20 visit pings (`answered < 15 min`).

### B. Uber-Style Captain Dispatch Algorithm
1. Triggered when `visit.status == 'owner_confirmed'` and `mode IN ('instant_captain', 'scheduled_captain')`.
2. Convert property `(lat, lng)` → `h3_res9`.
3. Fetch online, background-verified captains in `kRing(cell, k)` expanding `k = 0..5` (~1 km to ~2.5 km) using Redis `GEOSEARCH` / H3 sets.
4. Score candidates: `0.50 * (1 / etaMin) + 0.25 * ratingNorm + 0.15 * acceptanceRate + 0.10 * idleTimeNorm`.
5. Offer sequentially to top 1 captain with **30-second expiry** (delayed BullMQ job); on reject/expire, cascade to next candidate up to 5 tries, then escalate to City Ops WhatsApp alert.

### C. Pre-Booking Chat PII Redaction (Anti-Leakage)
Regex/heuristic filter runs before persisting any `chat_messages` row if deal isn't in `token_paid_escrow`+:
- Masks 10-digit Indian phone numbers (`[6-9]\d{9}` including spaced/worded variants like `"nine eight seven..."`), emails, WhatsApp links, and `@upi` handles → replaces with `[Contact hidden until visit/booking]` and sets `was_redacted = true`.

### D. Token Reservation Concurrency Flow (Zero Double-Booking)
```text
1. SET lock:listing:{id} <reqId> NX PX 5000
2. BEGIN;
3. SELECT status FROM listings WHERE id = $1 FOR UPDATE;
4. Assert status IN ('active_verified', 'stale_warning')
5. UPDATE listings SET status='reserved', reserved_until = NOW() + interval '15 minutes' WHERE id = $1;
6. INSERT INTO offers (...) VALUES (..., 'accepted_awaiting_token', ...);
7. COMMIT;
8. Call Payment Gateway Orders API with idempotency_key
9. Enqueue delayed BullMQ job (16 min): if still unpaid -> release lock & restore 'active_verified'
10. DEL lock:listing:{id}
```

---

## 5. Required Environment Variables (`.env.example` Blueprint)

```bash
# Core
NODE_ENV=development
PORT=4000
APP_BASE_URL=http://localhost:3000
API_BASE_URL=http://localhost:4000

# Data & Search
DATABASE_URL=postgresql://roomrenter:dev@localhost:5432/roomrenter
REDIS_URL=redis://localhost:6379
TYPESENSE_HOST=localhost
TYPESENSE_PORT=8108
TYPESENSE_API_KEY=dev_typesense_key

# Auth & Crypto
JWT_ACCESS_SECRET=change_me_min_32_chars
JWT_REFRESH_SECRET=change_me_min_32_chars
KMS_KEY_ARN=alias/roomrenter-kyc-dev

# Cloudflare R2 (Media)
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET=roomrenter-media-dev
R2_PUBLIC_CDN_URL=

# India External Integrations (Phase 1+)
OLA_MAPS_API_KEY=
MSG91_AUTH_KEY=
MSG91_OTP_TEMPLATE_ID=
WHATSAPP_BSP_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
EXOTEL_SID=
EXOTEL_API_KEY=
EXOTEL_VIRTUAL_NUMBER=
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
LEEGALITY_AUTH_TOKEN=
```

---

## 6. Local Dev Readiness Checklist (When You Say "Build")

1. Spin up local infra via `docker-compose.yml` (`postgis/postgis:16-3.4`, `redis:7-alpine`, `typesense/typesense:27.1`, `minio/minio`).
2. Run `docs/schema_v1.sql` migration + seed script (20 realistic mock rooms & flats across 1 demo city).
3. Scaffold Turborepo with `apps/api` (NestJS) and `apps/web` (Next.js App Router + Tailwind + design tokens).
4. Build vertical slice #1 end-to-end: **Map + Filter Search → Listing Detail (True Cost Card) → Request Visit → Landlord Confirm**.
5. Verify with unit/integration tests + live browser preview before moving to vertical slice #2 (Media live-capture, Escrow, Auth/KYC).
