-- =============================================================================
-- RoomLelo v1.1 — Production PostgreSQL 16 + PostGIS Schema
-- Scope: Private Rooms & Whole Flats (1RK / 1BHK / 2BHK / 3BHK+) ONLY
-- Extensibility: Designed so PG/Hostel `beds` & Roommate matching plug in
--                cleanly in Phase 2 without breaking existing tables.
-- Conventions:
--   * All timestamps stored in UTC (TIMESTAMPTZ)
--   * All monetary values stored in integer PAISE (BIGINT), NEVER FLOAT
--   * Primary keys use UUIDv7 (or gen_random_uuid() fallback for pgcrypto)
--   * Soft deletes only where legal; financial ledger is strictly append-only
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- -----------------------------------------------------------------------------
-- ENUMS
-- -----------------------------------------------------------------------------
CREATE TYPE user_role_t AS ENUM (
  'seeker',
  'landlord',
  'partner_broker',
  'captain',
  'admin',
  'trust_safety'
);

CREATE TYPE consent_purpose_t AS ENUM (
  'core_service',
  'kyc_verification',
  'police_verification',
  'marketing_comms',
  'partner_sharing'
);

CREATE TYPE kyc_type_t AS ENUM (
  'pan',
  'digilocker_aadhaar',
  'driving_license',
  'bank_penny_drop',
  'ownership_doc',
  'selfie_liveness'
);

CREATE TYPE kyc_status_t AS ENUM (
  'pending',
  'verified',
  'rejected',
  'expired'
);

CREATE TYPE property_type_t AS ENUM (
  'apartment_society',
  'standalone_building',
  'independent_house',
  'builder_floor',
  'villa'
);

CREATE TYPE verification_tier_t AS ENUM (
  'unverified',
  'doc_verified',
  'field_verified',
  'gold_verified'
);

CREATE TYPE bhk_type_t AS ENUM (
  'private_room',
  '1rk',
  '1bhk',
  '2bhk',
  '3bhk',
  '4bhk_plus'
);

CREATE TYPE furnishing_t AS ENUM (
  'unfurnished',
  'semi_furnished',
  'fully_furnished'
);

CREATE TYPE bathroom_type_t AS ENUM (
  'attached',
  'common',
  'mixed'
);

CREATE TYPE kitchen_type_t AS ENUM (
  'independent',
  'shared',
  'none'
);

CREATE TYPE electricity_basis_t AS ENUM (
  'govt_meter',
  'submeter_rate',
  'fixed_monthly',
  'included_in_rent'
);

CREATE TYPE tenant_pref_t AS ENUM (
  'any',
  'family',
  'bachelor_male',
  'bachelor_female',
  'bachelor_any',
  'working_professional',
  'student',
  'couple_friendly'
);

CREATE TYPE listing_status_t AS ENUM (
  'draft',
  'pending_verification',
  'active_verified',
  'stale_warning',
  'auto_paused',
  'reserved',
  'occupied',
  'rejected',
  'delisted'
);

CREATE TYPE media_kind_t AS ENUM (
  'photo',
  'video_walkthrough',
  'floorplan'
);

CREATE TYPE capture_source_t AS ENUM (
  'live_camera',
  'gallery_upload',
  'captain_capture'
);

CREATE TYPE visit_mode_t AS ENUM (
  'instant_captain',
  'scheduled_captain',
  'scheduled_owner'
);

CREATE TYPE visit_status_t AS ENUM (
  'requested',
  'owner_confirmed',
  'captain_dispatched',
  'en_route',
  'checked_in',
  'completed',
  'cancelled_seeker',
  'cancelled_owner',
  'timeout_unavailable',
  'no_show_seeker',
  'no_show_captain'
);

CREATE TYPE dispatch_status_t AS ENUM (
  'offered',
  'accepted',
  'rejected',
  'expired',
  'completed',
  'cancelled'
);

CREATE TYPE offer_status_t AS ENUM (
  'draft',
  'pending_owner',
  'accepted_awaiting_token',
  'token_paid_escrow',
  'kyc_and_esign',
  'move_in_verified',
  'settled',
  'expired',
  'cancelled',
  'disputed',
  'refunded'
);

CREATE TYPE agreement_status_t AS ENUM (
  'drafting',
  'estamp_pending',
  'awaiting_signatures',
  'partially_signed',
  'completed',
  'voided'
);

