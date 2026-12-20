# 99acres Teardown & RoomRenter Upgrade Notes

> **Goal:** Benchmark **99acres** against our live RoomRenter app and prioritize the **exact UX, filter, trust, and anti-scam upgrades** to ship next.

*(Mirrored from artifact for repo version control — see summary below.)*

## P0 — Do First
1. **Consumer Homepage Redesign** (`apps/web/src/app/page.tsx`) — Replace the developer Stage/API-health homepage with a consumer-first Room & Flat search hero (move dev health/stage status to `/status`).
2. **Direct Card Actions, Owner Badge & Price Fairness Pill** (`apps/web/src/app/explore/page.tsx`, `search.service.ts`) — Add Save Heart + View/Visit directly on cards, *"X% below area median"* badge, and nearby-locality suggestions on low/empty results.
3. **India-Critical Filters** (`packages/contracts`, `search.service.ts`, `explore/page.tsx`) — Add *Owner Only*, *Move-In Window*, *Deposit ≤ 2 mo*, *Power Backup*, *Water Supply*, *Non-Veg*, *Lift*, *Gated*, *Facing*.
4. **Price-Anomaly Bait-and-Switch Radar** (`trust.service.ts`) — Auto-flag listings priced `> 40%` below locality median into `/admin` moderation queue.

## P1 — Conversion & Trust Polish
5. **Side-by-Side Compare (up to 3 homes)** + shareable shortlist link on `/saved`.
6. **Resident Locality Pros/Cons** (water, power, traffic, safety, metro) on `/rooms-in/[locality]` and `/listings/[slug]`.
7. **Zero-Advance-UPI Anti-Scam Strip** on `/listings/[slug]` and `/inbox`.
8. **Multi-Photo Carousel + Video Walkthrough Player** + lightbox on `/listings/[slug]`.

## P2 — Growth & Differentiators
9. **Locality Rent Breakdown Chart** (`Private Room / 1RK / 1BHK / 2BHK / 3BHK` medians) on `/rooms-in/[locality]`.
10. **Commute-First Search** (*"Within 20 min of ITPL / EcoSpace / Indiranagar Metro"*).

## Strictly Avoid (Top 99acres Complaints)
- Broker spam calls & exposing raw primary phone numbers pre-booking
- Bait-and-switch fake cheap listings & *"just rented out"* loops
- Advance UPI payments just to visit a property
- Cluttered ad pop-ups & aggressive cross-sell banners
- Upfront non-refundable subscriptions with zero accountability
