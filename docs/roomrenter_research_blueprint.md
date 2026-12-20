# RoomRenter — Founder & Principal Architect Research Blueprint

> **Status:** Pre-Code Research & Strategy Blueprint (**v1.1 — Locked Wedge: Rooms & Flats Only**)  
> **Scope Decision:** Start with **Private Rooms & Whole Flats (1RK / 1BHK / 2BHK / 3BHK+)** only. Defer **PG/Hostels (bed-level inventory)** and **Roommate Matching** to Phase 2+.  
> **Mandate:** Zero app code written yet. Complete product, business, legal, UI/UX, and systems-architecture blueprint aligned before building.

---

## 1. Executive Thesis: What "Swiggy / Uber for Rentals" Really Means

Most founders copy the **wrong** part of Uber/Swiggy into real estate. Housing is **low-frequency, high-ticket, high-trust** — you do not book a 12-month apartment like a ₹200 biryani. Trying to automate away trust creates fraud; taking fixed leases creates bankruptcy (as seen in managed operators).

The **right** Uber/Swiggy analogy maps to the **discovery, verification, and visit-dispatch layer**:

| Uber / Swiggy Primitive | RoomRenter Equivalent | Why It Wins |
| :--- | :--- | :--- |
| Live nearby drivers/restaurants on map | **Live verified beds, rooms & flats** on map with freshness timers | Eliminates 80% dead/fake listings |
| Real-time ETA & driver tracking | **Instant Visit Dispatch ("Visit Captain")** or confirmed landlord slot with live ETA | Turns 3 days of broker phone-tag into a 30-min guided visit |
| Standardized menu & upfront pricing | **True Monthly Cost Card** (rent + maintenance + electricity basis + deposit + brokerage) | Kills hidden fees & bait-and-switch |
| Escrow/in-app payment & rating | **Token Escrow Hold + Two-way Trust Score** (owner, property, tenant, captain) | Kills deposit/token scams & builds defensible reputation |
| Delivery partner fleet | **Flexible local "Visit Captains" / micro-broker partners** paid per verified visit + close | Lets you scale **asset-light** without fixed-rent master leases |

### Competitive Landscape & Structural Failure Modes

| Competitor Archetype | Examples | Model | Core Pain Point / Failure Mode | How RoomRenter Exploits It |
| :--- | :--- | :--- | :--- | :--- |
| **Classifieds & Lead Aggregators** | 99acres, MagicBricks, Housing.com | Ads, featured listings, lead packs | Flooded with duplicate/stale broker listings; spam calls to seekers | Live-capture media, auto-expiry availability pings, masked calls only |
| **Zero-Brokerage Subscriptions** | NoBroker | Freemium contact unlock packs | High offline **leakage**; owners stop responding; zero ground accountability | Keep value *inside* the platform (visit dispatch + escrow + e-lease + deposit shield) |
| **Managed Co-living Operators** | Stanza Living, Zolo | Master Lease Agreements (MLAs) + CapEx furnishing | Fixed rent obligations kill cash flow if occupancy drops <80–85%; deposit refund backlash; heavy ground ops | **Zero master leases.** Pure software + flexible gig captains + PG SaaS |
| **Managed Flats** | Nestaway (acquired) | Full-stack flat leasing + maintenance | Maintenance complaints, asset damage, low margins at scale | Standardize the *transaction & verification*, optionally partner with local facility vendors |
| **Informal Social** | Flat & Flatmates, FB/Telegram/WhatsApp groups | Unstructured posts | Unsearchable, scam-prone, no price/map filters, wasted DMs | Dedicated Roommate / Shared-Flat mode with verified employer/college badges |
| **Traditional Local Brokers** | Neighborhood shops | 0.5–1 month rent cash commission | Opaque, zero digital record, hard to trust across cities | **Don't fight them — onboard the best ones** as verified "Visit Captains" on SLA & transparent split |

### The Unfair Positioning
> **"Asset-light, Broker-as-a-Platform: Every listing verified fresh, every visit dispatched on-demand, every token protected in regulated escrow."**

---

## 2. Business Model, Monetization & Unit Economics

### Strategic Choice: Don't Charge Before Delivering Value
Charging seekers just to *see a phone number* creates instant resentment and leakage. Charge when **verified value is delivered** (guaranteed visit, closed deal, or ongoing operational software).

### Recommended Revenue Stack

| Revenue Stream | Payer | Typical Pricing (India Benchmark) | Margin Profile | Phase Introduced |
| :--- | :--- | :--- | :--- | :--- |
| **1. Closing Brokerage / Success Fee** | Split or Single-side (e.g., 25–50% of 1 month rent for flats; ₹1,000–₹2,500 flat for PG bed) | Much cheaper than offline 1-month rent (50–70% discount!) | High (~65–75% after captain split) | Phase 1 (Core) |
| **2. "Express Visit Pass" (Refundable/Adjustable)** | Seeker | ₹199–₹499 for up to 5 guided captain visits (adjusted into final booking fee) | Filters out time-wasters; boosts visit show-up rate >75% | Phase 1 |
| **3. PG/Hostel Operator SaaS (Rent & Bed OS)** | Landlord / PG Owner | ₹29–₹49 per bed/month (or free basic + paid auto-collections) | Very high (~85% SaaS margin); **locks in live availability data!** | Phase 2 |
| **4. Move-in Value-Added Services (VAS)** | Seeker (commission from partners) | Packers & movers, rental furniture, Wi-Fi, e-Stamp/e-Agreement (₹299–₹599), police verification filing | Pure referral margin (15–30%) | Phase 2 |
| **5. Rent-Pay & Credit / Deposit Financing** | Seeker / NBFC partner | Small convenience fee or NBFC referral cut for zero/low-deposit insurance | High repeat touchpoint (monthly!) | Phase 3 |
| **6. Trust-Gated Boosted Listings** | PG / Multi-unit Landlords | CPC/weekly boost *only* eligible if verification score ≥ 90% | High margin; preserves seeker trust | Phase 2 |

### Anti-Leakage Playbook (Solving the #1 Killer of Rental Marketplaces)
Why would a landlord and tenant *not* swap phone numbers during the visit and cut you out?
1. **Economic sweet spot:** If offline brokerage is ₹20,000 and your platform fee is ₹6,000–₹8,000 *bundled with free e-Agreement + ₹50,000 deposit protection guarantee*, cutting you out isn't worth the risk.
2. **Masked communication pre-booking:** All calls and chat go through in-app VoIP/Exotel virtual numbers; raw phone numbers unlock only after booking/visit check-in rules trigger.
3. **Captain incentive alignment:** Pay Visit Captains **base fee per verified check-in (e.g., ₹100–₹150) + big closing bonus (e.g., 50–60% of platform fee)**. They lose the bonus + account eligibility if they take deals offline.
4. **Property-level audit & mystery checks:** Automated anomaly detection flags properties with high visits (`≥ 5`) that mysteriously switch to "Rented Outside" repeatedly — triggering temporary ranking penalties or listing fees.
5. **Post-move-in lock-in benefits:** Deposit Shield, digital rent receipts (for HRA tax exemption), and maintenance ticket log are only valid if closed on-platform.

### Phase 1 Unit Economics (Locked Scope: Private Rooms & Whole Flats)

