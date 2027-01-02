import { randomUUID } from 'node:crypto';
import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import type {
  CreateListingWizardRequest,
  ListingSummary,
  MediaAsset,
} from '@roomrenter/contracts';
import { computeH3Indices } from '@roomrenter/geo-utils';
import type { Pool } from 'pg';
import { DatabaseService } from '../../common/database.service';

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

@Injectable()
export class InventoryStore implements OnModuleInit {
  private readonly logger = new Logger(InventoryStore.name);
  private readonly listings = new Map<string, ListingSummary>();

  constructor(private readonly db: DatabaseService) {}

  private get pool(): Pool | null {
    return this.db.pool;
  }

  private get mode(): 'postgres' | 'memory_dev' {
    return this.db.isConnected ? 'postgres' : 'memory_dev';
  }

  async onModuleInit() {
    await this.db.ensureConnected();
    if (this.mode !== 'postgres') {
      this.logger.log('InventoryStore running in clean memory_dev mode (no Neon DATABASE_URL connected).');
      return;
    }

    try {
      await this.hydrateFromPostgres();
      this.logger.log(`InventoryStore sharing Neon/PostgreSQL pool (hydrated ${this.listings.size} listings).`);
    } catch (err) {
      this.logger.warn(
        `InventoryStore hydrate warning (${err instanceof Error ? err.message : 'unknown'}).`,
      );
    }
  }

  getStorageMode(): 'postgres' | 'memory_dev' {
    return this.mode;
  }

