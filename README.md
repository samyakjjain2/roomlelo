# RoomRenter — Verified Rooms & Flats, On Demand

> **Scope (v1.1):** Private Rooms & Whole Flats (`1RK / 1BHK / 2BHK / 3BHK+`) only.  
> **All 9 Engineering Build Stages (Stages 0 → 9) Complete & Verified!**  
> **Docs:** [Research Blueprint](./docs/roomrenter_research_blueprint.md) · [PostGIS Schema](./docs/schema_v1.sql) · [Technical Spec](./docs/tech_spec_v1.md) · [Mumbai Deploy Guide](./docs/deploy_guide_ap_south_1.md)

## Monorepo Structure
- `apps/web` — Next.js **15.5.9** App Router (SSR SEO, Map Discovery, Landlord Portal, Captain App, Inbox, Vault, Admin)
- `apps/api` — NestJS **11** Modular Monolith (`auth`, `inventory`, `media`, `search`, `engagement`, `visits`, `comms`, `ledger`, `booking`, `trust`, `health`)
- `packages/contracts` — Shared Zod schemas & TypeScript types
- `packages/geo-utils` — Uber H3 Res-8/9 indices, k-ring dispatch helpers, Haversine, INR/paise formatting
- `packages/ui` — Design tokens (`#0D9488` Teal, `#F59E0B` Amber) & shared React primitives
- `infra/` — `docker-compose.yml` (`PostGIS 16`, `Redis 7`, `Typesense 27`, `MinIO`) + migrate/seed scripts
- `tests/` — Automated unit test suite (`node:test`)

## Live App Routes (`http://localhost:3000`)
| Route | Stage | Description |
| :--- | :---: | :--- |
| `/` | 0 | Workspace dashboard, design system & SEO locality quick links |
| `/login` | 1 | Phone OTP login (dev OTP `123456`) + granular DPDP consents |
| `/account` | 1 | Multi-role switcher, RBAC gate tester, DPDP consent audit ledger |
| `/landlord` | 2, 5 | Listings dashboard, 1-tap *Still Available*, incoming visit pings |
| `/landlord/new` | 2 | 5-step 60-sec wizard, live H3 cells, presigned upload + dup check |
| `/explore` | 3 | Split-view Web-Mercator H3 Cluster/Price-Pin Map + Smart Filters |
| `/listings/[slug]` | 4 | SSR listing detail, JSON-LD, commute ETAs, True Monthly Cost, Visit/Chat/Escrow CTAs |
| `/rooms-in/[locality]` | 4 | Programmatic SSR SEO locality hub pages (7 Bengaluru localities) |
| `/saved` | 4 | Saved shortlist & WhatsApp new-listing alerts |
| `/visits` & `/visits/[id]` | 5 | Uber-style Live Visit Tracker (SSE, moving scooter ETA, Seeker OTP) |
| `/captain` | 5 | High-contrast Visit Captain app (H3 dispatch, 100m geofence + OTP) |
| `/inbox` | 6 | Masked SSE chat (blocks phone/spelled digits/email/UPI/WA) + Safe Call |
| `/vault` & `/vault/[id]` | 7 | Escrow token lock, HMAC webhook, e-Sign, GST invoice & double-entry ledger |
| `/admin` | 8 | Admin / Trust & Safety console (queue, reports, disputes, H3 heatmap, audit log) |

## Launch City: Indore, Madhya Pradesh (Clean — Zero Demo Data)
All sample/demo listings, users, captains, chat threads, and reports have been removed so you start clean in **Indore**:
- Localities pre-configured: `Vijay Nagar`, `Bhawarkua`, `Old Palasia`, `New Palasia`, `Saket Nagar`, `Scheme 54`, `Scheme 78`, `Geeta Bhawan`, `Sudama Nagar`, `Rajendra Nagar`, `Super Corridor`, `Rau`
- Default state for e-Stamp agreements: **Madhya Pradesh (`IN-MP-...`)**
- Sign in on `/login` with any 10-digit mobile number (dev OTP `123456`)
- Set `ADMIN_PHONES=+91XXXXXXXXXX` in `.env` to grant yourself **Admin & Trust/Safety** access to `/admin`

## Commands
```powershell
npm install          # Install monorepo deps
npm run build        # Build all packages & apps (or per-workspace: -w @roomrenter/api)
npm run typecheck    # Typecheck all 5 workspaces
npm test             # Run automated unit tests (ledger, PII redactor, JWT, H3/geo)
npm run dev          # Start Web (:3000) & API (:4000/api/docs)
```