| Metric | Private Room (1 Room / 1RK) | Whole Flat (1BHK / 2BHK / 3BHK) |
| :--- | :--- | :--- |
| Avg Monthly Rent | ₹8,000 – ₹14,000 (mid: ₹11,000) | ₹18,000 – ₹35,000 (mid: ₹24,000) |
| Platform Gross Fee (Close) | ₹3,000 – ₹4,500 (~35% of 1 mo) | ₹12,000 (50% of 1 mo, split/single) |
| Less: Visit Captain Payout (avg 2.5 visits + close) | ₹1,100 | ₹4,500 |
| Less: Payment Gateway + KYC + e-Sign + Comms | ₹300 | ₹600 |
| **Gross Contribution per Deal** | **₹2,100 – ₹3,100 (~58%)** | **₹6,900 (~57.5%)** |
| Target Blended Paid + Organic CAC (per closed tenant) | ₹700 – ₹1,000 | ₹1,800 – ₹2,500 |
| **Day-1 Net Contribution Margin** | **+₹1,100 to +₹2,400** | **+₹4,400 to +₹5,100** |
| Add: VAS / e-Lease / Move-in uplift | +₹500 – ₹1,000 | +₹1,200 – ₹2,500 |

> [!TIP]
> **Why starting with ONLY Rooms & Flats is a huge founder win:** Dropping PG/Hostels on Day 1 removes low-margin bed churn, mess/food disputes, curfew edge cases, and complex bed-matrix ops SaaS — while keeping **2x–7x higher contribution margin per close**. Every deal funds your growth faster.

---

## 3. Supply Taxonomy & User Personas

### Hierarchical Inventory Model (Simplified for Phase 1, Future-Proof for Phase 2)
**Phase 1 Active Hierarchy (Rooms & Flats Only):**
```text
Property (Building / Society / Independent House)
 └── Unit (Whole Flat: 1RK / 1BHK / 2BHK / 3BHK+, OR Independent Floor)
      └── Room (Optional — only when renting a single private room inside a house/flat)
```
**Phase 2 Extension (No Breaking Migration):** Simply add a `beds` child table under `rooms` when expanding into PGs & Hostels later.

A **Listing** in Phase 1 is a marketable offer attached to either a `Unit` (whole flat) or a `Room` (private room).

**Room & Flat-Specific Filter Attributes (Phase 1 Core):**
- **Type:** Private Room, 1RK / Studio, 1BHK, 2BHK, 3BHK+
- **Furnishing:** Unfurnished, Semi-Furnished, Fully Furnished (with appliance checklist: AC, fridge, washing machine, geyser, RO, bed/wardrobe)
- **Bathroom & Kitchen (critical for Rooms!):** Attached vs. Common bath, Independent kitchen vs. Shared kitchen vs. No kitchen
- **Tenant Eligibility:** Family, Bachelors (Male/Female), Couple-friendly, Working Professionals, Students, Any
- **Building Details:** Floor number / Total floors, Lift, Power Backup, 2W/4W Parking, Gated Society, Pet-friendly, Carpet area (sq. ft.), Facing

### Four Core Personas
1. **Seeker (Demand):**
   - *Solo Working Pro / Student:* Wants an affordable private room or 1RK/1BHK close to office/college/metro, zero hidden charges.
   - *Family / Couple:* School/hospital/office proximity, gated security, parking, long-term transparent lease.
   - *Group of Friends (Flat-share):* 2–3 friends searching together for a 2BHK/3BHK whole flat.
2. **Landlord / Owner (Supply):**
   - *Independent House Owner:* Renting spare floor or 1–2 private rooms directly to verified tenants.
   - *Apartment Owner:* Renting 1BHK–3BHK flats (often NRI or living in another part of city — *loves* verified Visit Captains handling keys!).
   - *Local Partner Broker (optional supply feeder):* Brings exclusive flats in exchange for platform leads & transparent split.
3. **Visit Captain (Ground Fleet — Uber Driver Equivalent):**
   - Part-time gig workers, students, or vetted local brokers with two-wheelers.
   - Handles: (a) On-site verification photos/video, (b) Live guided room/flat visits, (c) Key handover & move-in inspection checklist.
4. **Ops / Trust & Safety Admin:**
   - City operations managers monitoring supply-demand gaps (H3 hex heatmaps), SLA breaches, fraud flags, KYC approvals, and escrow disputes.

---

## 4. Legal, Regulatory & Compliance Checklist (India-First)

| Domain | Requirement | Architectural / Product Impact |
| :--- | :--- | :--- |
| **DPDP Act 2023 & DPDP Rules** | Act as a **Data Fiduciary**. Explicit notice & granular consent (separate core service from marketing). Data minimization & right to erasure (except statutory retention). Data Processing Agreements (DPAs) with all KYC/cloud/SMS vendors. Designated Grievance Officer. | Build a dedicated `consent_records` table (version, timestamp, purpose, IP). Encrypt KYC docs at rest (KMS), auto-purge unclosed enquiry PII after retention TTL, separate marketing logs from statutory tax/lease records. |
| **RBI Payment Aggregator (PA) Rules** | **NEVER** collect rent/tokens into a standard startup current account and manually transfer later ("unlicensed pooling"). | Use RBI-regulated split-payment APIs (**Razorpay Route** or **Cashfree Easy Split**). Complete landlord KYB (PAN + penny-drop bank verification) before enabling payouts. |
| **GST & Tax** | **18% GST** on platform brokerage, visit pass, convenience fee, and SaaS. Residential rent for personal use is generally GST-exempt (commercial/corporate leasing can trigger GST/RCM). Watch **TDS u/s 194-I** (high-value rent) and **194-O** (e-commerce participant TDS where applicable). | Checkout engine separates `rent_amount` / `deposit_amount` vs `platform_fee` + `gst_18pct` line items; auto-generate compliant PDF tax invoices with HSN/SAC codes. |
| **RERA (Real Estate Regulation Act)** | Depending on state rules & brokerage scope, platforms acting as real estate agents may require RERA agent registration (especially for long-term/commercial/sale verticals). Consult a local real-estate counsel before launching in each state. | Store state-level compliance flags & optional RERA ID per entity/broker partner. |
| **Digital Rent Agreement** | Leave & License (Maharashtra) or Rental Agreement (11-month standard across most states) requires proper **e-Stamp** value + enforceable signatures. | Integrate **Leegality / Digio / NeSL** for state-wise e-Stamping + Aadhaar e-Sign OTP. Store immutable signed PDF hash + audit trail. |
| **Tenant Police Verification** | Mandated by most Indian state police departments post-move-in. | Guided in-app checklist capturing employer/college ID, permanent address, emergency contact, masked Aadhaar XML/DigiLocker token — generates state-formatted submission packet + tracks verification receipt. |
| **Telecom / TRAI DLT** | Mandatory DLT template registration for OTP/transactional SMS in India. | Register entity + headers + templates early (takes 1–2 weeks!). Use WhatsApp Business API (official template approval) as primary rich channel. |

> [!CAUTION]
> **Critical Compliance Rule:** Never store raw full Aadhaar images unencrypted or expose them to landlords before consent/booking. Prefer **DigiLocker / Offline Aadhaar XML / Masked Aadhaar** (last 4 digits only), and auto-expire access links with presigned short-TTL URLs (`≤ 5 min`).

