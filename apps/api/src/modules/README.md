# RoomRenter Modular Monolith Boundaries

Add upcoming domain modules here (one folder per module, zero direct cross-module repository imports):

- `auth/` — Stage 1: Phone OTP, JWT + rotating refresh, RBAC, DPDP consents
- `kyc/` — Stage 7: DigiLocker/PAN, bank penny-drop, owner docs
- `inventory/` — Stage 2: Properties, Units, optional Rooms, Listings, H3 index
- `media/` — Stage 2: R2 presign, EXIF check, pHash duplicate radar, WebP/AVIF
- `search/` — Stage 3: Typesense sync, geo clusters, ranking formula
- `visits/` — Stage 5: Hybrid visits, 1-tap WA confirm, H3 Captain dispatch, OTP geofence
- `comms/` — Stage 6: Masked calls, Socket.IO chat, PII redaction
- `booking/` — Stage 7: Concurrency-safe reserve lock, Razorpay Route escrow, e-Sign
- `ledger/` — Stage 7: Immutable double-entry postings (`SUM(debit) == SUM(credit)`)
- `trust/` — Stage 8: Freshness decay cron, reports, moderation queue, audit logs