  private async hydrateFromPostgres() {
    if (!this.pool) return;
    const res = await this.pool.query<{
      id: string;
      slug: string;
      owner_id: string;
      property_name: string;
      property_type: ListingSummary['propertyType'];
      locality: string;
      city: string;
      state: string;
      pincode: string;
      lat: number;
      lng: number;
      h3_res8: string;
      h3_res9: string;
      title: string;
      description: string | null;
      bhk_type: ListingSummary['bhkType'];
      is_private_room: boolean;
      furnishing: ListingSummary['furnishing'];
      carpet_area_sqft: number | null;
      bathrooms_count: number;
      bathroom_type: ListingSummary['bathroomType'];
      kitchen_type: ListingSummary['kitchenType'];
      parking_2w: number;
      parking_4w: number;
      has_lift: boolean;
      is_gated: boolean;
      appliances: Record<string, boolean>;
      tenant_pref: ListingSummary['tenantPref'] | string | null;
      pets_allowed: boolean;
      non_veg_allowed: boolean;
      rent_monthly_paise: string;
      deposit_paise: string;
      maintenance_paise: string;
      electricity_basis: ListingSummary['electricityBasis'];
      lock_in_months: number;
      notice_days: number;
      available_from: Date | string;
      status: ListingSummary['status'];
      verification_tier: ListingSummary['verificationTier'];
      instant_visit_ready: boolean;
      freshness_score: number;
      last_confirmed_at: Date | null;
      owner_sla_pct: number;
      created_at: Date;
    }>(`
      SELECT
        l.id, l.slug, p.owner_id, p.name AS property_name, p.property_type,
        p.locality, p.city, p.state, p.pincode,
        ST_Y(p.geom::geometry) AS lat, ST_X(p.geom::geometry) AS lng,
        p.h3_res8::text, p.h3_res9::text,
        l.title, l.description, u.bhk_type, l.is_private_room, u.furnishing,
        u.carpet_area_sqft, u.bathrooms_count, r.bathroom_type, r.kitchen_type,
        u.parking_2w, u.parking_4w, p.has_lift, p.is_gated, u.appliances,
        l.tenant_pref::text[] AS tenant_pref, l.pets_allowed, l.non_veg_allowed,
        l.rent_monthly_paise::text, l.deposit_paise::text, l.maintenance_paise::text,
        l.electricity_basis, l.lock_in_months, l.notice_days, l.available_from,
        l.status, p.verification_tier, l.instant_visit_ready,
        l.freshness_score, l.last_confirmed_at, l.owner_sla_pct, l.created_at
      FROM listings l
      JOIN properties p ON p.id = l.property_id
      JOIN units u ON u.id = l.unit_id
      LEFT JOIN rooms r ON r.id = l.room_id
      ORDER BY l.created_at DESC
    `);

    this.listings.clear();
    for (const row of res.rows) {
      const h3 = computeH3Indices(Number(row.lat), Number(row.lng));
      const availStr =
        row.available_from instanceof Date
          ? row.available_from.toISOString().slice(0, 10)
          : String(row.available_from).slice(0, 10);

      this.listings.set(row.id, {
        id: row.id,
        slug: row.slug,
        ownerId: row.owner_id,
        propertyName: row.property_name,
        propertyType: row.property_type,
        locality: row.locality,
        city: row.city,
        state: row.state,
        pincode: row.pincode,
        lat: Number(row.lat),
        lng: Number(row.lng),
        h3Res8: h3.res8Hex,
        h3Res9: h3.res9Hex,
        title: row.title,
        description: row.description,
        bhkType: row.bhk_type,
        isPrivateRoom: row.is_private_room,
        furnishing: row.furnishing,
        carpetAreaSqft: row.carpet_area_sqft,
        bathroomsCount: row.bathrooms_count,
        bathroomType: row.bathroom_type,
        kitchenType: row.kitchen_type,
        parking2w: row.parking_2w,
        parking4w: row.parking_4w,
        hasLift: row.has_lift,
        isGated: row.is_gated,
        appliances: row.appliances ?? {},
        tenantPref: (() => {
          const raw = row.tenant_pref;
          if (Array.isArray(raw)) {
            return raw.length > 0 ? raw : ['any'];
          }
          if (typeof raw === 'string') {
            const parsed = raw
              .replace(/^\{|\}$/g, '')
              .split(',')
              .map((s) => s.replace(/^"|"$/g, '').trim())
              .filter(Boolean) as ListingSummary['tenantPref'];
            return parsed.length > 0 ? parsed : ['any'];
          }
          return ['any'];
        })(),
        petsAllowed: row.pets_allowed,
        nonVegAllowed: row.non_veg_allowed,
        rentMonthlyPaise: Number(row.rent_monthly_paise),
        depositPaise: Number(row.deposit_paise),
        maintenancePaise: Number(row.maintenance_paise),
        electricityBasis: row.electricity_basis,
        lockInMonths: row.lock_in_months,
        noticeDays: row.notice_days,
        availableFrom: availStr,
        status: row.status,
        verificationTier: row.verification_tier,
        instantVisitReady: row.instant_visit_ready,
        freshnessScore: row.freshness_score,
        lastConfirmedAt: row.last_confirmed_at ? row.last_confirmed_at.toISOString() : null,
        ownerSlaPct: row.owner_sla_pct,
        media: [],
        createdAt: row.created_at.toISOString(),
      });
    }

    // Hydrate persisted listing media_assets ordered by sort_order
    const mediaRes = await this.pool.query<{
      id: string;
      listing_id: string;
      kind: MediaAsset['kind'];
      room_tag: string | null;
      capture_source: MediaAsset['captureSource'];
      moderation_status: MediaAsset['moderationStatus'];
      sort_order: number;
      sha256_hex: string | null;
      mime_type: string | null;
      size_bytes: number | null;
      public_url: string | null;
      created_at: Date;
    }>(`
      SELECT id, listing_id, kind, room_tag, capture_source, moderation_status,
             sort_order, sha256_hex, mime_type, size_bytes, public_url, created_at
      FROM media_assets
      WHERE listing_id IS NOT NULL
        AND moderation_status <> 'rejected'
      ORDER BY sort_order ASC, created_at ASC
    `);
    const apiBase = (
      process.env.API_PUBLIC_URL?.trim() ||
      process.env.RENDER_EXTERNAL_URL?.trim() ||
      `http://localhost:${process.env.PORT ?? '4000'}`
    ).replace(/\/+$/, '');
    const seenSha = new Map<string, string>();
    for (const m of mediaRes.rows) {
      const target = this.listings.get(m.listing_id);
      if (!target) continue;
      const sha = m.sha256_hex ?? '';
      const firstId = sha ? (seenSha.get(sha) ?? null) : null;
      const isDup = Boolean(firstId && firstId !== m.id);
      if (sha && !firstId) seenSha.set(sha, m.id);
      target.media.push({
        id: m.id,
        listingId: m.listing_id,
        kind: m.kind,
        mimeType: m.mime_type ?? 'image/jpeg',
        sizeBytes: m.size_bytes ?? 0,
        url: m.public_url ?? `${apiBase}/api/v1/media/file/${m.id}`,
        roomTag: m.room_tag,
        captureSource: m.capture_source,
        sha256: sha,
        duplicateWarning: isDup,
        duplicateOfId: isDup ? firstId : null,
        moderationStatus: m.moderation_status,
        sortOrder: m.sort_order,
        createdAt: m.created_at.toISOString(),
      });
    }
  }