---

## 5. Core Product Mechanics & State Machines

### Instant Visit Dispatch Flow ("Uber for House Hunting")

```mermaid
sequenceDiagram
    actor S as Seeker
    participant App as RoomRenter API
    participant Geo as Dispatch Engine (H3 + Redis)
    actor C as Visit Captain
    actor L as Landlord / Caretaker

    S->>App: Tap "Visit Now" or pick slot
    App->>L: Instant 1-tap availability ping (WhatsApp/Push, 90s SLA)
    alt Landlord confirms available (or auto-approved for managed PG)
        L-->>App: Confirmed + Entry instructions/Key PIN
        App->>Geo: Query online Captains in k-ring H3 cells (ETA < 20 min)
        Geo-->>C: Push dispatch offer (Trip fee + Close bonus + Distance)
        C->>App: Accept dispatch within 30s
        App-->>S: Assigned Captain card + Live ETA stream (WebSocket)
        C->>App: Arrive & Check-in (GPS geofence <= 100m + Seeker 4-digit OTP)
        App-->>L: Visit started notification
        C->>App: Complete checklist (3 live photos if changed + Seeker feedback)
        App-->>S: Post-visit prompt: "Reserve with Escrow Token" / "Shortlist" / "Report issue"
    else Unresponsive or Occupied
        App->>App: Mark listing "Unverified-Stale" & hide from top rank
        App-->>S: Auto-suggest 3 verified alternatives within 1 km
    end
```

### Listing Availability State Machine (The Ghost-Listing Killer)

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> PendingVerification: Submit with live-capture media
    PendingVerification --> ActiveVerified: Auto-checks + Captain/Admin approval
    PendingVerification --> Rejected: Duplicate/Fake/Poor quality
    ActiveVerified --> StaleWarning: No owner confirm for 7 days (Flat) / 3 days (PG)
    StaleWarning --> ActiveVerified: 1-tap "Still Available" ping
    StaleWarning --> AutoPaused: 48h no response
    AutoPaused --> ActiveVerified: Fresh availability confirm + photo
    ActiveVerified --> Reserved: Token paid in Escrow (24-72h hold)
    Reserved --> ActiveVerified: Hold expired / cancelled
    Reserved --> Occupied: Move-in OTP + Lease signed
    Occupied --> ActiveVerified: Notice period ended / bed vacated
    ActiveVerified --> Delisted: Owner permanently removed
```

### Visit & Booking Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> Requested
    Requested --> OwnerConfirmed: Landlord/PG confirms slot
    Requested --> Cancelled: Timeout / Unavailable
    OwnerConfirmed --> CaptainDispatched: Auto-match near slot time
    CaptainDispatched --> EnRoute: Captain taps Start
    EnRoute --> CheckedIn: GPS <= 100m + 4-digit OTP match
    CheckedIn --> Completed: Exit survey + checklist submitted
    Completed --> TokenOffered: Seeker submits offer / Reserve click
    TokenOffered --> TokenPaidEscrow: Payment captured via PA Split Escrow
    TokenPaidEscrow --> KYCeSign: Docs uploaded + e-Sign sent
    KYCeSign --> MoveInVerified: Move-in inspection + handover OTP
    MoveInVerified --> Settled: Escrow released to Landlord + Fee split
    TokenPaidEscrow --> Refunded: Owner backed out / misrepresented property
```

### The 6-Layer Trust & Anti-Fraud Engine
1. **Live-Camera Capture Only (Supply):** Disallow raw gallery uploads for primary verification photos — force in-app camera capturing GPS coordinates, timestamp, and device gyro orientation.
2. **Perceptual Hash (`pHash` / CLIP embedding) Deduplication:** Every uploaded photo is hashed and compared against existing images across the city so brokers cannot repost stolen MagicBricks/Google images or duplicate the same flat 10 times.
3. **Freshness Decay Engine:** Every listing gets a live **Freshness Score (0–100)**. Flat listings require a 1-tap WhatsApp confirmation every 7 days; PG bed counts sync every 72 hours (or live if using the PG SaaS!).
4. **Watermarking & Owner-Doc Check:** Server-side diagonal faint watermark (`RoomRenter Verified • ID`); cross-match utility bill / property tax receipt / rental NOC name against landlord KYC PAN.
5. **Two-Way Verification & Call Masking:** All pre-move-in calls routed via virtual numbers (`Exotel`/`Knowlarity`). Records call duration/missed-call rate (auto-penalizes owners who never pick up!).
6. **Escrow Token Shield:** If a seeker pays a ₹2,000–₹5,000 token and discovers during move-in that the listing was materially fake (no AC, wrong room, owner refuses terms), the token is **100% auto-refunded from PA escrow** within 24–48 hrs.

---

## 6. System Architecture Blueprint

### Architectural Philosophy: Modular Monolith First, Microservices When Earned
> **Do NOT start with 12 Kubernetes microservices.** A 2–4 engineer team will drown in distributed tracing, networking bugs, and deployment overhead. Build a **strictly modular monolith** (clean domain folders with explicit interfaces + event bus) plus **one tiny stateless WebSocket/Telemetry worker** when real-time captain tracking goes live. Split services out *only* when a specific module hits CPU/memory/team bottlenecks (usually Geo/Search or Media at >100k MAU).

```mermaid
flowchart TB
    subgraph Clients["Client Layer"]
        SApp["Seeker App (Flutter)"]
        SWeb["Seeker Web / SEO (Next.js)"]
        LApp["Landlord / PG Portal (Next.js + Flutter)"]
        CApp["Visit Captain App (Flutter)"]
        Admin["Admin / T&S Console (Next.js)"]
    end

    subgraph Edge["Edge & Security"]
        CF["Cloudflare CDN / WAF / DDoS"]
        GW["API Gateway / Reverse Proxy (Traefik / Kong)"]
    end

    subgraph Core["Backend Core (Modular Monolith + Async Workers)"]
        API["Core API (Go or NestJS TS)"]
        RT["Real-Time Gateway (WebSockets / SSE)"]
        Worker["Background Workers (BullMQ / Asynq / Temporal)"]
    end

    subgraph Data["Data & Search Tier"]
        PG[("PostgreSQL + PostGIS (Primary ACID DB)")]
        Redis[("Redis (Cache + Geo/H3 + Pub/Sub + Locks)")]
        Search[("Typesense / Meilisearch (OpenSearch at scale)")]
        S3[("Object Storage (Cloudflare R2 / AWS S3)")]
    end

    subgraph External["External Managed Services (India-Ready)"]
        Maps["Ola Maps / Mappls (Google fallback)"]
        Pay["Razorpay Route / Cashfree Easy Split"]
        KYC["DigiLocker / Setu / HyperVerge"]
        ESign["Leegality / Digio (e-Stamp + e-Sign)"]
        Comms["WhatsApp BSP + Exotel + FCM + MSG91"]
    end

    Clients --> CF
    CF --> GW
    GW --> API
    GW --> RT
    API --> PG
    API --> Redis
    API --> Search
    API --> S3
    API --> Worker
    RT --> Redis
    Worker --> PG
    Worker --> S3
    Worker --> External
    API --> External
```

