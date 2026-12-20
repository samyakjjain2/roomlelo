# MagicBricks Feature-by-Feature Teardown & Notes

*(Repo mirror — full tables live in the conversation artifact `magicbricks_feature_teardown.md`.)*

## Highest-ROI Small Features to Ship Next ("P1 Pack")
1. **Side-by-Side Compare Matrix (up to 3 homes)** on `/saved` (True Monthly Cost, deposit, sq.ft, appliances, rules, commute)
2. **Recently Viewed Strip** (`localStorage`) on `/` and `/explore`
3. **Free HRA Rent Receipt Generator** (`/tools/hra-receipt` — printable PDF, auto-warns mandatory Landlord PAN when annual rent `> ₹1,00,000`, massive free SEO traffic!)
4. **Fair Rent Estimator ("PropWorth-lite")** (`/tools/rent-estimator` — powered by live Bengaluru BHK medians)
5. **Locality 5-Axis Scorecard + BHK Median Bar Chart** on `/rooms-in/[locality]` (*Water, Power, Safety, Traffic, Metro*)
6. **Extra Small Filters:** *Posted/Confirmed Within (3d / 7d)*, *Move-In Window*, *Facing (East/North/NE)*, *Power Backup*, *Water Supply*, *Floor Band*, plus **Save Heart directly on `/explore` cards**

## P2 Ecosystem Features
- Freehand **Draw on Map** polygon filter (`interactive-map.tsx`)
- **Commute-Time Filter** (*"Within 20 min of office"*)
- **Furniture Rental** link shown contextually on `unfurnished` flats
- **Packers & Movers** referral card in `/vault/[id]`
- **Floorplan Upload** & **60s Video Walkthrough** gallery carousel / lightbox
- **Dedicated Society Pages** (`/society/[slug]`) & verified-tenant-only pros/cons reviews

## Strictly Avoid (MagicBricks User Complaints)
- **MB Prime paywall traps** (charging upfront for dead/broker numbers)
- **Opaque auto-deducted contact credits**
- **Strict non-refundable upfront packages**
- **Pop-up / ad-banner visual clutter**
- **Unmoderated bait pricing & broker lead harvesting**