  async createFromWizard(
    ownerId: string,
    input: CreateListingWizardRequest,
    attachedMedia: MediaAsset[],
    listingId = randomUUID(),
  ): Promise<ListingSummary> {
    const h3 = computeH3Indices(input.lat, input.lng);
    const shortId = listingId.slice(0, 6);
    const slug = `${slugify(input.bhkType)}-${slugify(input.locality)}-${shortId}`;
    const isPrivateRoom = input.bhkType === 'private_room';
    const initialStatus: ListingSummary['status'] = input.submitImmediately
      ? 'pending_verification'
      : 'draft';
    const nowIso = new Date().toISOString();

    if (this.mode === 'postgres' && this.pool) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        const propRes = await client.query<{ id: string }>(
          `INSERT INTO properties (
            owner_id, property_type, name, address_line_1, locality, city, state, pincode,
            geom, h3_res8, h3_res9, total_floors, has_lift, is_gated, power_backup, water_supply
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8,
            ST_SetSRID(ST_MakePoint($9, $10), 4326)::geography, $11::bigint, $12::bigint,
            $13, $14, $15, $16, $17
          ) RETURNING id`,
          [
            ownerId,
            input.propertyType,
            input.propertyName,
            input.addressLine1,
            input.locality,
            input.city,
            input.state,
            input.pincode,
            input.lng,
            input.lat,
            h3.res8Int64,
            h3.res9Int64,
            input.totalFloors,
            input.hasLift,
            input.isGated,
            input.powerBackup,
            input.waterSupply,
          ],
        );
        const propertyId = propRes.rows[0]!.id;

        const unitRes = await client.query<{ id: string }>(
          `INSERT INTO units (
            property_id, unit_label, floor_number, bhk_type, furnishing,
            carpet_area_sqft, bathrooms_count, balconies_count, parking_2w, parking_4w, appliances
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)
          RETURNING id`,
          [
            propertyId,
            input.unitLabel,
            input.floorNumber,
            input.bhkType,
            input.furnishing,
            input.carpetAreaSqft ?? null,
            input.bathroomsCount,
            input.balconiesCount,
            input.parking2w,
            input.parking4w,
            JSON.stringify(input.appliances ?? {}),
          ],
        );
        const unitId = unitRes.rows[0]!.id;

        let roomId: string | null = null;
        if (isPrivateRoom) {
          const roomRes = await client.query<{ id: string }>(
            `INSERT INTO rooms (unit_id, room_label, area_sqft, bathroom_type, kitchen_type, furnishing)
             VALUES ($1,$2,$3,$4,$5,$6)
             RETURNING id`,
            [
              unitId,
              input.roomLabel ?? 'Private Room',
              input.carpetAreaSqft ?? null,
              input.bathroomType,
              input.kitchenType,
              input.furnishing,
            ],
          );
          roomId = roomRes.rows[0]!.id;
        }

        await client.query(
          `INSERT INTO listings (
            id, property_id, unit_id, room_id, slug, title, description, tenant_pref,
            pets_allowed, non_veg_allowed, rent_monthly_paise, deposit_paise, maintenance_paise,
            electricity_basis, lock_in_months, notice_days, available_from, status,
            instant_visit_ready, freshness_score, last_confirmed_at, owner_sla_pct
          ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8::tenant_pref_t[],
            $9,$10,$11,$12,$13,
            $14,$15,$16,$17::date,$18,
            $19,100,NOW(),100
          )`,
          [
            listingId,
            propertyId,
            unitId,
            roomId,
            slug,
            input.title,
            input.description ?? null,
            input.tenantPref,
            input.petsAllowed,
            input.nonVegAllowed,
            input.rentMonthlyPaise,
            input.depositPaise,
            input.maintenancePaise,
            input.electricityBasis,
            input.lockInMonths,
            input.noticeDays,
            input.availableFrom,
            initialStatus,
            input.instantVisitReady,
          ],
        );

        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    const listing: ListingSummary = {
      id: listingId,
      slug,
      ownerId,
      propertyName: input.propertyName,
      propertyType: input.propertyType,
      locality: input.locality,
      city: input.city,
      state: input.state,
      pincode: input.pincode,
      lat: input.lat,
      lng: input.lng,
      h3Res8: h3.res8Hex,
      h3Res9: h3.res9Hex,
      title: input.title,
      description: input.description ?? null,
      bhkType: input.bhkType,
      isPrivateRoom,
      furnishing: input.furnishing,
      carpetAreaSqft: input.carpetAreaSqft ?? null,
      bathroomsCount: input.bathroomsCount,
      bathroomType: isPrivateRoom ? input.bathroomType : null,
      kitchenType: isPrivateRoom ? input.kitchenType : null,
      parking2w: input.parking2w,
      parking4w: input.parking4w,
      hasLift: input.hasLift,
      isGated: input.isGated,
      appliances: input.appliances,
      tenantPref: input.tenantPref,
      petsAllowed: input.petsAllowed,
      nonVegAllowed: input.nonVegAllowed,
      rentMonthlyPaise: input.rentMonthlyPaise,
      depositPaise: input.depositPaise,
      maintenancePaise: input.maintenancePaise,
      electricityBasis: input.electricityBasis,
      lockInMonths: input.lockInMonths,
      noticeDays: input.noticeDays,
      availableFrom: input.availableFrom,
      status: initialStatus,
      verificationTier: 'unverified',
      instantVisitReady: input.instantVisitReady,
      freshnessScore: 100,
      lastConfirmedAt: nowIso,
      ownerSlaPct: 100,
      media: attachedMedia,
      createdAt: nowIso,
    };
    this.listings.set(listingId, listing);
    return listing;
  }