### Geospatial Search & Dispatch Architecture (PostGIS + Uber H3)
Why combine **PostGIS** and **Uber H3**?
- **Uber H3 (Hexagonal Grid):**
  - *Resolution 9* (~0.1 km² edge ~174m) for live Visit Captain clustering & supply-demand heatmaps.
  - *Resolution 8* (~0.74 km² edge ~461m) for neighborhood cache keys & surge/incentive zones.
  - Converts radius search into **O(1) k-ring integer lookups** instead of expensive spherical distance scans on every ping.
- **PostgreSQL + PostGIS:**
  - Source of truth for exact property coordinates (`geography(Point, 4326)` with `GiST` index).
  - Exact radius (`ST_DWithin`), polygon "draw on map" search (`ST_Contains`), and geofence check-in verification (`ST_Distance <= 100m`).
- **Commute-Time Filtering (Killer UX Feature!):**
  - Instead of *"within 3 km"*, seekers think *"within 20 mins of Manyata Tech Park / IIT coaching"*.
  - Pre-compute travel-time buckets from major hubs (IT parks, metros, universities) to H3 Res-8 cell centroids nightly using routing APIs/OSRM (open-source self-hosted with India OSM extract!). That makes commute filtering **essentially free** at query time!

### Ranking Formula (Search & Discovery)
Score every matching listing `L` for query `Q`:

```text
RankScore(L, Q) =
    0.25 * CommuteOrDistanceScore     (decays smoothly with travel time)
  + 0.20 * PriceFitScore              (peaks inside user budget band)
  + 0.18 * VerificationTrustScore     (live captain verified > owner doc > unverified)
  + 0.15 * FreshnessScore             (exponential decay since last confirm!)
  + 0.12 * OwnerResponseSLAScore      (% of visit pings answered < 5 min)
  + 0.10 * ContentQualityScore        (photo count, video walkthrough, floorplan)
  - FraudOrSpamPenalty                (unanswered pings, user reports, high bounce)
```

### Media Processing Pipeline
1. Client requests signed upload URL (`POST /media/presign`) → uploads directly to **R2/S3** (never streams heavy bytes through your API server!).
2. S3 event triggers async Worker:
   - Malware scan + EXIF extraction (verify capture timestamp + GPS matches listing address within tolerance).
   - **Perceptual Hash (`pHash`)** duplicate detection against existing DB hashes.
   - Apply subtle corner/diagonal trust watermark.
   - Generate responsive `AVIF`/`WebP` variants (`thumb_320`, `card_720`, `full_1440`) + `BlurHash` placeholder string (instant smooth loading on 3G/4G!).
   - For walkthrough videos: transcode to adaptive HLS (`480p`/`720p`) via FFmpeg / Cloudflare Stream / Mux (strictly cap walkthroughs at 60–90 seconds).

---

## 7. Complete Tech Stack Blueprint (MVP vs. Scale)

| Layer | Recommended Choice (MVP) | Why This Choice | Scale Upgrade (>100k–1M MAU) |
| :--- | :--- | :--- | :--- |
| **Mobile Apps (Seeker + Captain + Landlord Light)** | **Flutter (Dart)** | Single codebase for iOS & Android, silky 60/120fps map gestures, strong background location isolate support, great in low-end Android phones (crucial in India). *Use flavors/monorepo with shared design system package.* | Keep Flutter; extract dedicated native Android foreground location service if needed for Captains. |
| **Web App (SEO Discovery + Landlord/Admin Portals)** | **Next.js (App Router, TypeScript)** + Tailwind CSS + shadcn/ui | SSR/ISR is **mandatory for Google SEO** ("PG near Koramangala", "2BHK in Hinjewadi" = your cheapest acquisition channel!). Shared TS types & component library. | Keep Next.js; edge-cache city/locality landing pages on Cloudflare. |
| **Backend API** | **Node.js (NestJS + TypeScript)** *OR* **Go (Chi/Fiber + sqlc)** | **Choose NestJS** if your team wants maximum velocity + shared TS types with Next.js. **Choose Go** if you love strict concurrency, low RAM cost, and built-in telemetry/dispatch performance. *Best hybrid later: NestJS core + Go real-time service.* | Split Dispatch/Telemetry & Notification fan-out into Go services communicating via gRPC / NATS / Kafka. |
| **Real-Time Tracking & Chat** | **Socket.IO / native WebSockets + Redis Pub/Sub** | Live Captain ETA updates, instant chat, push availability alerts, optimistic UI. | Horizontal WS cluster behind Redis Streams / NATS JetStream; SSE for read-only ETA streams. |
| **Primary Database** | **PostgreSQL 16+ with PostGIS** (managed via Supabase / Neon / AWS RDS) | Rock-solid ACID for money/bookings, native spatial indexing, JSONB for dynamic amenity schemas. | Read replicas for search/analytics + **TimescaleDB** partition for captain GPS breadcrumbs + PgBouncer pooling. |
| **Search & Faceted Filtering** | **Typesense** (or Meilisearch) | Sub-20ms typo-tolerant search ("koramngla pg"), instant geo-sorting + facet counts (rent slider, gender, food, Wi-Fi), tiny RAM footprint vs Elasticsearch. | OpenSearch cluster or Typesense multi-node HA cluster. |
| **Cache, Locks & Queues** | **Redis** + **BullMQ** (TS) / **Asynq** (Go) | Distributed locks (prevent double-booking the last bed!), rate limiting, H3 cell caching, OTP TTL, delayed jobs (auto-expire 72h token holds, 7-day freshness pings). | Redis Cluster + Temporal.io (durable workflows for complex escrow/lease/refund sagas!). |
| **Storage & CDN** | **Cloudflare R2** (S3-compatible) + Cloudflare CDN | **Zero egress fees!** Huge cost savings for photo/video-heavy rental apps compared to AWS S3 egress. | Keep R2 + Cloudflare Stream / Bunny Stream for video HLS. |
| **Maps, Places & Routing** | **Ola Maps** (primary, 500k free calls/mo + India data residency) + **Mappls** (deep sub-addressing) | Drastically cheaper than Google Maps at India scale while maintaining local address fidelity. | Self-hosted **OSRM / Valhalla** on India OSM extract for unlimited free commute-time matrices! |
| **Auth & Security** | Phone OTP + Google Sign-In (**Firebase Auth** or custom JWT + rotating refresh tokens) | Indian users expect instant phone OTP login — zero password friction. Role-based access control (RBAC) with multi-role accounts (a user can be both Seeker and Landlord). | Add passkeys + device fingerprinting + Risk scoring for fraud prevention. |
| **KYC & Verification** | **DigiLocker / Setu / Cashfree Verification / HyperVerge** | PAN check, penny-drop bank verification, masked Aadhaar/DL KYC, live selfie liveness for Captains. | Multi-vendor failover router to maximize success rate & minimize cost per KYC. |
| **Payments & Escrow Splits** | **Razorpay Route** or **Cashfree Easy Split** | RBI-compliant split settlements, UPI AutoPay for monthly rent/SaaS, automated reversals/refunds, webhooks. | Dual-PG orchestration (primary + automatic failover on UPI downtime). |
| **e-Agreement & e-Stamp** | **Leegality** or **Digio** | Ready APIs for state-wise e-Stamping + Aadhaar e-Sign OTP. | Direct NeSL / state portal integrations for high-volume margin gain. |
| **Comms (Calls/WA/SMS)** | **Exotel/Knowlarity** (masked calls), **Gupshup/Interakt/Meta Cloud API** (WhatsApp), **MSG91** (DLT SMS), **FCM** (Push) | WhatsApp is the #1 channel in India for landlord 1-tap confirmations ("Reply 1: Available, 2: Rented"). | Dedicated SIP trunks & regional failover. |
| **Analytics & Monitoring** | **PostHog** (product analytics + feature flags + session replay), **Sentry** (errors), **OpenTelemetry + Grafana** | Self-hostable or generous free tiers; tracks exact funnel drop-offs from Map → View → Visit → Token → Lease. | ClickHouse data warehouse for cohort LTV, H3 demand forecasting & ML ranking. |
| **Hosting / DevOps** | **Docker + Railway / Fly.io / AWS Lightsail** (Mumbai `ap-south-1` region!) | Fast CI/CD, **keep primary infra in India (`ap-south-1`)** for low latency (20–40ms) and DPDP alignment. | AWS EKS / GKE (`ap-south-1`) + Terraform IaC + GitHub Actions. |

