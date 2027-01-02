import { randomInt, randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import type {
  CaptainProfile,
  CheckinVisitRequest,
  CompleteVisitRequest,
  CreateVisitRequest,
  DispatchAssignment,
  VisitSummary,
} from '@roomrenter/contracts';
import {
  computeH3Indices,
  getDispatchRingCells,
  haversineMeters,
} from '@roomrenter/geo-utils';
import { DatabaseService } from '../../common/database.service';
import { AuthStore } from '../auth/auth.store';
import { hmacOtpHex, safeCompareHex } from '../auth/token.util';
import { InventoryStore } from '../inventory/inventory.store';

interface InternalVisit {
  id: string;
  listingId: string;
  listingSlug: string;
  listingTitle: string;
  propertyName: string;
  locality: string;
  propertyLat: number;
  propertyLng: number;
  rentMonthlyPaise: number;
  isPrivateRoom: boolean;
  seekerId: string;
  seekerName: string;
  landlordId: string;
  mode: VisitSummary['mode'];
  status: VisitSummary['status'];
  scheduledStart: string;
  scheduledEnd: string;
  entryOtpPlain: string | null; // Kept only in runtime memory — never stored plaintext in Postgres
  entryOtpHash: string;
  assignedCaptainId: string | null;
  activeDispatchId: string | null;
  triedCaptainIds: Set<string>;
  checkinAt: string | null;
  checkinDistanceMeters: number | null;
  accuracyRating: number | null;
  feedbackNotes: string | null;
  ownerRespondedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class VisitsService implements OnModuleInit {
  private readonly logger = new Logger(VisitsService.name);
  private readonly emitter = new EventEmitter();
  private readonly captains = new Map<string, CaptainProfile>();
  private readonly visits = new Map<string, InternalVisit>();
  private readonly dispatches = new Map<string, DispatchAssignment>();
  private readonly otpAttempts = new Map<string, number>();
  private readonly maxOtpAttempts = 5;
  private dispatchExpiryTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly inventory: InventoryStore,
    private readonly authStore: AuthStore,
    private readonly db: DatabaseService,
  ) {
    this.emitter.setMaxListeners(100);
  }

  async onModuleInit() {
    this.dispatchExpiryTimer = setInterval(() => {
      void this.expireStaleDispatches().catch(() => undefined);
    }, 15_000);
    this.dispatchExpiryTimer.unref();

    await this.db.ensureConnected();
    if (!this.db.isConnected) return;

    try {
      await this.hydrateFromPostgres();
      this.logger.log(
        `VisitsService sharing Neon/PostgreSQL pool (hydrated ${this.captains.size} captains, ${this.visits.size} visits, ${this.dispatches.size} dispatches).`,
      );
    } catch (err) {
      this.logger.warn(
        `VisitsService hydrate warning: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  onModuleDestroy() {
    if (this.dispatchExpiryTimer) {
      clearInterval(this.dispatchExpiryTimer);
      this.dispatchExpiryTimer = null;
    }
  }

  private async expireStaleDispatches(): Promise<void> {
    const nowMs = Date.now();
    for (const d of this.dispatches.values()) {
      if (d.status !== 'offered' || !d.expiresAt) continue;
      if (new Date(d.expiresAt).getTime() > nowMs) continue;
      let wonExpiry = true;
      if (this.db.isConnected) {
        const expRes = await this.db.query(
          `UPDATE dispatch_assignments SET status = 'expired' WHERE id = $1 AND status = 'offered'`,
          [d.id],
        );
        wonExpiry = Boolean(expRes.rowCount && expRes.rowCount > 0);
      }
      if (wonExpiry) {
        d.status = 'expired';
        const visit = this.visits.get(d.visitRequestId);
        if (visit && visit.status === 'owner_confirmed') {
          visit.activeDispatchId = null;
          await this.dispatchNextCaptain(visit);
          this.emitVisitUpdate(visit);
        }
      }
    }
  }

  private async hydrateFromPostgres() {
    const capRes = await this.db.query<{
      user_id: string;
      full_name: string;
      is_online: boolean;
      service_city: string;
      lat: number | null;
      lng: number | null;
      rating: string;
      acceptance_rate_pct: number;
      completed_visits: number;
      bg_check_verified: boolean;
      earnings_today_paise: string;
    }>(`
      SELECT
        c.user_id, u.full_name, c.is_online, c.service_city,
        ST_Y(c.current_geom::geometry) AS lat,
        ST_X(c.current_geom::geometry) AS lng,
        c.rating::text, c.acceptance_rate_pct, c.completed_visits, c.bg_check_verified,
        COALESCE((
          SELECT SUM(da.offered_fee_paise)
          FROM dispatch_assignments da
          WHERE da.captain_id = c.user_id
            AND da.status = 'completed'
            AND da.responded_at >= date_trunc('day', NOW())
        ), 0)::text AS earnings_today_paise
      FROM captains c
      JOIN users u ON u.id = c.user_id
    `);

    this.captains.clear();
    for (const c of capRes.rows) {
      const lat = c.lat ?? 22.7196;
      const lng = c.lng ?? 75.8577;
      this.captains.set(c.user_id, {
        userId: c.user_id,
        fullName: c.full_name,
        isOnline: c.is_online,
        serviceCity: c.service_city,
        lat: Number(lat),
        lng: Number(lng),
        h3Res9: computeH3Indices(Number(lat), Number(lng)).res9Hex,
        rating: Number(c.rating),
        acceptanceRatePct: c.acceptance_rate_pct,
        completedVisits: c.completed_visits,
        earningsTodayPaise: Number(c.earnings_today_paise),
        bgCheckVerified: c.bg_check_verified,
      });
    }

    const vRes = await this.db.query<{
      id: string;
      listing_id: string;
      listing_slug: string;
      listing_title: string;
      property_name: string;
      locality: string;
      property_lat: number;
      property_lng: number;
      rent_monthly_paise: string;
      is_private_room: boolean;
      seeker_id: string;
      seeker_name: string;
      landlord_id: string;
      mode: VisitSummary['mode'];
      status: VisitSummary['status'];
      scheduled_start: Date;
      scheduled_end: Date;
      entry_otp_hash: string | null;
      owner_responded_at: Date | null;
      checkin_at: Date | null;
      checkin_distance_m: number | null;
      accuracy_rating: number | null;
      feedback_notes: string | null;
      created_at: Date;
      updated_at: Date;
    }>(`
      SELECT
        v.id, v.listing_id, l.slug AS listing_slug, l.title AS listing_title,
        p.name AS property_name, p.locality,
        ST_Y(p.geom::geometry) AS property_lat, ST_X(p.geom::geometry) AS property_lng,
        l.rent_monthly_paise::text, l.is_private_room,
        v.seeker_id, s.full_name AS seeker_name, p.owner_id AS landlord_id,
        v.mode, v.status, v.scheduled_start, v.scheduled_end, v.entry_otp_hash,
        v.owner_responded_at, v.checkin_at, v.checkin_distance_m,
        v.accuracy_rating, v.feedback_notes, v.created_at, v.updated_at
      FROM visit_requests v
      JOIN listings l ON l.id = v.listing_id
      JOIN properties p ON p.id = l.property_id
      JOIN users s ON s.id = v.seeker_id
      ORDER BY v.created_at DESC
    `);

    this.visits.clear();
    for (const v of vRes.rows) {
      this.visits.set(v.id, {
        id: v.id,
        listingId: v.listing_id,
        listingSlug: v.listing_slug,
        listingTitle: v.listing_title,
        propertyName: v.property_name,
        locality: v.locality,
        propertyLat: Number(v.property_lat),
        propertyLng: Number(v.property_lng),
        rentMonthlyPaise: Number(v.rent_monthly_paise),
        isPrivateRoom: v.is_private_room,
        seekerId: v.seeker_id,
        seekerName: v.seeker_name,
        landlordId: v.landlord_id,
        mode: v.mode,
        status: v.status,
        scheduledStart: v.scheduled_start.toISOString(),
        scheduledEnd: v.scheduled_end.toISOString(),
        entryOtpPlain: null,
        entryOtpHash: v.entry_otp_hash ?? '',
        assignedCaptainId: null,
        activeDispatchId: null,
        triedCaptainIds: new Set<string>(),
        checkinAt: v.checkin_at ? v.checkin_at.toISOString() : null,
        checkinDistanceMeters: v.checkin_distance_m,
        accuracyRating: v.accuracy_rating,
        feedbackNotes: v.feedback_notes,
        ownerRespondedAt: v.owner_responded_at ? v.owner_responded_at.toISOString() : null,
        createdAt: v.created_at.toISOString(),
        updatedAt: v.updated_at.toISOString(),
      });
    }

    const dRes = await this.db.query<{
      id: string;
      visit_request_id: string;
      captain_id: string;
      captain_name: string;
      status: DispatchAssignment['status'];
      offered_fee_paise: string;
      close_bonus_paise: string;
      eta_minutes: number | null;
      offered_at: Date;
      expires_at: Date;
      responded_at: Date | null;
    }>(`
      SELECT
        da.id, da.visit_request_id, da.captain_id, u.full_name AS captain_name,
        da.status, da.offered_fee_paise::text, da.close_bonus_paise::text,
        da.eta_minutes, da.offered_at, da.expires_at, da.responded_at
      FROM dispatch_assignments da
      JOIN users u ON u.id = da.captain_id
      ORDER BY da.offered_at ASC
    `);

    this.dispatches.clear();
    for (const d of dRes.rows) {
      const visit = this.visits.get(d.visit_request_id);
      const cap = this.captains.get(d.captain_id);
      const distanceMeters =
        visit && cap
          ? haversineMeters({ lat: cap.lat, lng: cap.lng }, { lat: visit.propertyLat, lng: visit.propertyLng })
          : 0;

      this.dispatches.set(d.id, {
        id: d.id,
        visitRequestId: d.visit_request_id,
        captainId: d.captain_id,
        captainName: d.captain_name,
        status: d.status,
        offeredFeePaise: Number(d.offered_fee_paise),
        closeBonusPaise: Number(d.close_bonus_paise),
        etaMinutes: d.eta_minutes ?? 5,
        distanceMeters,
        offeredAt: d.offered_at.toISOString(),
        expiresAt: d.expires_at.toISOString(),
        respondedAt: d.responded_at ? d.responded_at.toISOString() : null,
      });

      if (visit) {
        visit.triedCaptainIds.add(d.captain_id);
        if (d.status === 'accepted' || d.status === 'completed') {
          visit.assignedCaptainId = d.captain_id;
          visit.activeDispatchId = d.id;
        } else if (d.status === 'offered') {
          visit.activeDispatchId = d.id;
        }
      }
    }
  }

  subscribeVisit(visitId: string, listener: (summary: VisitSummary) => void): () => void {
    const channel = `visit:${visitId}`;
    this.emitter.on(channel, listener);
    return () => this.emitter.off(channel, listener);
  }

  private emitVisitUpdate(visit: InternalVisit) {
    // Always redact plaintext entryOtp on SSE streams (Seeker reads OTP via authenticated GET /visits/:id)
    this.emitter.emit(`visit:${visit.id}`, this.toPublic(visit, undefined));
  }

  private assertVisitParticipant(visit: InternalVisit, actorId: string, isAdmin = false) {
    if (
      !isAdmin &&
      visit.seekerId !== actorId &&
      visit.landlordId !== actorId &&
      visit.assignedCaptainId !== actorId
    ) {
      throw new ForbiddenException({
        code: 'VISIT_FORBIDDEN',
        message: 'You are not authorized to access or update this visit.',
      });
    }
  }

  private estimateEtaMinutes(meters: number): number {
    return Math.max(2, Math.ceil(meters / 360));
  }

  private toPublic(v: InternalVisit, viewerUserId?: string): VisitSummary {
    const isSeeker = viewerUserId === v.seekerId;
    const cap = v.assignedCaptainId ? this.captains.get(v.assignedCaptainId) : undefined;
    const dispatch = v.activeDispatchId ? this.dispatches.get(v.activeDispatchId) ?? null : null;

    let assignedCaptain: VisitSummary['assignedCaptain'] = null;
    if (cap) {
      const dist = haversineMeters({ lat: cap.lat, lng: cap.lng }, { lat: v.propertyLat, lng: v.propertyLng });
      assignedCaptain = {
        userId: cap.userId,
        fullName: cap.fullName,
        rating: cap.rating,
        lat: cap.lat,
        lng: cap.lng,
        distanceMeters: dist,
        etaMinutes: v.status === 'checked_in' || v.status === 'completed' ? 0 : this.estimateEtaMinutes(dist),
      };
    }

    return {
      id: v.id,
      listingId: v.listingId,
      listingSlug: v.listingSlug,
      listingTitle: v.listingTitle,
      propertyName: v.propertyName,
      locality: v.locality,
      propertyLat: v.propertyLat,
      propertyLng: v.propertyLng,
      rentMonthlyPaise: v.rentMonthlyPaise,
      seekerId: v.seekerId,
      seekerName: v.seekerName,
      landlordId: v.landlordId,
      mode: v.mode,
      status: v.status,
      scheduledStart: v.scheduledStart,
      scheduledEnd: v.scheduledEnd,
      entryOtp: isSeeker ? v.entryOtpPlain : null,
      assignedCaptain,
      activeDispatch: dispatch,
      checkinAt: v.checkinAt,
      checkinDistanceMeters: v.checkinDistanceMeters,
      accuracyRating: v.accuracyRating,
      feedbackNotes: v.feedbackNotes,
      ownerRespondedAt: v.ownerRespondedAt,
      createdAt: v.createdAt,
      updatedAt: v.updatedAt,
    };
  }

  private getInternal(id: string): InternalVisit {
    const v = this.visits.get(id);
    if (!v) throw new NotFoundException({ code: 'VISIT_NOT_FOUND', message: 'Visit request not found' });
    return v;
  }

  async createVisit(seekerId: string, input: CreateVisitRequest): Promise<VisitSummary> {
    const listing = this.inventory.findByIdOrSlug(input.listingId);
    if (seekerId === listing.ownerId) {
      throw new BadRequestException({
        code: 'CANNOT_VISIT_OWN_LISTING',
        message: 'Property owners cannot request a visit on their own listing.',
      });
    }
    const activeVisits = Array.from(this.visits.values()).filter(
      (v) =>
        v.seekerId === seekerId &&
        (v.status === 'requested' ||
          v.status === 'owner_confirmed' ||
          v.status === 'captain_dispatched' ||
          v.status === 'en_route' ||
          v.status === 'checked_in'),
    ).length;
    if (activeVisits >= 3) {
      throw new BadRequestException({
        code: 'ACTIVE_VISIT_LIMIT',
        message:
          'You already have 3 active scheduled visits. Complete or cancel one before requesting another.',
      });
    }
    if (listing.status !== 'active_verified' && listing.status !== 'stale_warning') {
      throw new BadRequestException({
        code: 'LISTING_UNAVAILABLE',
        message: `Listing is currently "${listing.status}" and not open for visits.`,
      });
    }

    const seeker = await this.authStore.findById(seekerId);
    const id = randomUUID();
    const otpPlain = String(randomInt(1000, 10000));
    const otpHash = hmacOtpHex(otpPlain, `visit:${id}`);
    const start = input.scheduledStart ? new Date(input.scheduledStart) : new Date(Date.now() + 25 * 60000);
    if (!Number.isFinite(start.getTime())) {
      throw new BadRequestException({
        code: 'INVALID_SCHEDULED_START',
        message: 'Preferred visit time must be a valid ISO date/time.',
      });
    }
    const end = new Date(start.getTime() + 45 * 60000);
    const nowIso = new Date().toISOString();

    if (this.db.isConnected) {
      await this.db.query(
        `INSERT INTO visit_requests (
          id, listing_id, seeker_id, mode, status, scheduled_start, scheduled_end, entry_otp_hash
        ) VALUES ($1, $2, $3, $4, 'requested', $5, $6, $7)`,
        [id, listing.id, seekerId, input.mode, start.toISOString(), end.toISOString(), otpHash],
      );
    }

    const visit: InternalVisit = {
      id,
      listingId: listing.id,
      listingSlug: listing.slug,
      listingTitle: listing.title,
      propertyName: listing.propertyName,
      locality: listing.locality,
      propertyLat: listing.lat,
      propertyLng: listing.lng,
      rentMonthlyPaise: listing.rentMonthlyPaise,
      isPrivateRoom: listing.isPrivateRoom,
      seekerId,
      seekerName: seeker?.fullName ?? 'Seeker',
      landlordId: listing.ownerId,
      mode: input.mode,
      status: 'requested',
      scheduledStart: start.toISOString(),
      scheduledEnd: end.toISOString(),
      entryOtpPlain: otpPlain,
      entryOtpHash: otpHash,
      assignedCaptainId: null,
      activeDispatchId: null,
      triedCaptainIds: new Set<string>(),
      checkinAt: null,
      checkinDistanceMeters: null,
      accuracyRating: null,
      feedbackNotes: null,
      ownerRespondedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.visits.set(visit.id, visit);
    this.emitVisitUpdate(visit);
    return this.toPublic(visit, seekerId);
  }

  getVisit(visitId: string, viewerUserId: string, isAdmin = false): VisitSummary {
    const visit = this.getInternal(visitId);
    this.assertVisitParticipant(visit, viewerUserId, isAdmin);
    return this.toPublic(visit, viewerUserId);
  }

  listSeekerVisits(seekerId: string): VisitSummary[] {
    return Array.from(this.visits.values())
      .filter((v) => v.seekerId === seekerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((v) => this.toPublic(v, seekerId));
  }

  listLandlordVisits(landlordId: string, isAdmin: boolean): VisitSummary[] {
    return Array.from(this.visits.values())
      .filter((v) => isAdmin || v.landlordId === landlordId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((v) => this.toPublic(v, landlordId));
  }

  private async dispatchNextCaptain(visit: InternalVisit): Promise<DispatchAssignment | null> {
    const candidates: Array<{ captain: CaptainProfile; dist: number; score: number }> = [];
    const ringCells = new Set(getDispatchRingCells(visit.propertyLat, visit.propertyLng, 8));

    for (const cap of this.captains.values()) {
      if (!cap.isOnline || !cap.bgCheckVerified || visit.triedCaptainIds.has(cap.userId)) continue;
      const dist = haversineMeters({ lat: cap.lat, lng: cap.lng }, { lat: visit.propertyLat, lng: visit.propertyLng });
      // Filter to captains within the same metro service radius (40 km)
      if (dist > 40000) continue;
      const eta = this.estimateEtaMinutes(dist);
      const inRingBonus = ringCells.has(cap.h3Res9) ? 0.15 : 0;
      const score =
        0.5 * (1 / eta) +
        0.25 * (cap.rating / 5) +
        0.15 * (cap.acceptanceRatePct / 100) +
        inRingBonus;
      candidates.push({ captain: cap, dist, score });
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.score - a.score);

    // Ensure chosen captain still exists in Postgres (auto-prune stale cached entries)
    let chosen = candidates[0]!;
    if (this.db.isConnected) {
      let validCandidate: { captain: CaptainProfile; dist: number; score: number } | null = null;
      for (const cand of candidates) {
        const exists = await this.db.query(
          `SELECT 1 FROM captains WHERE user_id = $1`,
          [cand.captain.userId],
        );
        if (exists.rowCount && exists.rowCount > 0) {
          validCandidate = cand;
          break;
        }
        this.captains.delete(cand.captain.userId);
      }
      if (!validCandidate) return null;
      chosen = validCandidate;
    }

    visit.triedCaptainIds.add(chosen.captain.userId);

    const assignmentId = randomUUID();
    const offeredFeePaise = visit.mode === 'instant_captain' ? 15000 : 12000;
    const closeBonusPaise = visit.isPrivateRoom ? 100000 : 350000;
    const etaMinutes = this.estimateEtaMinutes(chosen.dist);
    const offeredAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 30000).toISOString();

    if (this.db.isConnected) {
      await this.db.query(
        `UPDATE dispatch_assignments
         SET status = 'expired'
         WHERE visit_request_id = $1 AND status = 'offered' AND expires_at < NOW()`,
        [visit.id],
      );
      await this.db.query(
        `INSERT INTO dispatch_assignments (
          id, visit_request_id, captain_id, status, offered_fee_paise, close_bonus_paise,
          eta_minutes, offered_at, expires_at
        ) VALUES ($1, $2, $3, 'offered', $4, $5, $6, $7, $8)`,
        [assignmentId, visit.id, chosen.captain.userId, offeredFeePaise, closeBonusPaise, etaMinutes, offeredAt, expiresAt],
      );
    }

    const assignment: DispatchAssignment = {
      id: assignmentId,
      visitRequestId: visit.id,
      captainId: chosen.captain.userId,
      captainName: chosen.captain.fullName,
      status: 'offered',
      offeredFeePaise,
      closeBonusPaise,
      etaMinutes,
      distanceMeters: chosen.dist,
      offeredAt,
      expiresAt,
      respondedAt: null,
    };

    this.dispatches.set(assignment.id, assignment);
    visit.activeDispatchId = assignment.id;
    visit.updatedAt = offeredAt;
    return assignment;
  }

  async ownerRespond(
    visitId: string,
    actorId: string,
    action: 'confirm' | 'decline' | 'mark_rented',
    isAdminOrDev: boolean,
  ): Promise<VisitSummary> {
    const visit = this.getInternal(visitId);
    if (!isAdminOrDev && visit.landlordId !== actorId) {
      throw new ForbiddenException({ code: 'VISIT_FORBIDDEN', message: 'Only property owner can confirm' });
    }
    if (visit.status !== 'requested') {
      throw new BadRequestException({
        code: 'INVALID_VISIT_STATE',
        message: `Visit is already "${visit.status}" and cannot be confirmed or declined again.`,
      });
    }

    const nowIso = new Date().toISOString();
    const targetStatus: VisitSummary['status'] =
      action === 'decline'
        ? 'cancelled_owner'
        : action === 'mark_rented'
          ? 'timeout_unavailable'
          : 'owner_confirmed';

    if (this.db.isConnected) {
      const upd = await this.db.query<{ id: string }>(
        `UPDATE visit_requests
         SET status = $2, owner_responded_at = $3
         WHERE id = $1 AND status = 'requested'
         RETURNING id`,
        [visit.id, targetStatus, nowIso],
      );
      if (upd.rowCount === 0) {
        throw new BadRequestException({
          code: 'INVALID_VISIT_STATE',
          message: 'Visit has already been confirmed or declined.',
        });
      }
    }

    visit.ownerRespondedAt = nowIso;
    visit.updatedAt = nowIso;
    visit.status = targetStatus;

    if (action === 'decline') {
      this.emitVisitUpdate(visit);
      return this.toPublic(visit, actorId);
    }

    if (action === 'mark_rented') {
      try {
        await this.inventory.updateStatus(visit.listingId, 'occupied', visit.landlordId, true);
      } catch {
        // Ignore if already updated
      }
      this.emitVisitUpdate(visit);
      return this.toPublic(visit, actorId);
    }

    if (visit.mode === 'instant_captain' || visit.mode === 'scheduled_captain') {
      await this.dispatchNextCaptain(visit);
    }
    this.emitVisitUpdate(visit);
    return this.toPublic(visit, actorId);
  }

  async getCaptainDashboard(captainId: string) {
    let profile = this.captains.get(captainId);
    if (!profile) {
      const user = await this.authStore.findById(captainId);
      const h3 = computeH3Indices(22.7196, 75.8577);
      if (this.db.isConnected) {
        await this.db.query(
          `INSERT INTO captains (
            user_id, is_online, vehicle_type, service_city, current_geom, current_h3_res9,
            rating, acceptance_rate_pct, completed_visits, bg_check_verified, last_ping_at
          ) VALUES (
            $1, FALSE, 'two_wheeler', 'Indore',
            ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography, $4::bigint,
            5.00, 100, 0, FALSE, NOW()
          ) ON CONFLICT (user_id) DO NOTHING`,
          [captainId, 22.7196, 75.8577, h3.res9Int64],
        );
      }
      profile = {
        userId: captainId,
        fullName: user?.fullName ?? 'Visit Captain',
        isOnline: false,
        serviceCity: 'Indore',
        lat: 22.7196,
        lng: 75.8577,
        h3Res9: h3.res9Hex,
        rating: 5.0,
        acceptanceRatePct: 100,
        completedVisits: 0,
        earningsTodayPaise: 0,
        bgCheckVerified: false,
      };
      this.captains.set(captainId, profile);
    }

    const nowMs = Date.now();
    const offeredDispatches = Array.from(this.dispatches.values())
      .filter(
        (d) =>
          d.captainId === captainId &&
          d.status === 'offered' &&
          new Date(d.expiresAt).getTime() > nowMs,
      )
      .map((d) => {
        const visit = this.visits.get(d.visitRequestId);
        return visit ? { dispatch: d, visit: this.toPublic(visit, captainId) } : null;
      })
      .filter(Boolean);

    const activeJobs = Array.from(this.visits.values())
      .filter(
        (v) =>
          v.assignedCaptainId === captainId &&
          (v.status === 'captain_dispatched' || v.status === 'en_route' || v.status === 'checked_in'),
      )
      .map((v) => this.toPublic(v, captainId));

    return { profile, offeredDispatches, activeJobs };
  }

  async updateCaptainDuty(captainId: string, isOnline: boolean, lat?: number, lng?: number): Promise<CaptainProfile> {
    const dash = await this.getCaptainDashboard(captainId);
    const p = dash.profile;
    p.isOnline = isOnline;
    if (lat !== undefined && lng !== undefined) {
      p.lat = lat;
      p.lng = lng;
      p.h3Res9 = computeH3Indices(lat, lng).res9Hex;
    }
    if (this.db.isConnected) {
      const h3 = computeH3Indices(p.lat, p.lng);
      await this.db.query(
        `UPDATE captains
         SET is_online = $2,
             current_geom = ST_SetSRID(ST_MakePoint($4, $3), 4326)::geography,
             current_h3_res9 = $5::bigint,
             last_ping_at = NOW()
         WHERE user_id = $1`,
        [captainId, p.isOnline, p.lat, p.lng, h3.res9Int64],
      );
    }
    if (lat !== undefined && lng !== undefined) {
      for (const v of this.visits.values()) {
        if (
          v.assignedCaptainId === captainId &&
          (v.status === 'captain_dispatched' || v.status === 'en_route')
        ) {
          this.emitVisitUpdate(v);
        }
      }
    }
    return p;
  }

  async respondDispatch(dispatchId: string, captainId: string, accept: boolean, isDevFastTrack = false): Promise<VisitSummary> {
    const d = this.dispatches.get(dispatchId);
    if (!d) throw new NotFoundException({ code: 'DISPATCH_NOT_FOUND', message: 'Dispatch offer not found' });
    if (!isDevFastTrack && d.captainId !== captainId) {
      throw new ForbiddenException({ code: 'DISPATCH_FORBIDDEN', message: 'Not assigned to you' });
    }
    if (d.status !== 'offered') {
      throw new BadRequestException({ code: 'DISPATCH_ALREADY_HANDLED', message: 'Offer already responded' });
    }
    const visit = this.getInternal(d.visitRequestId);
    if (d.expiresAt && new Date(d.expiresAt).getTime() < Date.now()) {
      d.status = 'expired';
      let wonExpiry = true;
      if (this.db.isConnected) {
        const expRes = await this.db.query(
          `UPDATE dispatch_assignments SET status = 'expired' WHERE id = $1 AND status = 'offered'`,
          [d.id],
        );
        wonExpiry = Boolean(expRes.rowCount && expRes.rowCount > 0);
      }
      if (wonExpiry) {
        visit.activeDispatchId = null;
        await this.dispatchNextCaptain(visit);
        this.emitVisitUpdate(visit);
      }
      throw new BadRequestException({ code: 'DISPATCH_EXPIRED', message: 'Dispatch offer expired and was reassigned.' });
    }

    const nowIso = new Date().toISOString();

    if (accept) {
      if (this.db.isConnected) {
        const claimed = await this.db.withTransaction(async (client) => {
          const dUpd = await client.query<{ id: string }>(
            `UPDATE dispatch_assignments
             SET status = 'accepted', responded_at = $2
             WHERE id = $1 AND status = 'offered'
             RETURNING id`,
            [d.id, nowIso],
          );
          if (dUpd.rowCount === 0) return false;
          const vUpd = await client.query(
            `UPDATE visit_requests SET status = 'captain_dispatched' WHERE id = $1 AND status = 'owner_confirmed'`,
            [visit.id],
          );
          if (vUpd.rowCount === 0) {
            throw new BadRequestException({
              code: 'VISIT_NOT_READY',
              message: 'Visit is no longer awaiting captain dispatch.',
            });
          }
          return true;
        });
        if (!claimed) {
          throw new BadRequestException({
            code: 'DISPATCH_ALREADY_HANDLED',
            message: 'Offer already responded',
          });
        }
      }
      d.respondedAt = nowIso;
      d.status = 'accepted';
      visit.assignedCaptainId = d.captainId;
      visit.status = 'captain_dispatched';
      visit.updatedAt = nowIso;
    } else {
      if (this.db.isConnected) {
        const declined = await this.db.query<{ id: string }>(
          `UPDATE dispatch_assignments
           SET status = 'rejected', responded_at = $2
           WHERE id = $1 AND status = 'offered'
           RETURNING id`,
          [d.id, nowIso],
        );
        if (declined.rowCount === 0) {
          throw new BadRequestException({
            code: 'DISPATCH_ALREADY_HANDLED',
            message: 'Offer already responded',
          });
        }
      }
      d.respondedAt = nowIso;
      d.status = 'rejected';
      await this.dispatchNextCaptain(visit);
    }

    this.emitVisitUpdate(visit);
    return this.toPublic(visit, captainId);
  }

  async startRoute(visitId: string, actorId: string, isAdmin = false): Promise<VisitSummary> {
    const visit = this.getInternal(visitId);
    if (!isAdmin && visit.assignedCaptainId !== actorId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_CAPTAIN_ACTION',
        message: 'Only the assigned Visit Captain can start the route.',
      });
    }
    if (visit.status !== 'captain_dispatched') {
      throw new BadRequestException({ code: 'INVALID_STATE', message: 'Visit must be captain_dispatched to start route' });
    }
    visit.status = 'en_route';
    visit.updatedAt = new Date().toISOString();
    if (this.db.isConnected) {
      await this.db.query(
        `UPDATE visit_requests SET status = 'en_route' WHERE id = $1`,
        [visit.id],
      );
    }
    this.emitVisitUpdate(visit);
    return this.toPublic(visit, actorId);
  }

  async simulateCaptainStep(visitId: string, arriveNow = false): Promise<VisitSummary> {
    const visit = this.getInternal(visitId);
    if (!visit.assignedCaptainId) {
      throw new BadRequestException({ code: 'NO_CAPTAIN', message: 'No captain assigned yet' });
    }
    const cap = this.captains.get(visit.assignedCaptainId);
    if (!cap) throw new NotFoundException({ code: 'CAPTAIN_NOT_FOUND', message: 'Captain not found' });

    if (visit.status === 'captain_dispatched') {
      visit.status = 'en_route';
    }

    if (arriveNow) {
      cap.lat = visit.propertyLat + 0.0002;
      cap.lng = visit.propertyLng;
    } else {
      cap.lat = cap.lat + (visit.propertyLat - cap.lat) * 0.4;
      cap.lng = cap.lng + (visit.propertyLng - cap.lng) * 0.4;
    }
    const h3 = computeH3Indices(cap.lat, cap.lng);
    cap.h3Res9 = h3.res9Hex;
    visit.updatedAt = new Date().toISOString();

    if (this.db.isConnected) {
      await this.db.query(
        `UPDATE captains
         SET current_geom = ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography,
             current_h3_res9 = $4::bigint,
             last_ping_at = NOW()
         WHERE user_id = $1`,
        [cap.userId, cap.lat, cap.lng, h3.res9Int64],
      );
      await this.db.query(
        `UPDATE visit_requests SET status = $2 WHERE id = $1`,
        [visit.id, visit.status],
      );
    }

    this.emitVisitUpdate(visit);
    return this.toPublic(visit, visit.seekerId);
  }

  private async incrementEntryOtpAttempts(visitId: string): Promise<number> {
    if (this.db.isConnected) {
      try {
        const res = await this.db.query<{ entry_otp_attempts: number }>(
          `UPDATE visit_requests
           SET entry_otp_attempts = entry_otp_attempts + 1
           WHERE id = $1
           RETURNING entry_otp_attempts`,
          [visitId],
        );
        if (res.rows[0]) {
          const count = Number(res.rows[0].entry_otp_attempts);
          this.otpAttempts.set(visitId, count);
          return count;
        }
      } catch (err) {
        if ((err as { code?: string })?.code !== '42703') {
          this.logger.warn(`entry_otp_attempts update failed: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
    const next = (this.otpAttempts.get(visitId) ?? 0) + 1;
    this.otpAttempts.set(visitId, next);
    return next;
  }

  private async resetEntryOtpAttempts(visitId: string): Promise<void> {
    this.otpAttempts.delete(visitId);
    if (this.db.isConnected) {
      try {
        await this.db.query(
          `UPDATE visit_requests SET entry_otp_attempts = 0 WHERE id = $1`,
          [visitId],
        );
      } catch (err) {
        if ((err as { code?: string })?.code !== '42703') {
          this.logger.warn(`entry_otp_attempts reset failed: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
  }

  async checkin(visitId: string, actorId: string, input: CheckinVisitRequest, isAdmin = false): Promise<VisitSummary> {
    const visit = this.getInternal(visitId);
    this.assertVisitParticipant(visit, actorId, isAdmin);
    // Only the assigned captain, the listing owner (for scheduled_owner visits), or an admin may check in;
    // seekers know their own entry OTP and must never self-check-in.
    if (!isAdmin && actorId === visit.seekerId) {
      throw new ForbiddenException({
        code: 'SEEKER_CANNOT_SELF_CHECKIN',
        message: 'Only the Visit Captain or landlord can verify the entry OTP at the property.',
      });
    }
    if (!isAdmin && visit.mode !== 'scheduled_owner' && actorId === visit.landlordId) {
      throw new ForbiddenException({
        code: 'CAPTAIN_REQUIRED_FOR_CHECKIN',
        message: 'Captain-guided visits must be checked in by the assigned Visit Captain.',
      });
    }
    const allowedState =
      visit.mode === 'scheduled_owner'
        ? visit.status === 'owner_confirmed' || visit.status === 'en_route'
        : visit.status === 'en_route' || visit.status === 'captain_dispatched';
    if (!allowedState) {
      throw new BadRequestException({
        code: 'INVALID_CHECKIN_STATE',
        message: `Check-in is not allowed while visit status is "${visit.status}" for mode "${visit.mode}".`,
      });
    }
    const dist = haversineMeters(
      { lat: input.lat, lng: input.lng },
      { lat: visit.propertyLat, lng: visit.propertyLng },
    );

    if (visit.mode !== 'scheduled_owner' && dist > 100) {
      throw new BadRequestException({
        code: 'GEOFENCE_TOO_FAR',
        message: `You are ${dist}m away. Move within 100m of the property to check in.`,
      });
    }

    const attempts = await this.incrementEntryOtpAttempts(visit.id);
    if (attempts > this.maxOtpAttempts) {
      throw new BadRequestException({
        code: 'OTP_MAX_ATTEMPTS',
        message: 'Too many invalid OTP attempts. Ask the seeker to regenerate the entry OTP.',
      });
    }

    const candidateHash = hmacOtpHex(input.otp, `visit:${visit.id}`);
    if (!safeCompareHex(candidateHash, visit.entryOtpHash)) {
      throw new BadRequestException({
        code: 'OTP_INVALID',
        message: `Invalid 4-digit Seeker entry OTP. ${Math.max(0, this.maxOtpAttempts - attempts)} attempts remaining.`,
      });
    }
    await this.resetEntryOtpAttempts(visit.id);

    const nowIso = new Date().toISOString();
    if (this.db.isConnected) {
      await this.db.query(
        `UPDATE visit_requests
         SET status = 'checked_in',
             checkin_at = $2,
             checkin_geom = ST_SetSRID(ST_MakePoint($4, $3), 4326)::geography,
             checkin_distance_m = $5
         WHERE id = $1`,
        [visit.id, nowIso, input.lat, input.lng, dist],
      );
    }

    visit.status = 'checked_in';
    visit.checkinAt = nowIso;
    visit.checkinDistanceMeters = dist;
    visit.updatedAt = nowIso;
    this.emitVisitUpdate(visit);
    return this.toPublic(visit, actorId);
  }

  async complete(visitId: string, actorId: string, input: CompleteVisitRequest, isAdmin = false): Promise<VisitSummary> {
    const visit = this.getInternal(visitId);
    this.assertVisitParticipant(visit, actorId, isAdmin);
    if (!isAdmin && actorId !== visit.seekerId) {
      throw new ForbiddenException({
        code: 'COMPLETE_FORBIDDEN',
        message: 'Only the visitor (seeker) or an admin can complete and rate the visit.',
      });
    }
    if (visit.status !== 'checked_in') {
      throw new BadRequestException({ code: 'INVALID_STATE', message: 'Check in with OTP first.' });
    }
    const nowIso = new Date().toISOString();

    if (this.db.isConnected) {
      const transitioned = await this.db.withTransaction(async (client) => {
        const upd = await client.query<{ id: string }>(
          `UPDATE visit_requests
           SET status = 'completed', accuracy_rating = $2, feedback_notes = $3
           WHERE id = $1 AND status = 'checked_in'
           RETURNING id`,
          [visit.id, input.accuracyRating, input.feedbackNotes ?? null],
        );
        if (upd.rowCount === 0) return false;
        if (visit.assignedCaptainId) {
          await client.query(
            `UPDATE captains SET completed_visits = completed_visits + 1 WHERE user_id = $1`,
            [visit.assignedCaptainId],
          );
        }
        if (visit.activeDispatchId) {
          await client.query(
            `UPDATE dispatch_assignments SET status = 'completed', responded_at = COALESCE(responded_at, $2) WHERE id = $1`,
            [visit.activeDispatchId, nowIso],
          );
        }
        return true;
      });
      if (!transitioned) {
        return this.toPublic(visit, actorId);
      }
    }

    visit.status = 'completed';
    visit.accuracyRating = input.accuracyRating;
    visit.feedbackNotes = input.feedbackNotes ?? null;
    visit.updatedAt = nowIso;

    if (visit.assignedCaptainId) {
      const cap = this.captains.get(visit.assignedCaptainId);
      const disp = visit.activeDispatchId ? this.dispatches.get(visit.activeDispatchId) : undefined;
      if (cap) {
        cap.completedVisits += 1;
        cap.earningsTodayPaise += disp?.offeredFeePaise ?? 15000;
      }
      if (disp) disp.status = 'completed';
    }

    this.emitVisitUpdate(visit);
    if (this.db.isConnected) {
      void this.db
        .query(
          `INSERT INTO analytics_events (event_name, user_id, listing_id, locality, properties)
           VALUES ('visit_completed', $1, $2, $3, $4::jsonb)`,
          [visit.seekerId, visit.listingId, visit.locality, JSON.stringify({ accuracyRating: input.accuracyRating })],
        )
        .catch(() => undefined);
    }
    return this.toPublic(visit, actorId);
  }

  async regenerateEntryOtp(visitId: string, actorId: string, isAdmin = false): Promise<VisitSummary> {
    const visit = this.getInternal(visitId);
    if (!isAdmin && visit.seekerId !== actorId) {
      throw new ForbiddenException({
        code: 'OTP_REGENERATE_FORBIDDEN',
        message: 'Only the seeker can regenerate the visit entry OTP.',
      });
    }
    if (
      visit.status === 'completed' ||
      visit.status === 'cancelled_seeker' ||
      visit.status === 'cancelled_owner' ||
      visit.status === 'timeout_unavailable'
    ) {
      throw new BadRequestException({
        code: 'INVALID_STATE',
        message: `Cannot regenerate OTP for a visit in status "${visit.status}".`,
      });
    }

    const newOtpPlain = String(randomInt(1000, 10000));
    const newOtpHash = hmacOtpHex(newOtpPlain, `visit:${visit.id}`);
    await this.resetEntryOtpAttempts(visit.id);
    const nowIso = new Date().toISOString();

    if (this.db.isConnected) {
      await this.db.query(
        `UPDATE visit_requests SET entry_otp_hash = $2 WHERE id = $1`,
        [visit.id, newOtpHash],
      );
    }

    visit.entryOtpPlain = newOtpPlain;
    visit.entryOtpHash = newOtpHash;
    visit.updatedAt = nowIso;
    this.emitVisitUpdate(visit);
    return this.toPublic(visit, actorId);
  }
}
