# RoomLelo — Phase 4 Monetization, Compliance, Mumbai DB & Flutter Blueprint

> **Goal:** Move from zero-ad-spend Indore Beta into a regulated, revenue-generating marketplace with live escrow settlements, MP e-Stamp agreements, masked calling, Mumbai DB residency, and native Flutter apps.

---

## 1. Entity, Tax & Razorpay Route KYB Checklist
1. **Company Registration:** Incorporate **Pvt Ltd** or **LLP** (e.g., *RoomLelo Technologies Pvt Ltd*), obtain PAN, TAN, COI, and **business current account**.
2. **GST Registration:** Register in Madhya Pradesh (`23...` GSTIN). Service code already wired in invoices: **SAC `997222`** (real estate intermediary services, 9% CGST + 9% SGST).
3. **Razorpay Route / Cashfree Easy Split KYB:**
   - **NEVER** collect seeker token money into a standard founder current account.
   - Apply for **Razorpay Route** (or Cashfree Easy Split) so tokens split cleanly into landlord linked accounts + RoomLelo brokerage + GST.
   - Once approved, set these env vars on Render (`booking/razorpay.util.ts` auto-switches from mock → live!):
     - `RAZORPAY_KEY_ID`
     - `RAZORPAY_KEY_SECRET`
     - `RAZORPAY_WEBHOOK_SECRET`
   - Point Razorpay webhook to: `https://api.roomlelo.in/api/v1/webhooks/payments` (event: `payment.captured`).

---

## 2. Live Legal & Calling Adapters (Already Wired!)
Set these env vars on Render — every adapter auto-switches from mock to live with zero code changes:
| Integration | Env Vars Required | Backend File |
| :--- | :--- | :--- |
| **Cloudflare R2** | `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET`, `S3_PUBLIC_CDN_URL` | `apps/api/src/modules/media/r2-sigv4.util.ts` |
| **MSG91 SMS OTP** | `MSG91_AUTH_KEY`, `MSG91_OTP_TEMPLATE_ID` (+ `BETA_ALLOW_DEV_OTP=false`) | `apps/api/src/modules/auth/auth.service.ts` |
| **Razorpay Orders** | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | `apps/api/src/modules/booking/razorpay.util.ts` |
| **Leegality e-Sign** | `LEEGALITY_AUTH_TOKEN`, `LEEGALITY_TEMPLATE_ID` *(optional `LEEGALITY_API_URL`)* | `apps/api/src/modules/booking/leegality.util.ts` |
| **Exotel Masked Calls** | `EXOTEL_SID`, `EXOTEL_API_KEY`, `EXOTEL_API_TOKEN`, `EXOTEL_VIRTUAL_NUMBER` | `apps/api/src/modules/comms/exotel.util.ts` |
| **PostHog Analytics** | `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` *(on Vercel)* | `apps/web/src/lib/analytics.ts` |

Watch every integration flip green inside **`/admin` → Beta Funnel → Live Integrations Status** (boolean flags only, zero secrets exposed).

---

## 3. Moving Neon DB from Singapore (`ap-southeast-1`) → Mumbai (`ap-south-1`)
When you move from beta to higher Indore/India scale (lowers latency from ~65 ms → ~15 ms):
1. Create a new Neon project in **AWS Asia Pacific (Mumbai) `ap-south-1`** (or Supabase/RDS Mumbai).
2. Run schema migrations on the **new direct URL**:
   ```powershell
   $env:DATABASE_URL="postgresql://NEW_DIRECT_URL?sslmode=verify-full"
   npm run db:migrate:all
   ```
3. Copy live data safely:
   ```powershell
   pg_dump --data-only --no-owner --no-privileges "OLD_DIRECT_URL" -f roomlelo_data.sql
   psql "NEW_DIRECT_URL" -f roomlelo_data.sql
   ```
4. Update `DATABASE_URL` on Render to the **new Mumbai pooled URL** and verify:
   ```powershell
   npm run deploy:check -- https://api.roomlelo.in
   ```

---

## 4. Flutter Mobile Apps (Seeker + Visit Captain)
Your NestJS `/api/v1` API is **100% mobile-ready** — reuse the exact same OpenAPI spec!

### Step 1: Generate Typed Dart API Client
With the API running (locally or on Render):
```bash
# Export live OpenAPI spec
curl -o openapi.json https://api.roomlelo.in/api/docs-json

# Generate Dart Dio client using openapi-generator
npx @openapitools/openapi-generator-cli generate \
  -i openapi.json \
  -g dart-dio \
  -o mobile/packages/roomlelo_api
```

### Step 2: Two Focused Apps Sharing One Package
| App | Primary Screens | Key Native Plugins |
| :--- | :--- | :--- |
| **RoomLelo Seeker** | OTP Login → Map/Explore → Listing Detail → Live Visit Tracker (SSE) → Safe Chat → Escrow Vault | `flutter_map` / `ola_maps`, `http` SSE stream, `flutter_secure_storage` (refresh token), `url_launcher` (WhatsApp/dial) |
| **RoomLelo Captain** | High-contrast Duty Toggle → Dispatch Offer Modal (30s countdown) → Live Route → 100m Geofence OTP Check-In → Camera Walkthrough Capture | `geolocator`, `camera` (live capture only), `permission_handler`, `wakelock_plus` |

> **Auth note for Flutter:** Store `accessToken` + `refreshToken` in `flutter_secure_storage` and send `Authorization: Bearer <accessToken>`. The backend already accepts `refreshToken` in the JSON body of `/api/v1/auth/refresh` and `/api/v1/auth/logout`!
