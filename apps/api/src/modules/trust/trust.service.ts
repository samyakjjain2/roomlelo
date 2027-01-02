import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type {
  AdminOverviewResponse,
  AuditLogEntry,
  CreateReportRequest,
  FreshnessSweepResult,
  GeoHeatmapCell,
  ListingSummary,
  ReportFlag,
} from '@roomrenter/contracts';
import { normalizeLocalityHubName } from '@roomrenter/geo-utils';
import { DatabaseService } from '../../common/database.service';
import { BookingService } from '../booking/booking.service';
import { InventoryStore } from '../inventory/inventory.store';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ALLOWED_FUNNEL_EVENTS = [
  'map_view',
  'listing_view',
  'shortlist_toggle',
  'visit_requested',
  'visit_completed',
  'offer_created',
  'deal_closed',
  'whatsapp_share',
] as const;

export type FunnelEventName = (typeof ALLOWED_FUNNEL_EVENTS)[number];

export interface FunnelMetricsResponse {
  windowDays: number;
  totalEvents: number;
  stages: Array<{
    event: FunnelEventName;
    label: string;
    count: number;
    conversionFromPrevPct: number | null;
  }>;
  whatsappShares: number;
  topLocalities: Array<{ locality: string; count: number }>;
}

interface StoredAnalyticsEvent {
  eventName: FunnelEventName;
  userId: string | null;
  sessionId: string | null;
  listingId: string | null;
  locality: string | null;
  properties: Record<string, unknown>;
  createdAt: number;
}