  listByOwner(ownerId: string, isAdmin: boolean): ListingSummary[] {
    const all = Array.from(this.listings.values());
    const filtered = isAdmin ? all : all.filter((l) => l.ownerId === ownerId);
    return filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  listPublicActive(): ListingSummary[] {
    return Array.from(this.listings.values())
      .filter((l) => l.status === 'active_verified' || l.status === 'stale_warning')
      .sort((a, b) => b.freshnessScore - a.freshnessScore);
  }

  findByIdOrSlug(idOrSlug: string): ListingSummary {
    const byId = this.listings.get(idOrSlug);
    if (byId) return byId;
    for (const l of this.listings.values()) {
      if (l.slug === idOrSlug) return l;
    }
    throw new NotFoundException({ code: 'LISTING_NOT_FOUND', message: 'Listing not found' });
  }

  private assertOwnerOrAdmin(listing: ListingSummary, userId: string, isAdmin: boolean) {
    if (!isAdmin && listing.ownerId !== userId) {
      throw new ForbiddenException({
        code: 'LISTING_FORBIDDEN',
        message: 'You can only manage your own listings',
      });
    }
  }

  async confirmAvailability(id: string, userId: string, isAdmin: boolean): Promise<ListingSummary> {
    const listing = this.findByIdOrSlug(id);
    this.assertOwnerOrAdmin(listing, userId, isAdmin);
    if (listing.status === 'rejected' && !isAdmin) {
      throw new ForbiddenException({
        code: 'LISTING_REJECTED',
        message: 'Rejected listings must be reviewed by an admin before reactivation.',
      });
    }
    if (listing.status === 'reserved') {
      throw new ForbiddenException({
        code: 'LISTING_RESERVED',
        message: 'Cannot confirm availability while a booking hold is active on this listing.',
      });
    }
    if (
      !isAdmin &&
      listing.status !== 'active_verified' &&
      listing.status !== 'stale_warning' &&
      listing.status !== 'auto_paused'
    ) {
      throw new ForbiddenException({
        code: 'INVALID_STATUS_FOR_CONFIRMATION',
        message: 'Only active or auto-paused listings can be confirmed as available.',
      });
    }
    const nextStatus: ListingSummary['status'] =
      listing.status === 'stale_warning' || listing.status === 'auto_paused'
        ? 'active_verified'
        : listing.status;
    if (this.pool) {
      await this.pool.query(
        `UPDATE listings SET freshness_score = 100, last_confirmed_at = NOW(), status = $2${
          nextStatus === 'active_verified' ? ', reserved_until = NULL' : ''
        } WHERE id = $1`,
        [listing.id, nextStatus],
      );
    }
    listing.freshnessScore = 100;
    listing.lastConfirmedAt = new Date().toISOString();
    listing.status = nextStatus;
    return listing;
  }

  async updateStatus(
    id: string,
    nextStatus: ListingSummary['status'],
    userId: string,
    isAdmin: boolean,
  ): Promise<ListingSummary> {
    const listing = this.findByIdOrSlug(id);
    this.assertOwnerOrAdmin(listing, userId, isAdmin);
    if (!isAdmin && listing.status === 'reserved') {
      throw new ForbiddenException({
        code: 'LISTING_RESERVED',
        message: 'Listing has an active reservation hold and cannot be changed right now.',
      });
    }
    if (!isAdmin) {
      const allowedOwnerTargets: Record<ListingSummary['status'], readonly ListingSummary['status'][]> = {
        draft: ['pending_verification', 'delisted'],
        pending_verification: ['delisted'],
        rejected: ['pending_verification', 'delisted'],
        delisted: [],
        reserved: [],
        active_verified: ['active_verified', 'occupied', 'auto_paused', 'delisted'],
        stale_warning: ['active_verified', 'occupied', 'auto_paused', 'delisted'],
        auto_paused: ['active_verified', 'occupied', 'auto_paused', 'delisted'],
        occupied: ['active_verified', 'occupied', 'auto_paused', 'delisted'],
      };
      const allowed = allowedOwnerTargets[listing.status] ?? [];
      if (!allowed.includes(nextStatus)) {
        throw new ForbiddenException({
          code: 'MODERATION_REQUIRED',
          message:
            listing.status === 'delisted'
              ? 'Delisted properties require admin review before changing status.'
              : 'This status transition is not permitted without admin review.',
        });
      }
    }
    const nextFreshness = nextStatus === 'active_verified' ? 100 : listing.freshnessScore;
    if (this.pool) {
      await this.pool.query(
        `UPDATE listings SET status = $2, freshness_score = $3${
          nextStatus === 'active_verified' ? ', last_confirmed_at = NOW(), reserved_until = NULL' : ''
        } WHERE id = $1`,
        [listing.id, nextStatus, nextFreshness],
      );
    }
    listing.status = nextStatus;
    listing.freshnessScore = nextFreshness;
    if (nextStatus === 'active_verified') {
      listing.lastConfirmedAt = new Date().toISOString();
    }
    return listing;
  }

  async approve(id: string): Promise<ListingSummary> {
    const listing = this.findByIdOrSlug(id);
    if (this.pool) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `UPDATE listings SET status = 'active_verified', freshness_score = 100, last_confirmed_at = NOW(), reserved_until = NULL WHERE id = $1`,
          [listing.id],
        );
        await client.query(
          `UPDATE properties p SET verification_tier = 'doc_verified', verified_at = NOW()
           FROM listings l WHERE l.id = $1 AND l.property_id = p.id AND p.verification_tier = 'unverified'`,
          [listing.id],
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    }
    listing.status = 'active_verified';
    if (listing.verificationTier === 'unverified') {
      listing.verificationTier = 'doc_verified';
    }
    listing.freshnessScore = 100;
    listing.lastConfirmedAt = new Date().toISOString();
    return listing;
  }
}