---

## 8. Database Schema Blueprint (PostgreSQL + PostGIS)

### Core Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : has
    USERS ||--o| USER_KYC : verifies
    USERS ||--o{ CONSENT_RECORDS : grants
    USERS ||--o{ PROPERTIES : owns
    PROPERTIES ||--o{ UNITS : contains
    UNITS ||--o{ BEDS : subdivides
    UNITS ||--o{ LISTINGS : advertises
    BEDS ||--o{ LISTINGS : advertises
    LISTINGS ||--o{ MEDIA_ASSETS : displays
    LISTINGS ||--o{ VISIT_REQUESTS : receives
    VISIT_REQUESTS ||--o| DISPATCH_ASSIGNMENTS : dispatches
    CAPTAINS ||--o{ DISPATCH_ASSIGNMENTS : fulfills
    VISIT_REQUESTS ||--o| OFFERS : converts_to
    OFFERS ||--o| AGREEMENTS : formalizes
    OFFERS ||--o{ LEDGER_ENTRIES : settles
    LISTINGS ||--o{ REVIEWS : receives
    LISTINGS ||--o{ REPORTS_FLAGS : triggers
    USERS ||--o{ CHAT_THREADS : participates
```

### Critical Table Definitions & Indexing Strategy

1. **`users` & `user_roles`**
   - `id (UUID PK)`, `phone_e164 (UNIQUE)`, `email`, `full_name`, `avatar_url`, `is_active`, `trust_score (NUMERIC 3,2)`, `created_at`
   - `user_roles`: `(user_id, role ENUM('seeker','landlord','pg_operator','captain','admin'))` — a single phone number can seamlessly switch roles!
2. **`user_kyc` & `consent_records`**
   - `user_kyc`: `user_id`, `kyc_type`, `status`, `provider_ref`, `verified_name`, `masked_doc_last4`, `encrypted_doc_key (KMS envelope)`, `verified_at`, `purge_after`
   - `consent_records`: `id`, `user_id`, `purpose ('core_service','police_verification','marketing','partner_sharing')`, `policy_version`, `granted (BOOL)`, `revoked_at`, `ip_addr`, `user_agent`
3. **`properties` (Physical Building)**
   - `id`, `owner_id`, `property_type ENUM('pg','hostel','apartment','independent_house','coliving','villa')`, `name`, `address_line`, `locality`, `city`, `pincode`, `geom (geography(Point, 4326) NOT NULL)`, `h3_res8 (BIGINT)`, `h3_res9 (BIGINT)`, `amenities (JSONB)`, `house_rules (JSONB)`, `verification_tier ENUM('none','doc_verified','field_verified','gold')`
   - **Indexes:** `GiST(geom)`, `B-tree(city, h3_res8)`, `GIN(amenities)`
4. **`units` & `beds`**
   - `units`: `id`, `property_id`, `unit_number`, `floor`, `bhk_type ('1rk','1bhk','2bhk','3bhk','room')`, `furnishing ('unfurnished','semi','fully')`, `area_sqft`, `bathroom_type`, `balcony_count`
   - `beds`: `id`, `unit_id`, `bed_label`, `sharing_type ('single','double','triple','quad')`, `occupancy_status ENUM('vacant','reserved','occupied','notice_period','maintenance')`, `available_from (DATE)`
5. **`listings` (Searchable Marketable Offer)**
   - `id`, `property_id`, `unit_id (NULLABLE)`, `bed_id (NULLABLE)`, `title`, `slug (UNIQUE for SEO)`, `gender_pref ('any','male','female','family','working_prof','student')`, `rent_monthly_paise (BIGINT)`, `deposit_paise (BIGINT)`, `maintenance_paise (BIGINT)`, `electricity_basis ('included','govt_meter','submeter_rate','fixed')`, `food_included (BOOL)`, `lock_in_months (INT)`, `notice_days (INT)`, `status (state machine ENUM)`, `freshness_score (SMALLINT)`, `last_confirmed_at (TIMESTAMPTZ)`, `available_from (DATE)`, `is_boosted (BOOL)`, `boost_expires_at`
   - **Critical Constraint:** Store ALL money in **integer `paise`** (`BIGINT`), **never** floats!
   - **Indexes:** Partial index `WHERE status = 'active_verified'`, composite `(property_id, status, rent_monthly_paise)`
6. **`media_assets`**
   - `id`, `listing_id`, `uploader_id`, `kind ('photo','video_hls','floorplan')`, `r2_key`, `blurhash`, `phash_64 (BIGINT)` *(indexed for duplicate detection!)*, `capture_source ('live_camera','gallery_legacy')`, `exif_lat`, `exif_lng`, `exif_captured_at`, `moderation_status`, `sort_order`
7. **`visit_requests`, `captains` & `dispatch_assignments`**
   - `captains`: `user_id (PK)`, `is_online`, `current_geom (geography)`, `current_h3_res9`, `vehicle_type`, `rating`, `acceptance_rate`, `last_ping_at`
   - `visit_requests`: `id`, `listing_id`, `seeker_id`, `mode ('instant','scheduled')`, `scheduled_start`, `scheduled_end`, `visit_otp_hash`, `status`, `owner_response_at`, `checkin_at`, `checkin_lat`, `checkin_lng`, `outcome_notes`
   - `dispatch_assignments`: `id`, `visit_request_id`, `captain_id`, `offered_payout_paise`, `status ('offered','accepted','rejected','expired','completed')`, `offered_at`, `responded_at`
8. **`offers` & `agreements`**
   - `offers`: `id`, `listing_id`, `seeker_id`, `landlord_id`, `visit_request_id`, `agreed_rent_paise`, `agreed_deposit_paise`, `move_in_date`, `token_paise`, `platform_fee_paise`, `gst_paise`, `hold_expires_at`, `status`
   - `agreements`: `id`, `offer_id`, `provider ('leegality','digio')`, `provider_doc_id`, `estamp_ref`, `signed_pdf_r2_key`, `sha256_hash`, `status`, `signed_at`
9. **`ledger_entries` (Immutable Double-Entry Accounting!)**
   - `id`, `txn_group_id (UUID)`, `account_id` *(e.g. `escrow:offer_123`, `landlord:u_1`, `platform:revenue`, `tax:gst_payable`, `captain:u_9`)*, `direction ('debit','credit')`, `amount_paise (BIGINT > 0)`, `currency ('INR')`, `pg_reference_id`, `idempotency_key (UNIQUE)`, `created_at`
   - **Rule:** Never `UPDATE` or `DELETE` a financial row. Every refund, adjustment, or commission split is a new balanced journal entry (`SUM(debit) == SUM(credit)`).
10. **`masked_call_logs`, `chat_threads`, `messages`, `reviews`, `reports_flags`, `audit_logs`**
    - Track every contact attempt, SLA, dispute evidence, moderation action, and admin override cleanly for auditability.

### Concurrency Protection (Preventing Double-Booking the Same Bed/Flat)
When two seekers click **"Reserve with Token"** at the exact same millisecond:
1. Acquire a short Redis lock on `listing:{id}:reserve`.
2. Inside a PostgreSQL transaction, execute `SELECT status FROM listings WHERE id = $1 FOR UPDATE`.
3. Only if `status = 'active_verified'`, transition to `'reserved'` with `hold_expires_at = NOW() + INTERVAL '24 hours'` and issue the Payment Gateway order with a unique `idempotency_key`.
4. Background delayed job releases the hold automatically if payment isn't captured in 15 minutes (or lease isn't executed before `hold_expires_at`).

---

## 9. API Surface & Engineering Standards

### Conventions
- Base URL: `/api/v1/...` (REST + OpenAPI 3.1 auto-generated SDKs for Flutter & Next.js)
- Cursor-based pagination (`?cursor=...&limit=20`) — never `OFFSET` on large tables
- Strict `Idempotency-Key` header on all mutations touching visits, offers, payments, and payouts
- Standard error envelope: `{ "code": "LISTING_ALREADY_RESERVED", "message": "...", "requestId": "..." }`

### Key Endpoint Domains

| Domain | Sample Core Endpoints | Notes |
| :--- | :--- | :--- |
| **Auth & KYC** | `POST /auth/otp/send`, `POST /auth/otp/verify`, `POST /kyc/digilocker/init`, `POST /consents` | Short-lived JWT (15m) + rotating refresh token (30d) |
| **Discovery & Geo** | `GET /search/listings`, `GET /search/map-clusters?bbox=...&zoom=...`, `GET /listings/:id`, `GET /localities/:slug` | Backed by Typesense + Redis H3 cell cache (`p95 < 150ms`) |
| **Landlord Supply** | `POST /properties`, `POST /listings`, `POST /media/presign`, `POST /listings/:id/confirm-availability`, `PATCH /beds/:id/status` | 1-tap confirm also callable via signed WhatsApp webhook token |
| **Visits & Dispatch** | `POST /visits`, `POST /visits/:id/owner-confirm`, `POST /captains/location` (WS/batch), `POST /dispatches/:id/respond`, `POST /visits/:id/checkin-otp` | Geofence check server-side (`ST_Distance <= 100m`) |
| **Booking & Escrow** | `POST /offers`, `POST /offers/:id/pay-token`, `POST /webhooks/payments` (HMAC verified), `POST /offers/:id/move-in-confirm`, `POST /offers/:id/dispute` | Double-entry ledger updated strictly inside webhook tx |
| **Agreements & Tax** | `POST /offers/:id/agreement/init`, `GET /agreements/:id/download` (short TTL presigned), `GET /invoices/:id` | Auto-triggered post-KYC |
| **Comms** | `POST /calls/masked-bridge`, `GET /chats`, `WS /ws/v1` | WebSocket channels: `visit:{id}`, `captain:{id}`, `chat:{id}` |
| **Admin / T&S** | `GET /admin/moderation-queue`, `POST /admin/listings/:id/verify`, `GET /admin/geo-heatmap`, `POST /admin/disputes/:id/resolve` | Full immutable audit log |

### Non-Functional & India Performance Budgets
- **Search API `p95`:** `< 150ms` | **Map cluster pan `p95`:** `< 100ms`
- **APK/Bundle discipline:** Keep Flutter Android release build lean (`< 25–30 MB` arm64 split), lazy-load map SDKs & video players.
- **Resilient Low-Network UX:** Offline-cached shortlists, progressive `BlurHash` → `WebP`, retry queue for Visit Captain check-in photos in basement parking spots / lifts!
- **Security Baseline:** TLS 1.3 everywhere, OWASP API Top 10 checks, HMAC signature verification on all webhooks, rate limiting per IP & phone (prevent OTP SMS pumping!), envelope encryption for KYC documents.

---

## 10. UI/UX Design System & Screen-by-Screen Blueprint

### Brand & Visual Philosophy
Competitors look like **noisy yellow-pages classifieds** (pop-ups, flashing phone icons, cluttered banners). RoomRenter should feel like **Airbnb clarity × Swiggy speed × fintech trust**: calm canvas, crisp photography, instant price honesty, zero ad clutter.

### Design Tokens (Starter Specification)
- **Color Palette:**
  - Primary Brand: **Deep Emerald / Teal** (`#0D9488` / `#0F766E`) — signals *verified, safe, fresh, home* (unlike aggressive red/orange spam).
  - Accent / Live Action: **Warm Amber** (`#F59E0B`) — reserved strictly for *Live Instant Visit ETA*, *Urgent hold timers*, and *Verified Gold badges*.
  - Neutrals: Canvas `#F8FAFC` (Light) / `#0B1120` (Dark), Card Surface `#FFFFFF` / `#111827`, Primary Ink `#0F172A`, Muted Ink `#64748B`, Border `#E2E8F0`.
  - Semantic: Success `#16A34A`, Warning `#D97706`, Danger/Reported `#DC2626`, Escrow Info `#2563EB`.
- **Typography:** `Plus Jakarta Sans` (headings — friendly, modern geometry) + `Inter` (UI/body — tabular numerals `tabular-nums` for aligned rent prices!).
- **Spacing & Radius:** 4pt base grid; cards `rounded-2xl (16px)`, chips/pills `rounded-full`, bottom sheets `rounded-t-3xl (24px)`.
- **Key Micro-Interactions:**
  - Interactive **Price-Pin Map** synced bidirectionally with draggable bottom-sheet cards (drag map → cards live-filter; tap card → pin pops).
  - **True Cost Breakdown Drawer:** Shows Rent + Maintenance + Avg Electricity + One-time Deposit + Discounted Fee *in one transparent receipt*.
  - **Live Freshness Pulse Dot:** Green glowing dot = *"Confirmed available 14 mins ago"*.
  - **Swiggy-style Visit Tracker Bar:** Persistent floating pill showing *"Captain Rahul arriving in 11 mins • OTP 4821"*.
  - **Haptics & Skeleton Shimmers:** Zero jarring blank spinners; tactile click on Save/Shortlist/Reserve.

### Surface 1: Seeker App & Web — Wireframe Layout

```text
+------------------------------------------+
|  [🔍 Near Manyata / Koramangala...  ] [⚙]|  <- Commute / Locality / Voice search
|  [All] [Room] [1RK] [1BHK] [2BHK] [3BHK+]  |  <- Phase 1 Room & Flat chips
|  [<=₹20k] [Verified Only] [Instant Visit]|  <- Quick trust/price toggles
+------------------------------------------+
|                                          |
|      Interactive Map (Price Pins)        |  <- Ola Maps / Mappls + H3 clusters
|         [₹9.5k]        [₹14k*]           |     (* = Instant Visit Ready)
|                  [📍 You]                |
|            [₹11k]         [₹22k]         |
|                                          |
+------------------------------------------+
|  ━━━━━ (Drag up for full list) ━━━━━     |
|  ┌────────────────────────────────────┐  |
|  │ [Walkthrough 0:42]  [✓ Field Verif]│  |  <- Swipeable media + freshness dot
|  │ Single Room · Koramangala 4th Blk  │  |
|  │ ₹11,500/mo  ·  12 min to Office    │  |  <- Commute time, not just km!
|  │ ● Confirmed 22m ago  [⚡Visit Now] │  |  <- One-tap Instant Visit CTA
|  └────────────────────────────────────┘  |
+------------------------------------------+
|  [Explore] [Saved] [Visits] [Vault] [Me] |  <- Bottom Nav (5 clear tabs)
+------------------------------------------+
```

**Phase 1 Seeker Screen Tree (12 Lean Core Screens — Room & Flat Only):**
1. Splash / Smart Onboarding (Choose: Private Room vs. Flat + City + Work/College Pin)
2. Map + Sheet Explore Home
3. Smart Filter Sheet (Commute time slider, True Monthly Budget, Room/BHK type, Furnishing, Bathroom/Kitchen access, Tenant type, Parking, Verification Tier)
4. Listing Detail (Full-bleed gallery + 60s video, True Cost Calculator, Verified Checklist, Appliances & Society Rules, Transit Distances, Owner SLA Badge, Sticky `Visit Now` + `Schedule` + `Save` bar)
5. Instant Visit Booking Sheet (Captain-guided vs Direct Owner slot, Express Pass status)
6. **Live Visit Tracker** (Uber-style live map, Captain photo/rating, ETA countdown, Masked Call, **4-digit Entry OTP**)
7. Post-Visit Action & Feedback (Rate accuracy vs photos → Shortlist / Reserve / Report)
8. Offer & Escrow Checkout (Rent, Deposit, Fee + GST line-item breakdown, UPI/Card, Escrow refund shield)
9. KYC & Digital Agreement Flow (DigiLocker/PAN → Preview draft → Aadhaar e-Sign OTP)
10. Move-In Handover Vault (Inspection photos, electricity meter start reading, signed lease PDF, police verification receipt, Deposit Shield badge)
11. Saved, Price-Drop & New-Listing Alerts (Draw polygon on map → instant WhatsApp alert!)
12. Masked Chat, Call Inbox & Profile/Refund Tracker

*(Deferred to Phase 2+: Roommate Match Deck, PG/Hostel Food & Curfew views.)*

### Surface 2: Landlord & PG Operator Portal / App
- **60-Second Guided Listing Wizard:** Address pin → Unit/Bed count → Rent/Deposit/Rules → **Live Camera Guided Capture** (Room, Bathroom, Kitchen, Balcony, Building Exterior — prevents lazy bad angles!).
- **PG Bed Matrix Dashboard (Web + App):** Visual color-coded grid (`Floor 2: 201A [Green=Vacant], 201B [Blue=Occupied], 202A [Amber=Notice]`) — 1 tap updates live app availability!
- **Visit Ping & Calendar:** Instant push/WhatsApp card (`"Aarav (IT Pro, KYC Verified) wants to visit at 5:30 PM — [Confirm] [Suggest Time] [Mark Rented]"`).
- **Digital Tenant Hub:** Verified KYC summary, automated rent reminders, GST invoices, payout ledger (Razorpay Route settlement status).

### Surface 3: Field Executive ("Visit Captain") App
- Clean high-contrast outdoor mode (readable in harsh Indian sunlight!) + large thumb-friendly buttons.
- **On-Duty / Off-Duty Toggle** + Earnings Today bar.
- **30-Second Dispatch Alert Card:** Pickup distance, listing address, guaranteed visit fee + potential close bonus, Accept/Skip.
- **Active Job Stepper:** Navigate (launches Google/Ola Maps turn-by-turn) → Arrive (auto-enabled within 100m geofence) → Enter Seeker OTP → Guided Accuracy Checklist (3 quick checkboxes + 1 room check photo) → Complete & Log.
- **Re-Verification Tasks (Idle Fill!):** When no live visits are queued, Captains earn ₹50–₹100 per nearby listing spot-check / fresh photo refresh — keeps idle fleet productive and inventory clean!
- **Wallet & Instant UPI Payout** + Leaderboard bonuses.

### Surface 4: Admin & Trust/Safety Console (Web)
- **Live City Ops Map (Deck.gl + H3):** Hex heatmap showing high seeker demand vs low verified supply (tells sales/onboarding teams *exact street* to recruit next!).
- **Moderation & Duplicate Radar:** Side-by-side `pHash` match comparisons + EXIF GPS distance alerts.
- **Dispute & Escrow Console:** Play call logs, inspect move-in vs listing photos, trigger partial/full PA escrow refunds.
- **Commission & Dynamic Zone Rules:** Configure brokerage %, captain visit payouts, Express Pass pricing per locality/property type.

---

## 11. Phased Roadmap, Team, Infra Costs & KPIs

### Execution Roadmap

| Phase | Timeline | Goal | Key Deliverables | Exit Gate (Proof to Advance) |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 0: Concierge Validation** | Weeks 1–4 | Prove demand & willingness to pay *before* coding | Pick **1 micro-market** (e.g., 2 km radius around 1 IT park or university). Onboard 50–80 real properties via WhatsApp/Google Sheets + Figma prototype + 2–3 part-time Captains. Run real visits & close deals manually. | **≥ 10 real closed rentals** & confirmed willingness to pay discounted fee/Express Pass |
| **Phase 1: Hyperlocal MVP (Rooms & Flats)** | Weeks 5–11 *(~3 weeks faster!)* | Ship clean Room & Flat core loop for 1–2 neighborhoods | Next.js SEO Web + (optional Flutter App) + Landlord Room/Flat listing wizard + Visit scheduling / Captain dispatch + PostGIS/Typesense + Live-camera media + Razorpay Route checkout + Masked calls + WhatsApp 1-tap confirm | **250+ verified live rooms/flats**, **≥ 65% visit show-up rate**, **< 5% fake/stale complaints**, **50–100+ closed deals/mo** |
| **Phase 2: PMF, Escrow Lease & Expansion** | Months 3–8 | Eliminate leakage, full city coverage, optional PG/Roommate expansion | Auto-H3 Captain dispatch, DigiLocker KYC, Leegality e-Agreement/e-Stamp, Deposit Shield, Move-in VAS referrals, **Optional Phase 2 module: PG/Hostel beds & Roommate Match** | **Unit-economics positive per deal**, **> 30% organic SEO/referral traffic**, **2,000+ verified listings** |
| **Phase 3: Multi-City Scale** | Months 10–18 | Replicate playbook across 3–5 Tier-1 cities | Self-hosted OSRM commute matrices, ML ranking & fake-listing scoring, automated surge incentives for Captains, Rent-Pay + Zero-Deposit NBFC financing, extract Go Real-Time/Geo services where profiling demands | **1,500+ closes/mo**, clear payback `< 2 months`, Series A metrics ready |

### Lean Team Structure
- **Phase 0–1 (MVP):** 1 Technical Founder/Lead Full-Stack + 1 Flutter Engineer + 1 UI/UX Product Designer (part-time/contract OK) + 1–2 Ground Supply/Ops Leads (+ gig Captains).
- **Phase 2 (PMF):** Add 1 Backend/Infra Engineer, 1 Growth/SEO Lead, 1 Trust & Safety Ops Lead, City Ops Captains.

### Estimated Monthly Cloud + 3rd-Party SaaS Costs (Excluding Salaries & Marketing)

| Scale Tier | Infra (Compute + DB + Redis + R2 + Search) | Maps / Comms / KYC / e-Sign (Usage-based) | Total Est. / Month (INR) |
| :--- | :--- | :--- | :--- |
| **MVP (≤ 10k MAU, 500 listings)** | ₹6,000 – ₹18,000 (free tiers + small `ap-south-1` instances) | ₹5,000 – ₹15,000 (Ola Maps free tier + WA/SMS/Exotel) | **~₹11,000 – ₹33,000** |
| **Growth (100k MAU, 5k listings)** | ₹50,000 – ₹1,20,000 (Managed RDS PostGIS + Typesense + Redis) | ₹60,000 – ₹1,50,000 (Pay-per-use KYC, e-Sign, Calls, WA) | **~₹1.1L – ₹2.7L** |
| **Scale (1M MAU, 50k listings)** | ₹3.5L – ₹8L (HA replicas, Timescale, K8s/OSRM) | Variable per transaction (self-funded by transaction margin!) | **~₹6L – ₹14L+** |

### North Star Metric & Key Funnel KPIs
- **North Star Metric:** **Verified Move-Ins Completed per Week (with Zero Fraud/Refund Disputes)**
- **Supply Liquidity:** `% of search queries with ≥ 5 active verified results within 20 min commute`, `Avg listing freshness age (target < 72h for PG, < 5d for flats)`, `Owner ping response rate < 5 min (target > 75%)`.
- **Demand & Dispatch:** `Search → Listing View → Visit Request rate`, `Captain Acceptance Rate (> 85%)`, `Visit Show-up Rate (> 70%)`, `Visits-to-Close Ratio (target < 3.5 visits per close!)`.
- **Trust & Economics:** `Stale/Misrepresented Listing Report Rate (< 3%)`, `Offline Leakage Rate Estimate`, `Contribution Margin per Close`, `Organic SEO Share of Traffic`.

---

## 12. Cold-Start Strategy & Risk Register

### Hyperlocal Cold-Start Playbook (Never Launch "All of India" on Day 1)
1. **Pick ONE dense, high-churn micro-market:** Examples: *Koramangala/HSR (Bengaluru)*, *Hinjewadi/Viman Nagar (Pune)*, *Sector 62 (Noida)*, or *a major college/coaching cluster*. High churn = constant fresh supply & constant desperate seekers!
2. **Seed Supply First (Offer Free Pro Photos + Free Rent-Agreement Tool):** Walk into 100 PGs and apartment societies; shoot honest live walkthrough videos for free in exchange for live availability access.
3. **Seed High-Intent Demand via Hyperlocal SEO + Campus/HR Channels:** Publish programmatic pages (`/pg-near-{college}`, `/1bhk-in-{locality}-under-20000`), sponsor WhatsApp/Telegram moving alerts (*"Be notified in 30 sec when a verified 2BHK opens here"*), partner with college student councils & startup HR onboarding teams.
4. **Use "Zero-Bad-Listing" Guarantee as Marketing:** *"If the flat doesn't match the video, your visit is free and we give you ₹500 cab credit / instant refund."* One viral positive story beats ₹10L in banner ads.

### Top 8 Risks & Concrete Mitigations

| Risk | Severity | Mitigation |
| :--- | :--- | :--- |
| **Offline leakage (bypassing platform fee)** | Critical | Keep fee <50% of offline broker, bundle e-Agreement + Deposit Shield, masked calls pre-booking, incentivize Captains with big closing bonuses |
| **Ghost/stale inventory kills trust instantly** | Critical | Auto-expiry pings (72h/7d), freshness decay ranking, instant auto-hide on unanswered pings, Captain spot-checks |
| **Legal / RBI payment pooling violation** | Critical | Strictly use Razorpay Route / Cashfree Easy Split; zero manual pooling in startup current account |
| **Fake broker/scammer posting stolen photos** | High | Mandatory live-camera capture, `pHash` deduplication, owner doc cross-check, escrow hold until move-in |
| **Heavy fixed-cost burn (Stanza/Zolo trap)** | High | Stay 100% asset-light (no master leases, gig-paid Captains, variable cost structure) |
| **Visit Captain safety & misconduct** | High | KYC + police background check for Captains, live GPS breadcrumb during active jobs, SOS button for both seeker & captain, daytime-first policy initially |
| **DPDP data breach / Aadhaar leak** | High | Envelope encryption, DigiLocker/masked Aadhaar only, short-TTL presigned URLs, strict RBAC & automated deletion TTLs |
| **Local broker pushback in neighborhoods** | Medium | Recruit top ethical local brokers *onto* the platform as founding Visit Captains instead of declaring war |

---

## 13. Founder Decision Checklist (Align Before We Write Code)

Before initializing the repository and writing a single line of code, please decide on these **7 strategic choices**:

1. ~~**Launch Geography & Initial Vertical:**~~ **✅ VERTICAL LOCKED: Private Rooms & Whole Flats (1RK / 1BHK / 2BHK / 3BHK+) only.** *(Still confirm: which **city / micro-market** are we launching first?)*
2. **Visit Model on Day 1:**
   - *(A) Full Uber-style:* Dedicated **Visit Captains** escort seekers (higher trust, needs local gig ops).
   - *(B) Hybrid:* Landlord-hosted scheduled visits + optional Captain escort for "Verified/Express" listings. *(Recommended for lean MVP!)*
3. **Monetization Model:** Who pays the closing fee at launch — **Seeker only**, **Landlord only**, or **Split 50/50**? Will you include a refundable **Express Visit Pass** (₹199–₹499)?
4. **Platform Priority for MVP:**
   - *(A)* **Responsive Web App / PWA (Next.js)** first (fastest to ship + instant SEO + works on every phone, add Flutter once PMF hits), OR
   - *(B)* **Next.js Web + Flutter Mobile App** together from Phase 1?
5. **Backend Language Preference:** **TypeScript (NestJS)** *(fastest MVP, shared types with Next.js)* vs **Go (Chi/Fiber)** *(highest concurrency/performance for dispatch & telemetry)*?
6. **Brand Name & Positioning:** Keep working name **RoomRenter**, or do you have a brand name/domain direction in mind?
7. **Build Budget & Team Reality:** Are you building **solo with AI pair-programming**, or with a small team? (This directly shapes how lean our Phase 1 scope should be!)