CREATE TYPE ledger_direction_t AS ENUM (
  'debit',
  'credit'
);

-- -----------------------------------------------------------------------------
-- UTILITY TRIGGER: updated_at
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- 1. IDENTITY, ROLES, KYC & DPDP CONSENT
-- -----------------------------------------------------------------------------
CREATE TABLE users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164      TEXT NOT NULL UNIQUE CHECK (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  email           CITEXT UNIQUE,
  full_name       TEXT NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 120),
  avatar_r2_key   TEXT,
  preferred_lang  TEXT NOT NULL DEFAULT 'en',
  trust_score     NUMERIC(3,2) NOT NULL DEFAULT 3.50 CHECK (trust_score BETWEEN 0 AND 5),
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at   TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE user_roles (
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        user_role_t NOT NULL,
  granted_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, role)
);

CREATE TABLE consent_records (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose         consent_purpose_t NOT NULL,
  policy_version  TEXT NOT NULL,
  granted         BOOLEAN NOT NULL,
  ip_address      INET,
  user_agent      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at      TIMESTAMPTZ
);
CREATE INDEX idx_consents_user_purpose ON consent_records (user_id, purpose, created_at DESC);

CREATE TABLE user_kyc (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  kyc_type            kyc_type_t NOT NULL,
  status              kyc_status_t NOT NULL DEFAULT 'pending',
  provider            TEXT NOT NULL,              -- e.g., digilocker, cashfree, hyperverge
  provider_ref_id     TEXT,
  verified_name       TEXT,
  masked_doc_last4    TEXT CHECK (masked_doc_last4 IS NULL OR char_length(masked_doc_last4) = 4),
  encrypted_doc_key   TEXT,                       -- KMS envelope encrypted R2 key
  rejection_reason    TEXT,
  verified_at         TIMESTAMPTZ,
  purge_after         TIMESTAMPTZ,                -- DPDP retention TTL
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_kyc_user_type ON user_kyc (user_id, kyc_type);
CREATE INDEX idx_kyc_purge_after ON user_kyc (purge_after) WHERE purge_after IS NOT NULL;

CREATE TABLE payout_accounts (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  pg_provider         TEXT NOT NULL,              -- razorpay_route | cashfree_easy_split
  linked_account_id   TEXT NOT NULL UNIQUE,
  account_holder_name TEXT NOT NULL,
  ifsc_code           TEXT,
  masked_account_last4 TEXT,
  is_verified         BOOLEAN NOT NULL DEFAULT FALSE,
  is_default          BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 2. INVENTORY HIERARCHY (Property -> Unit -> Optional Room -> Listing)
-- -----------------------------------------------------------------------------
CREATE TABLE properties (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id            UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  managed_by_id       UUID REFERENCES users(id) ON DELETE SET NULL, -- optional partner broker
  property_type       property_type_t NOT NULL,
  name                TEXT NOT NULL,              -- society / building name
  address_line_1      TEXT NOT NULL,
  address_line_2      TEXT,
  landmark            TEXT,
  locality            TEXT NOT NULL,
  city                TEXT NOT NULL,
  state               TEXT NOT NULL,
  pincode             TEXT NOT NULL CHECK (pincode ~ '^[0-9]{6}$'),
  geom                GEOGRAPHY(POINT, 4326) NOT NULL,
  h3_res8             BIGINT NOT NULL,            -- ~0.74 km² cache/surge bucket
  h3_res9             BIGINT NOT NULL,            -- ~0.10 km² dispatch cell
  total_floors        SMALLINT,
  has_lift            BOOLEAN NOT NULL DEFAULT FALSE,
  is_gated            BOOLEAN NOT NULL DEFAULT FALSE,
  power_backup        TEXT NOT NULL DEFAULT 'none', -- none | partial | full
  water_supply        TEXT NOT NULL DEFAULT 'municipal', -- municipal | borewell | both
  amenities           JSONB NOT NULL DEFAULT '{}'::jsonb,
  house_rules         JSONB NOT NULL DEFAULT '{}'::jsonb,
  verification_tier   verification_tier_t NOT NULL DEFAULT 'unverified',
  verified_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_properties_geom ON properties USING GIST (geom);
CREATE INDEX idx_properties_city_h3_8 ON properties (city, h3_res8);
CREATE INDEX idx_properties_city_h3_9 ON properties (city, h3_res9);
CREATE INDEX idx_properties_owner ON properties (owner_id);
CREATE INDEX idx_properties_amenities_gin ON properties USING GIN (amenities);

CREATE TABLE units (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id         UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  unit_label          TEXT NOT NULL,              -- e.g., "Flat 302", "2nd Floor"
  floor_number        SMALLINT NOT NULL,
  bhk_type            bhk_type_t NOT NULL,
  furnishing          furnishing_t NOT NULL DEFAULT 'semi_furnished',
  carpet_area_sqft    INTEGER CHECK (carpet_area_sqft IS NULL OR carpet_area_sqft > 0),
  bathrooms_count     SMALLINT NOT NULL DEFAULT 1,
  balconies_count     SMALLINT NOT NULL DEFAULT 0,
  parking_2w          SMALLINT NOT NULL DEFAULT 0,
  parking_4w          SMALLINT NOT NULL DEFAULT 0,
  facing              TEXT,                       -- N, S, E, W, NE, ...
  appliances          JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (property_id, unit_label)
);

-- Optional child: populated when landlord rents a SINGLE PRIVATE ROOM inside a unit.
-- Phase 2 PG/Hostels will add a `beds` table referencing `rooms(id)`.
CREATE TABLE rooms (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id             UUID NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  room_label          TEXT NOT NULL,              -- e.g., "Master Bedroom", "Room A"
  area_sqft           INTEGER,
  bathroom_type       bathroom_type_t NOT NULL,
  kitchen_type        kitchen_type_t NOT NULL DEFAULT 'shared',
  has_balcony         BOOLEAN NOT NULL DEFAULT FALSE,
  furnishing          furnishing_t NOT NULL DEFAULT 'semi_furnished',
  appliances          JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (unit_id, room_label)
);

CREATE TABLE listings (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id           UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  unit_id               UUID NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  room_id               UUID REFERENCES rooms(id) ON DELETE CASCADE, -- NULL = whole flat
  slug                  TEXT NOT NULL UNIQUE,     -- SEO URL slug
  title                 TEXT NOT NULL,
  description           TEXT,
  is_private_room       BOOLEAN GENERATED ALWAYS AS (room_id IS NOT NULL) STORED,
  tenant_pref           tenant_pref_t[] NOT NULL DEFAULT ARRAY['any']::tenant_pref_t[],
  pets_allowed          BOOLEAN NOT NULL DEFAULT FALSE,
  non_veg_allowed       BOOLEAN NOT NULL DEFAULT TRUE,

  -- True Monthly Cost Breakdown (INTEGER PAISE!)
  rent_monthly_paise    BIGINT NOT NULL CHECK (rent_monthly_paise > 0),
  deposit_paise         BIGINT NOT NULL CHECK (deposit_paise >= 0),
  maintenance_paise     BIGINT NOT NULL DEFAULT 0 CHECK (maintenance_paise >= 0),
  electricity_basis     electricity_basis_t NOT NULL DEFAULT 'govt_meter',
  electricity_note      TEXT,
  lock_in_months        SMALLINT NOT NULL DEFAULT 0 CHECK (lock_in_months BETWEEN 0 AND 36),
  notice_days           SMALLINT NOT NULL DEFAULT 30 CHECK (notice_days BETWEEN 0 AND 180),
  available_from        DATE NOT NULL DEFAULT CURRENT_DATE,

  -- Trust, Freshness & Lifecycle
  status                listing_status_t NOT NULL DEFAULT 'draft',
  instant_visit_ready   BOOLEAN NOT NULL DEFAULT FALSE,
  freshness_score       SMALLINT NOT NULL DEFAULT 100 CHECK (freshness_score BETWEEN 0 AND 100),
  last_confirmed_at     TIMESTAMPTZ,
  last_pinged_at        TIMESTAMPTZ,
  owner_sla_pct         SMALLINT NOT NULL DEFAULT 100 CHECK (owner_sla_pct BETWEEN 0 AND 100),
  reserved_until        TIMESTAMPTZ,
  is_boosted            BOOLEAN NOT NULL DEFAULT FALSE,
  boost_expires_at      TIMESTAMPTZ,

  -- Denormalized quick-metrics
  visit_count           INTEGER NOT NULL DEFAULT 0,
  shortlist_count       INTEGER NOT NULL DEFAULT 0,

  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_listings_updated_at BEFORE UPDATE ON listings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Prevent duplicate active/paused listings for the exact same unit/room
CREATE UNIQUE INDEX uq_active_unit_listing
  ON listings (unit_id)
  WHERE room_id IS NULL AND status IN ('pending_verification', 'active_verified', 'stale_warning', 'auto_paused', 'reserved');

CREATE UNIQUE INDEX uq_active_room_listing
  ON listings (room_id)
  WHERE room_id IS NOT NULL AND status IN ('pending_verification', 'active_verified', 'stale_warning', 'auto_paused', 'reserved');

CREATE INDEX idx_listings_active_feed
  ON listings (status, rent_monthly_paise, freshness_score DESC)
  WHERE status = 'active_verified';

CREATE INDEX idx_listings_property ON listings (property_id);
CREATE INDEX idx_listings_tenant_pref_gin ON listings USING GIN (tenant_pref);

-- -----------------------------------------------------------------------------
-- 3. MEDIA ASSETS & PERCEPTUAL DUPLICATE DETECTION
-- -----------------------------------------------------------------------------
CREATE TABLE media_assets (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id          UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  uploader_id         UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  kind                media_kind_t NOT NULL,
  r2_key_original     TEXT NOT NULL,
  r2_key_watermarked  TEXT,
  variants            JSONB NOT NULL DEFAULT '{}'::jsonb, -- {thumb_320, card_720, full_1440, hls}
  blurhash            TEXT,
  phash_64            BIGINT,                   -- perceptual hash for fraud/dup detection
  duration_sec        SMALLINT,                 -- for short walkthrough videos (<= 90s)
  room_tag            TEXT,                     -- bedroom, bathroom, kitchen, balcony, exterior
  capture_source      capture_source_t NOT NULL DEFAULT 'live_camera',
  exif_geom           GEOGRAPHY(POINT, 4326),
  exif_distance_m     INTEGER,                  -- distance between capture GPS & property GPS
  exif_captured_at    TIMESTAMPTZ,
  moderation_status   TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  sort_order          SMALLINT NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_media_listing_sort ON media_assets (listing_id, sort_order);
CREATE INDEX idx_media_phash ON media_assets (phash_64) WHERE phash_64 IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 4. VISIT CAPTAINS, VISITS & REAL-TIME DISPATCH
-- -----------------------------------------------------------------------------
CREATE TABLE captains (
  user_id             UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  is_online           BOOLEAN NOT NULL DEFAULT FALSE,
  vehicle_type        TEXT NOT NULL DEFAULT 'two_wheeler',
  service_city        TEXT NOT NULL,
  current_geom        GEOGRAPHY(POINT, 4326),
  current_h3_res9     BIGINT,
  rating              NUMERIC(3,2) NOT NULL DEFAULT 5.00,
  acceptance_rate_pct SMALLINT NOT NULL DEFAULT 100,
  completed_visits    INTEGER NOT NULL DEFAULT 0,
  bg_check_verified   BOOLEAN NOT NULL DEFAULT FALSE,
  last_ping_at        TIMESTAMPTZ,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_captains_online_h3 ON captains (service_city, current_h3_res9) WHERE is_online = TRUE;
CREATE INDEX idx_captains_geom ON captains USING GIST (current_geom) WHERE is_online = TRUE;

CREATE TABLE visit_requests (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id          UUID NOT NULL REFERENCES listings(id) ON DELETE RESTRICT,
  seeker_id           UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  mode                visit_mode_t NOT NULL,
  status              visit_status_t NOT NULL DEFAULT 'requested',
  scheduled_start     TIMESTAMPTZ NOT NULL,
  scheduled_end       TIMESTAMPTZ NOT NULL,
  entry_otp_hash      TEXT,                     -- bcrypt/argon2 hash of 4-digit check-in OTP
  owner_confirm_token TEXT UNIQUE,              -- signed token for 1-tap WhatsApp confirmation
  owner_responded_at  TIMESTAMPTZ,
  checkin_at          TIMESTAMPTZ,
  checkin_geom        GEOGRAPHY(POINT, 4326),
  checkin_distance_m  INTEGER,
  accuracy_rating     SMALLINT CHECK (accuracy_rating BETWEEN 1 AND 5),
  feedback_notes      TEXT,
  cancel_reason       TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_visits_listing_time ON visit_requests (listing_id, scheduled_start DESC);
CREATE INDEX idx_visits_seeker ON visit_requests (seeker_id, created_at DESC);
CREATE INDEX idx_visits_status ON visit_requests (status, scheduled_start);

CREATE TABLE dispatch_assignments (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_request_id    UUID NOT NULL REFERENCES visit_requests(id) ON DELETE CASCADE,
  captain_id          UUID NOT NULL REFERENCES captains(user_id) ON DELETE RESTRICT,
  status              dispatch_status_t NOT NULL DEFAULT 'offered',
  offered_fee_paise   BIGINT NOT NULL CHECK (offered_fee_paise >= 0),
  close_bonus_paise   BIGINT NOT NULL DEFAULT 0 CHECK (close_bonus_paise >= 0),
  eta_minutes         SMALLINT,
  offered_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at          TIMESTAMPTZ NOT NULL,
  responded_at        TIMESTAMPTZ
);
CREATE INDEX idx_dispatch_visit ON dispatch_assignments (visit_request_id, status);
CREATE INDEX idx_dispatch_captain ON dispatch_assignments (captain_id, status, offered_at DESC);

-- -----------------------------------------------------------------------------
-- 5. OFFERS, ESCROW BOOKINGS, AGREEMENTS & DOUBLE-ENTRY LEDGER
-- -----------------------------------------------------------------------------
CREATE TABLE offers (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id            UUID NOT NULL REFERENCES listings(id) ON DELETE RESTRICT,
  seeker_id             UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  landlord_id           UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  visit_request_id      UUID REFERENCES visit_requests(id) ON DELETE SET NULL,
  closing_captain_id    UUID REFERENCES captains(user_id) ON DELETE SET NULL,

  agreed_rent_paise     BIGINT NOT NULL CHECK (agreed_rent_paise > 0),
  agreed_deposit_paise  BIGINT NOT NULL CHECK (agreed_deposit_paise >= 0),
  agreed_maint_paise    BIGINT NOT NULL DEFAULT 0 CHECK (agreed_maint_paise >= 0),
  token_paise           BIGINT NOT NULL CHECK (token_paise > 0),
  platform_fee_paise    BIGINT NOT NULL CHECK (platform_fee_paise >= 0),
  gst_paise             BIGINT NOT NULL CHECK (gst_paise >= 0), -- 18% GST on platform fee
  move_in_date          DATE NOT NULL,
  lock_in_months        SMALLINT NOT NULL DEFAULT 0 CHECK (lock_in_months BETWEEN 0 AND 36),

  status                offer_status_t NOT NULL DEFAULT 'draft',
  hold_expires_at       TIMESTAMPTZ,
  move_in_otp_hash      TEXT,
  move_in_confirmed_at  TIMESTAMPTZ,
  pg_order_id           TEXT UNIQUE,
  pg_payment_id         TEXT,
  idempotency_key       TEXT NOT NULL UNIQUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_offers_listing_status ON offers (listing_id, status);
CREATE UNIQUE INDEX uq_active_escrow_offer
  ON offers (listing_id)
  WHERE status IN ('token_paid_escrow', 'kyc_and_esign', 'move_in_verified');
CREATE INDEX idx_offers_seeker ON offers (seeker_id, created_at DESC);
CREATE INDEX idx_offers_landlord ON offers (landlord_id, created_at DESC);

CREATE TABLE agreements (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id            UUID NOT NULL UNIQUE REFERENCES offers(id) ON DELETE RESTRICT,
  provider            TEXT NOT NULL,              -- leegality | digio
  provider_doc_id     TEXT UNIQUE,
  estamp_ref          TEXT,
  estamp_state        TEXT,
  signed_pdf_r2_key   TEXT,
  signed_pdf_sha256   TEXT,
  police_verif_status TEXT NOT NULL DEFAULT 'not_started', -- not_started | packet_ready | submitted | verified
  police_receipt_key  TEXT,
  status              agreement_status_t NOT NULL DEFAULT 'drafting',
  signed_at           TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- STRICT APPEND-ONLY DOUBLE-ENTRY LEDGER
-- For every txn_group_id: SUM(debit) MUST EQUAL SUM(credit).
CREATE TABLE ledger_entries (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  txn_group_id        UUID NOT NULL,
  offer_id            UUID REFERENCES offers(id) ON DELETE RESTRICT,
  account_code        TEXT NOT NULL,              -- e.g., 'escrow:offer:<uuid>', 'landlord:<uuid>', 'platform:fee_rev', 'tax:gst_payable', 'captain:<uuid>'
  direction           ledger_direction_t NOT NULL,
  amount_paise        BIGINT NOT NULL CHECK (amount_paise > 0),
  currency            CHAR(3) NOT NULL DEFAULT 'INR',
  pg_reference_id     TEXT,
  description         TEXT NOT NULL,
  idempotency_key     TEXT NOT NULL UNIQUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_ledger_txn_group ON ledger_entries (txn_group_id);
CREATE INDEX idx_ledger_account ON ledger_entries (account_code, created_at DESC);
CREATE INDEX idx_ledger_offer ON ledger_entries (offer_id) WHERE offer_id IS NOT NULL;

CREATE TABLE invoices (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number      TEXT NOT NULL UNIQUE,       -- e.g., RL/2026-27/000142
  offer_id            UUID NOT NULL REFERENCES offers(id) ON DELETE RESTRICT,
  recipient_user_id   UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  sac_code            TEXT NOT NULL DEFAULT '997222', -- real estate agency/intermediary services
  taxable_paise       BIGINT NOT NULL CHECK (taxable_paise >= 0),
  cgst_paise          BIGINT NOT NULL DEFAULT 0 CHECK (cgst_paise >= 0),
  sgst_paise          BIGINT NOT NULL DEFAULT 0 CHECK (sgst_paise >= 0),
  igst_paise          BIGINT NOT NULL DEFAULT 0 CHECK (igst_paise >= 0),
  total_paise         BIGINT NOT NULL CHECK (total_paise >= 0),
  pdf_r2_key          TEXT,
  issued_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 6. SAVED, ALERTS, COMMS, TRUST & AUDIT
-- -----------------------------------------------------------------------------
CREATE TABLE saved_listings (
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id  UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, listing_id)
);

CREATE TABLE search_alerts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label           TEXT NOT NULL,
  area_polygon    GEOGRAPHY(POLYGON, 4326),
  filters_json    JSONB NOT NULL,
  notify_whatsapp BOOLEAN NOT NULL DEFAULT TRUE,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_alerts_polygon ON search_alerts USING GIST (area_polygon);

CREATE TABLE chat_threads (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id  UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  seeker_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  landlord_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (seeker_id <> landlord_id),
  UNIQUE (listing_id, seeker_id)
);

CREATE TABLE chat_messages (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id     UUID NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
  sender_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body          TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  was_redacted  BOOLEAN NOT NULL DEFAULT FALSE,   -- phone/email masking flag pre-booking
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_messages_thread_time ON chat_messages (thread_id, created_at DESC);

CREATE TABLE masked_call_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id      UUID REFERENCES listings(id) ON DELETE SET NULL,
  caller_id       UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  callee_id       UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  provider_call_id TEXT UNIQUE,
  duration_sec    INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL,                  -- completed | no_answer | busy | failed
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE reviews (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id        UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  author_id         UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  offer_id          UUID REFERENCES offers(id) ON DELETE SET NULL,
  rating_overall    SMALLINT NOT NULL CHECK (rating_overall BETWEEN 1 AND 5),
  rating_accuracy   SMALLINT CHECK (rating_accuracy BETWEEN 1 AND 5),
  comment           TEXT,
  is_verified_stay  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (listing_id, author_id)
);

CREATE TABLE reports_flags (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id     UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  entity_type     TEXT NOT NULL,                  -- listing | user | captain | media
  entity_id       UUID NOT NULL,
  reason          TEXT NOT NULL,                  -- fake_photos | already_rented | broker_spam | scam_attempt | unsafe
  details         TEXT,
  status          TEXT NOT NULL DEFAULT 'open',   -- open | reviewing | resolved_valid | dismissed
  resolved_by     UUID REFERENCES users(id) ON DELETE SET NULL,
  resolved_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_reports_open ON reports_flags (status, created_at) WHERE status IN ('open', 'reviewing');

CREATE TABLE audit_logs (
  id            BIGSERIAL PRIMARY KEY,
  actor_id      UUID REFERENCES users(id) ON DELETE SET NULL,
  action        TEXT NOT NULL,                    -- e.g., listing.verified, offer.refunded
  entity_type   TEXT NOT NULL,
  entity_id     UUID,
  metadata      JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address    INET,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_entity ON audit_logs (entity_type, entity_id, created_at DESC);