@Injectable()
export class TrustService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TrustService.name);
  private readonly reports = new Map<string, ReportFlag>();
  private readonly auditLogs: AuditLogEntry[] = [];
  private readonly memEvents: StoredAnalyticsEvent[] = [];
  private sweepTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly inventory: InventoryStore,
    private readonly booking: BookingService,
    private readonly db: DatabaseService,
  ) {}

  async onModuleInit() {
    await this.db.ensureConnected();
    if (this.db.isConnected) {
      try {
        await this.hydrateFromPostgres();
        this.logger.log(
          `TrustService sharing Neon/PostgreSQL pool (hydrated ${this.reports.size} reports, ${this.auditLogs.length} audit logs).`,
        );
      } catch (err) {
        this.logger.warn(
          `TrustService hydrate warning: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    } else {
      await this.logAudit(
        'system:boot',
        'trust.initialized',
        'system',
        null,
        'Trust & Safety moderation engine started (Indore)',
      );
    }

    // Periodic freshness decay sweep every 15 minutes
    this.sweepTimer = setInterval(() => {
      void this.runFreshnessSweep('system:cron')
        .then((result) => {
          this.logger.log(
            `Scheduled freshness sweep: checked=${result.checked}, warned=${result.warned}, autoPaused=${result.autoPaused}`,
          );
        })
        .catch((err) => {
          this.logger.warn(
            `Scheduled freshness sweep failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
    }, 15 * 60 * 1000);
    this.sweepTimer.unref();
  }

  onModuleDestroy() {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
  }

  private async hydrateFromPostgres() {
    const rRes = await this.db.query<{
      id: string;
      reporter_id: string | null;
      entity_id: string;
      listing_title: string | null;
      locality: string | null;
      reason: ReportFlag['reason'];
      details: string | null;
      status: ReportFlag['status'];
      resolved_by: string | null;
      resolved_at: Date | null;
      created_at: Date;
    }>(`
      SELECT
        r.id, r.reporter_id, r.entity_id,
        l.title AS listing_title, p.locality,
        r.reason, r.details, r.status, r.resolved_by, r.resolved_at, r.created_at
      FROM reports_flags r
      LEFT JOIN listings l ON l.id = r.entity_id AND r.entity_type = 'listing'
      LEFT JOIN properties p ON p.id = l.property_id
      ORDER BY r.created_at DESC
    `);

    this.reports.clear();
    for (const r of rRes.rows) {
      this.reports.set(r.id, {
        id: r.id,
        reporterId: r.reporter_id ?? 'system:price_anomaly',
        listingId: r.entity_id,
        listingTitle: r.listing_title ?? 'Listing',
        locality: r.locality ?? 'Indore',
        reason: r.reason,
        details: r.details,
        status: r.status,
        resolvedBy: r.resolved_by,
        resolvedAt: r.resolved_at ? r.resolved_at.toISOString() : null,
        createdAt: r.created_at.toISOString(),
      });
    }

    const aRes = await this.db.query<{
      id: string;
      actor_id: string | null;
      action: string;
      entity_type: string;
      entity_id: string | null;
      metadata: { summary?: string; actorLabel?: string } | null;
      created_at: Date;
    }>(`
      SELECT id::text, actor_id, action, entity_type, entity_id, metadata, created_at
      FROM audit_logs
      ORDER BY created_at DESC
      LIMIT 200
    `);

    this.auditLogs.length = 0;
    for (const a of aRes.rows) {
      this.auditLogs.push({
        id: a.id,
        actorId: a.actor_id ?? a.metadata?.actorLabel ?? 'system',
        action: a.action,
        entityType: a.entity_type,
        entityId: a.entity_id,
        summary: a.metadata?.summary ?? a.action,
        createdAt: a.created_at.toISOString(),
      });
    }
  }

  private async logAudit(
    actorId: string,
    action: string,
    entityType: string,
    entityId: string | null,
    summary: string,
  ): Promise<void> {
    let entryId: string = randomUUID();
    let createdAt = new Date().toISOString();

    if (this.db.isConnected) {
      const dbActorId = UUID_RE.test(actorId) ? actorId : null;
      const dbEntityId = entityId && UUID_RE.test(entityId) ? entityId : null;
      try {
        const res = await this.db.query<{ id: string; created_at: Date }>(
          `INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, metadata)
           VALUES ($1, $2, $3, $4, $5::jsonb)
           RETURNING id::text, created_at`,
          [dbActorId, action, entityType, dbEntityId, JSON.stringify({ summary, actorLabel: actorId })],
        );
        entryId = res.rows[0]!.id;
        createdAt = res.rows[0]!.created_at.toISOString();
      } catch (err) {
        this.logger.warn(`audit_logs insert failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    this.auditLogs.unshift({
      id: entryId,
      actorId,
      action,
      entityType,
      entityId,
      summary,
      createdAt,
    });
    if (this.auditLogs.length > 200) this.auditLogs.pop();
  }

  async createReport(reporterId: string, input: CreateReportRequest): Promise<ReportFlag> {
    const listing = this.inventory.findByIdOrSlug(input.listingId);
    const duplicate = Array.from(this.reports.values()).find(
      (r) =>
        r.listingId === listing.id &&
        r.reporterId === reporterId &&
        r.status === 'open',
    );
    if (duplicate) {
      throw new ConflictException({
        code: 'REPORT_ALREADY_OPEN',
        message: 'You already have an open report for this listing.',
      });
    }
    const id = randomUUID();
    let createdAt = new Date().toISOString();

    if (this.db.isConnected) {
      const dbReporterId = UUID_RE.test(reporterId) ? reporterId : null;
      const res = await this.db.query<{ created_at: Date }>(
        `INSERT INTO reports_flags (id, reporter_id, entity_type, entity_id, reason, details, status)
         VALUES ($1, $2, 'listing', $3, $4, $5, 'open')
         RETURNING created_at`,
        [id, dbReporterId, listing.id, input.reason, input.details ?? null],
      );
      createdAt = res.rows[0]!.created_at.toISOString();
    }

    const report: ReportFlag = {
      id,
      reporterId,
      listingId: listing.id,
      listingTitle: listing.title,
      locality: listing.locality,
      reason: input.reason,
      details: input.details ?? null,
      status: 'open',
      resolvedBy: null,
      resolvedAt: null,
      createdAt,
    };
    this.reports.set(report.id, report);
    await this.logAudit(
      reporterId,
      'report.created',
      'listing',
      listing.id,
      `Reported "${listing.title}" for ${input.reason}`,
    );
    return report;
  }

  async resolveReport(
    reportId: string,
    adminId: string,
    resolution: 'valid_pause' | 'dismiss',
  ): Promise<ReportFlag> {
    const report = this.reports.get(reportId);
    if (!report) throw new NotFoundException({ code: 'REPORT_NOT_FOUND', message: 'Report not found' });
    if (report.status !== 'open') {
      throw new ConflictException({
        code: 'REPORT_ALREADY_RESOLVED',
        message: `Report is already "${report.status}".`,
      });
    }

    const nextStatus: ReportFlag['status'] = resolution === 'valid_pause' ? 'resolved_valid' : 'dismissed';
    const resolvedAt = new Date().toISOString();

    if (this.db.isConnected) {
      const dbResolverId = UUID_RE.test(adminId) ? adminId : null;
      const upd = await this.db.query(
        `UPDATE reports_flags SET status = $2, resolved_by = $3, resolved_at = $4 WHERE id = $1 AND status = 'open'`,
        [report.id, nextStatus, dbResolverId, resolvedAt],
      );
      if (upd.rowCount === 0) {
        throw new ConflictException({
          code: 'REPORT_ALREADY_RESOLVED',
          message: 'Report was already resolved by another reviewer.',
        });
      }
    }

    report.status = nextStatus;
    report.resolvedBy = adminId;
    report.resolvedAt = resolvedAt;

    if (resolution === 'valid_pause') {
      try {
        await this.inventory.updateStatus(report.listingId, 'auto_paused', adminId, true);
      } catch (err) {
        this.logger.warn(
          `Could not auto-pause listing ${report.listingId} while resolving report ${report.id}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
      await this.logAudit(
        adminId,
        'report.resolved_paused',
        'listing',
        report.listingId,
        `Valid report (${report.reason}): auto-paused "${report.listingTitle}"`,
      );
    } else {
      await this.logAudit(
        adminId,
        'report.dismissed',
        'report',
        report.id,
        `Dismissed report on "${report.listingTitle}"`,
      );
    }
    return report;
  }

  async verifyListing(listingId: string, adminId: string, action: 'approve' | 'reject'): Promise<ListingSummary> {
    const listing = this.inventory.findByIdOrSlug(listingId);
    if (listing.status === 'reserved' || listing.status === 'occupied') {
      throw new BadRequestException({
        code: 'LISTING_ACTIVE_TRANSACTION',
        message: `Cannot ${action} a listing while status is "${listing.status}".`,
      });
    }
    if (action === 'approve') {
      const updated = await this.inventory.approve(listing.id);
      await this.logAudit(
        adminId,
        'listing.verified',
        'listing',
        listing.id,
        `Approved "${listing.title}" (owner listing review complete)`,
      );
      return updated;
    }
    const rejected = await this.inventory.updateStatus(listing.id, 'rejected', adminId, true);
    await this.logAudit(
      adminId,
      'listing.rejected',
      'listing',
      listing.id,
      `Rejected "${listing.title}" during moderation`,
    );
    return rejected;
  }

  async runFreshnessSweep(actorId: string): Promise<FreshnessSweepResult> {
    const all = this.inventory.listByOwner(actorId, true);
    let checked = 0;
    let decayed = 0;
    let warned = 0;
    let autoPaused = 0;

    for (const item of all) {
      if (item.status !== 'active_verified' && item.status !== 'stale_warning') continue;
      checked += 1;

      if (!item.lastConfirmedAt) continue;
      const last = new Date(item.lastConfirmedAt).getTime();
      if (!Number.isFinite(last)) continue;
      const ageDays = (Date.now() - last) / (86400 * 1000);

      if (ageDays >= 9) {
        const nextScore = Math.min(item.freshnessScore, 20);
        await this.inventory.updateStatus(item.id, 'auto_paused', actorId, true);
        if (this.db.isConnected) {
          await this.db.query(`UPDATE listings SET freshness_score = $2 WHERE id = $1`, [item.id, nextScore]);
        }
        item.freshnessScore = nextScore;
        autoPaused += 1;
        await this.logAudit(actorId, 'listing.auto_paused', 'listing', item.id, `Auto-paused stale listing (${Math.floor(ageDays)}d old): ${item.title}`);
      } else if (ageDays >= 7) {
        const nextScore = Math.min(item.freshnessScore, 45);
        if (item.status !== 'stale_warning') {
          await this.inventory.updateStatus(item.id, 'stale_warning', actorId, true);
          warned += 1;
          await this.logAudit(actorId, 'listing.stale_warning', 'listing', item.id, `Flagged stale (${Math.floor(ageDays)}d old): ${item.title}`);
        }
        if (this.db.isConnected) {
          await this.db.query(`UPDATE listings SET freshness_score = $2 WHERE id = $1`, [item.id, nextScore]);
        }
        item.freshnessScore = nextScore;
      } else if (ageDays >= 3) {
        const nextScore = Math.max(55, Math.round(100 - (ageDays - 2) * 9));
        if (nextScore < item.freshnessScore) {
          if (this.db.isConnected) {
            await this.db.query(`UPDATE listings SET freshness_score = $2 WHERE id = $1`, [item.id, nextScore]);
          }
          item.freshnessScore = nextScore;
          decayed += 1;
        }
      }
    }

    // Run price-anomaly flagging during the scheduled/admin sweep (not inside GET /admin/overview)
    const locBhkRents = new Map<string, number[]>();
    const cityBhkRents = new Map<string, number[]>();
    for (const l of all) {
      if (l.status === 'active_verified' || l.status === 'pending_verification') {
        const cArr = cityBhkRents.get(l.bhkType) ?? [];
        cArr.push(l.rentMonthlyPaise);
        cityBhkRents.set(l.bhkType, cArr);

        const lbKey = `${this.normalizeHub(l.locality).toLowerCase()}::${l.bhkType}`;
        const lArr = locBhkRents.get(lbKey) ?? [];
        lArr.push(l.rentMonthlyPaise);
        locBhkRents.set(lbKey, lArr);
      }
    }
    for (const l of all) {
      if (l.status !== 'active_verified' && l.status !== 'pending_verification') continue;
      const lbKey = `${this.normalizeHub(l.locality).toLowerCase()}::${l.bhkType}`;
      const localArr = locBhkRents.get(lbKey) ?? [];
      const pool = localArr.length >= 3 ? localArr : cityBhkRents.get(l.bhkType) ?? [];
      if (pool.length < 3) continue;
      const sorted = [...pool].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)] ?? l.rentMonthlyPaise;
      const diffPct = Math.round(((l.rentMonthlyPaise - median) / Math.max(1, median)) * 100);
      const alreadyFlagged = Array.from(this.reports.values()).some(
        (r) => r.listingId === l.id && r.reason === 'scam_attempt' && r.status === 'open',
      );
      if (diffPct <= -40 && !alreadyFlagged) {
        const id = randomUUID();
        const details = `Auto-flagged: priced ${Math.abs(diffPct)}% below ${l.bhkType.toUpperCase()} median (bait-and-switch risk).`;
        let createdAt = new Date().toISOString();
        if (this.db.isConnected) {
          await this.db
            .query(`ALTER TABLE reports_flags ALTER COLUMN reporter_id DROP NOT NULL`)
            .catch(() => undefined);
          const res = await this.db.query<{ created_at: Date }>(
            `INSERT INTO reports_flags (id, reporter_id, entity_type, entity_id, reason, details, status)
             VALUES ($1, NULL, 'listing', $2, 'scam_attempt', $3, 'open')
             RETURNING created_at`,
            [id, l.id, details],
          );
          createdAt = res.rows[0]!.created_at.toISOString();
        }
        this.reports.set(id, {
          id,
          reporterId: 'system:price_anomaly',
          listingId: l.id,
          listingTitle: l.title,
          locality: l.locality,
          reason: 'scam_attempt',
          details,
          status: 'open',
          resolvedBy: null,
          resolvedAt: null,
          createdAt,
        });
        await this.logAudit('system:anomaly', 'listing.price_anomaly', 'listing', l.id, `Flagged ${l.title} (${diffPct}% vs median)`);
      }
    }

    const result: FreshnessSweepResult = {
      checked,
      decayed,
      warned,
      autoPaused,
      ranAt: new Date().toISOString(),
    };
    await this.logAudit(
      actorId,
      'freshness.sweep',
      'system',
      null,
      `Sweep checked ${checked} listings (decayed=${decayed}, warned=${warned}, autoPaused=${autoPaused})`,
    );
    return result;
  }

  async refundDispute(offerId: string, adminId: string) {
    const refunded = await this.booking.refundEscrow(offerId, adminId, true);
    await this.logAudit(
      adminId,
      'dispute.refunded',
      'offer',
      offerId,
      `Refunded 100% Deposit Shield token & relisted "${refunded.listingTitle}"`,
    );
    return refunded;
  }

  private normalizeHub(locality: string): string {
    return normalizeLocalityHubName(locality) || 'Indore';
  }

  private buildHeatmap(allListings: ListingSummary[]): GeoHeatmapCell[] {
    const map = new Map<string, ListingSummary[]>();
    for (const item of allListings) {
      if (
        item.status === 'draft' ||
        item.status === 'rejected' ||
        item.status === 'occupied' ||
        item.status === 'delisted'
      ) {
        continue;
      }
      const hub = this.normalizeHub(item.locality);
      const arr = map.get(hub) ?? [];
      arr.push(item);
      map.set(hub, arr);
    }

    return Array.from(map.entries())
      .map(([locality, group]) => {
        const activeCount = group.filter((x) => x.status === 'active_verified').length;
        const staleCount = group.filter((x) => x.status === 'stale_warning' || x.status === 'auto_paused').length;
        const avgFreshness = Math.round(group.reduce((s, x) => s + x.freshnessScore, 0) / group.length);
        const supplySignal: GeoHeatmapCell['supplySignal'] =
          staleCount > 0 ? 'stale_risk' : activeCount <= 1 ? 'low_supply' : 'healthy';

        return {
          locality,
          h3Res8: group[0]!.h3Res8,
          listingCount: group.length,
          activeCount,
          staleCount,
          avgFreshness,
          instantReadyCount: group.filter((x) => x.instantVisitReady).length,
          supplySignal,
        };
      })
      .sort((a, b) => b.listingCount - a.listingCount);
  }

  async recordAnalyticsEvent(input: {
    eventName: FunnelEventName;
    userId?: string | null;
    sessionId?: string | null;
    listingId?: string | null;
    locality?: string | null;
    properties?: Record<string, unknown>;
  }): Promise<{ recorded: true }> {
    const dbUserId = input.userId && UUID_RE.test(input.userId) ? input.userId : null;
    const dbListingId = input.listingId && UUID_RE.test(input.listingId) ? input.listingId : null;
    const props = input.properties ?? {};

    if (this.db.isConnected) {
      await this.db.query(
        `INSERT INTO analytics_events (event_name, user_id, session_id, listing_id, locality, properties)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
        [
          input.eventName,
          dbUserId,
          input.sessionId?.slice(0, 80) ?? null,
          dbListingId,
          input.locality?.slice(0, 120) ?? null,
          JSON.stringify(props),
        ],
      );
      return { recorded: true };
    }

    this.memEvents.push({
      eventName: input.eventName,
      userId: dbUserId,
      sessionId: input.sessionId ?? null,
      listingId: dbListingId,
      locality: input.locality ?? null,
      properties: props,
      createdAt: Date.now(),
    });
    if (this.memEvents.length > 5000) this.memEvents.shift();
    return { recorded: true };
  }

  async getFunnelMetrics(windowDays = 30): Promise<FunnelMetricsResponse> {
    const validDays = Number.isFinite(windowDays) ? windowDays : 30;
    const safeDays = Math.min(90, Math.max(1, Math.round(validDays)));
    const counts = new Map<string, number>();
    const locCounts = new Map<string, number>();

    if (this.db.isConnected) {
      const evRes = await this.db.query<{ event_name: string; cnt: string }>(
        `SELECT event_name, COUNT(*)::text AS cnt
         FROM analytics_events
         WHERE created_at >= NOW() - ($1::int * interval '1 day')
         GROUP BY event_name`,
        [safeDays],
      );
      for (const r of evRes.rows) {
        counts.set(r.event_name, Number(r.cnt));
      }

      const locRes = await this.db.query<{ locality: string; cnt: string }>(
        `SELECT locality, COUNT(*)::text AS cnt
         FROM analytics_events
         WHERE locality IS NOT NULL
           AND locality <> ''
           AND created_at >= NOW() - ($1::int * interval '1 day')
         GROUP BY locality
         ORDER BY COUNT(*) DESC
         LIMIT 6`,
        [safeDays],
      );
      for (const r of locRes.rows) {
        locCounts.set(r.locality, Number(r.cnt));
      }
    } else {
      const cutoff = Date.now() - safeDays * 86400 * 1000;
      for (const ev of this.memEvents) {
        if (ev.createdAt < cutoff) continue;
        counts.set(ev.eventName, (counts.get(ev.eventName) ?? 0) + 1);
        if (ev.locality) locCounts.set(ev.locality, (locCounts.get(ev.locality) ?? 0) + 1);
      }
    }

    const stageDefs: Array<{ event: FunnelEventName; label: string }> = [
      { event: 'map_view', label: 'Map Views' },
      { event: 'listing_view', label: 'Listing Details' },
      { event: 'shortlist_toggle', label: 'Shortlists' },
      { event: 'visit_requested', label: 'Visits Requested' },
      { event: 'visit_completed', label: 'Visits Completed' },
      { event: 'offer_created', label: 'Offers Created' },
      { event: 'deal_closed', label: 'Deals Closed' },
    ];

    let prev: number | null = null;
    const stages = stageDefs.map((s) => {
      const count = counts.get(s.event) ?? 0;
      const conversionFromPrevPct =
        prev !== null && prev > 0 ? Math.min(100, Math.round((count / prev) * 100)) : null;
      prev = count;
      return { event: s.event, label: s.label, count, conversionFromPrevPct };
    });

    const totalEvents = Array.from(counts.values()).reduce((a, b) => a + b, 0);
    const topLocalities = Array.from(locCounts.entries())
      .map(([locality, count]) => ({ locality, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    return {
      windowDays: safeDays,
      totalEvents,
      stages,
      whatsappShares: counts.get('whatsapp_share') ?? 0,
      topLocalities,
    };
  }

  async getAdminOverview(adminId: string): Promise<AdminOverviewResponse> {
    const allListings = this.inventory.listByOwner(adminId, true);

    const pendingListings = allListings.filter((l) => l.status === 'pending_verification');
    const openReports = Array.from(this.reports.values())
      .filter((r) => r.status === 'open')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const disputedOffers = this.booking
      .listMine(adminId, true)
      .filter((o) => o.status === 'disputed');

    return {
      stats: {
        totalListings: allListings.length,
        activeVerified: allListings.filter((l) => l.status === 'active_verified').length,
        pendingQueue: pendingListings.length,
        staleOrPaused: allListings.filter((l) => l.status === 'stale_warning' || l.status === 'auto_paused').length,
        openReports: openReports.length,
        disputedEscrows: disputedOffers.length,
      },
      pendingListings,
      openReports,
      disputedOffers,
      heatmap: this.buildHeatmap(allListings),
      auditLogs: this.auditLogs.slice(0, 40),
    };
  }
}
