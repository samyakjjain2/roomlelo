import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, Logger, NotFoundException, type OnModuleInit } from '@nestjs/common';
import type {
  CreateSearchAlertRequest,
  ListingSummary,
  LocalityPageResponse,
  SearchAlert,
} from '@roomrenter/contracts';
import { INDORE_LOCALITY_NAMES, normalizeLocalityHubName } from '@roomrenter/geo-utils';
import { DatabaseService } from '../../common/database.service';
import { InventoryStore } from '../inventory/inventory.store';

function toSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

const hubName = normalizeLocalityHubName;
const INDORE_LOCALITY_HUBS = INDORE_LOCALITY_NAMES;

interface AlertFiltersJson {
  locality?: string | null;
  bhkTypes?: SearchAlert['bhkTypes'];
  maxRentPaise?: number | null;
  instantVisitOnly?: boolean;
}

@Injectable()
export class EngagementService implements OnModuleInit {
  private readonly logger = new Logger(EngagementService.name);
  private readonly savedByUser = new Map<string, Set<string>>();
  private readonly alertsByUser = new Map<string, SearchAlert[]>();

  constructor(
    private readonly inventory: InventoryStore,
    private readonly db: DatabaseService,
  ) { }

  async onModuleInit() {
    await this.db.ensureConnected();
    if (this.db.isConnected) {
      this.logger.log('EngagementService sharing Neon/PostgreSQL pool for saved_listings & search_alerts.');
    }
  }

  private mapAlertRow(row: {
    id: string;
    user_id: string;
    label: string;
    filters_json: AlertFiltersJson | null;
    notify_whatsapp: boolean;
    is_active: boolean;
    created_at: Date;
  }): SearchAlert {
    const f = row.filters_json ?? {};
    return {
      id: row.id,
      userId: row.user_id,
      label: row.label,
      locality: f.locality ?? null,
      bhkTypes: Array.isArray(f.bhkTypes) ? f.bhkTypes : [],
      maxRentPaise: f.maxRentPaise ?? null,
      instantVisitOnly: Boolean(f.instantVisitOnly),
      notifyWhatsapp: row.notify_whatsapp,
      isActive: row.is_active,
      createdAt: row.created_at.toISOString(),
    };
  }

  async toggleSaved(
    userId: string,
    listingId: string,
  ): Promise<{ saved: boolean; listingId: string; totalSaved: number }> {
    let listing: ReturnType<InventoryStore['findByIdOrSlug']> | null = null;
    try {
      listing = this.inventory.findByIdOrSlug(listingId);
    } catch (err) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(listingId)) {
        throw err;
      }
    }
    const resolvedId = listing?.id ?? listingId;
    const isSaveable =
      listing !== null &&
      (listing.status === 'active_verified' || listing.status === 'stale_warning');

    if (this.db.isConnected) {
      return this.db.withTransaction(async (client) => {
        const existing = await client.query(
          `SELECT 1 FROM saved_listings WHERE user_id = $1 AND listing_id = $2`,
          [userId, resolvedId],
        );
        let saved: boolean;
        if (existing.rowCount && existing.rowCount > 0) {
          await client.query(
            `DELETE FROM saved_listings WHERE user_id = $1 AND listing_id = $2`,
            [userId, resolvedId],
          );
          saved = false;
        } else {
          if (!listing) {
            throw new NotFoundException({
              code: 'LISTING_NOT_FOUND',
              message: `Listing "${listingId}" not found`,
            });
          }
          if (!isSaveable) {
            throw new ConflictException({
              code: 'LISTING_UNAVAILABLE',
              message: 'Only active listings can be shortlisted.',
            });
          }
          await client.query(
            `INSERT INTO saved_listings (user_id, listing_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [userId, resolvedId],
          );
          saved = true;
        }
        const countRes = await client.query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt FROM saved_listings WHERE user_id = $1`,
          [userId],
        );
        return { saved, listingId: resolvedId, totalSaved: Number(countRes.rows[0]?.cnt ?? 0) };
      });
    }

    const set = this.savedByUser.get(userId) ?? new Set<string>();
    let saved: boolean;
    if (set.has(resolvedId)) {
      set.delete(resolvedId);
      saved = false;
    } else {
      if (!listing) {
        throw new NotFoundException({
          code: 'LISTING_NOT_FOUND',
          message: `Listing "${listingId}" not found`,
        });
      }
      if (!isSaveable) {
        throw new ConflictException({
          code: 'LISTING_UNAVAILABLE',
          message: 'Only active listings can be shortlisted.',
        });
      }
      set.add(resolvedId);
      saved = true;
    }
    this.savedByUser.set(userId, set);
    return { saved, listingId: resolvedId, totalSaved: set.size };
  }

  async getSavedIds(userId: string): Promise<string[]> {
    if (this.db.isConnected) {
      const res = await this.db.query<{ listing_id: string }>(
        `SELECT listing_id FROM saved_listings WHERE user_id = $1 ORDER BY created_at DESC`,
        [userId],
      );
      return res.rows.map((r) => r.listing_id);
    }
    return Array.from(this.savedByUser.get(userId) ?? []);
  }

  async listSaved(userId: string): Promise<ListingSummary[]> {
    const ids = await this.getSavedIds(userId);
    if (ids.length === 0) return [];
    const results: ListingSummary[] = [];
    for (const id of ids) {
      try {
        const listing = this.inventory.findByIdOrSlug(id);
        if (listing.status === 'active_verified' || listing.status === 'stale_warning') {
          results.push(listing);
        }
      } catch {
        // Skip deleted listings safely
      }
    }
    return results;
  }

  async createAlert(userId: string, input: CreateSearchAlertRequest): Promise<SearchAlert> {
    if (this.db.isConnected) {
      const filters: AlertFiltersJson = {
        locality: input.locality ?? null,
        bhkTypes: input.bhkTypes,
        maxRentPaise: input.maxRentPaise ?? null,
        instantVisitOnly: input.instantVisitOnly,
      };
      const res = await this.db.query<{
        id: string;
        user_id: string;
        label: string;
        filters_json: AlertFiltersJson;
        notify_whatsapp: boolean;
        is_active: boolean;
        created_at: Date;
      }>(
        `INSERT INTO search_alerts (user_id, label, filters_json, notify_whatsapp, is_active)
         VALUES ($1, $2, $3::jsonb, $4, TRUE)
         RETURNING id, user_id, label, filters_json, notify_whatsapp, is_active, created_at`,
        [userId, input.label, JSON.stringify(filters), input.notifyWhatsapp],
      );
      return this.mapAlertRow(res.rows[0]!);
    }

    const alert: SearchAlert = {
      id: randomUUID(),
      userId,
      label: input.label,
      locality: input.locality ?? null,
      bhkTypes: input.bhkTypes,
      maxRentPaise: input.maxRentPaise ?? null,
      instantVisitOnly: input.instantVisitOnly,
      notifyWhatsapp: input.notifyWhatsapp,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    const list = this.alertsByUser.get(userId) ?? [];
    list.unshift(alert);
    this.alertsByUser.set(userId, list);
    return alert;
  }

  async listAlerts(userId: string): Promise<SearchAlert[]> {
    if (this.db.isConnected) {
      const res = await this.db.query<{
        id: string;
        user_id: string;
        label: string;
        filters_json: AlertFiltersJson;
        notify_whatsapp: boolean;
        is_active: boolean;
        created_at: Date;
      }>(
        `SELECT id, user_id, label, filters_json, notify_whatsapp, is_active, created_at
         FROM search_alerts WHERE user_id = $1 ORDER BY created_at DESC`,
        [userId],
      );
      return res.rows.map((r) => this.mapAlertRow(r));
    }
    return this.alertsByUser.get(userId) ?? [];
  }

  async deleteAlert(userId: string, alertId: string): Promise<{ deleted: boolean }> {
    if (this.db.isConnected) {
      const res = await this.db.query(
        `DELETE FROM search_alerts WHERE id = $1 AND user_id = $2`,
        [alertId, userId],
      );
      if (!res.rowCount || res.rowCount === 0) {
        throw new NotFoundException({ code: 'ALERT_NOT_FOUND', message: 'Alert not found' });
      }
      return { deleted: true };
    }
    const list = this.alertsByUser.get(userId) ?? [];
    const next = list.filter((a) => a.id !== alertId);
    if (next.length === list.length) {
      throw new NotFoundException({ code: 'ALERT_NOT_FOUND', message: 'Alert not found' });
    }
    this.alertsByUser.set(userId, next);
    return { deleted: true };
  }

  listLocalities(): Array<{ slug: string; name: string; count: number; medianRentPaise: number }> {
    const all = this.inventory.listPublicActive();
    const groups = new Map<string, { name: string; items: ListingSummary[] }>();
    for (const item of all) {
      const name = hubName(item.locality);
      const slug = toSlug(name);
      const g = groups.get(slug) ?? { name, items: [] };
      g.items.push(item);
      groups.set(slug, g);
    }
    return Array.from(groups.entries())
      .map(([slug, g]) => {
        const rents = g.items.map((x) => x.rentMonthlyPaise).sort((a, b) => a - b);
        const mid = Math.floor(rents.length / 2);
        const medianRentPaise =
          rents.length === 0
            ? 0
            : rents.length % 2 === 1
              ? (rents[mid] ?? 0)
              : Math.round(((rents[mid - 1] ?? 0) + (rents[mid] ?? 0)) / 2);
        return {
          slug,
          name: g.name,
          count: g.items.length,
          medianRentPaise,
        };
      })
      .sort((a, b) => b.count - a.count);
  }

  getLocalityPage(slug: string): LocalityPageResponse {
    const normalized = toSlug(slug);
    const all = this.inventory.listPublicActive();
    const matching = all.filter((item) => toSlug(hubName(item.locality)) === normalized);
    const knownHubName = INDORE_LOCALITY_HUBS[normalized];

    if (matching.length === 0 && !knownHubName) {
      throw new NotFoundException({
        code: 'LOCALITY_NOT_FOUND',
        message: `No verified listings found for locality "${slug}"`,
      });
    }

    const listedLocalities = this.listLocalities();
    const liveCounts = new Map(listedLocalities.map((l) => [l.slug, l.count]));
    const allHubs = new Map<string, string>(Object.entries(INDORE_LOCALITY_HUBS));
    for (const loc of listedLocalities) {
      allHubs.set(loc.slug, loc.name);
    }
    const siblings = Array.from(allHubs.entries())
      .filter(([hubSlug]) => hubSlug !== normalized)
      .map(([hubSlug, name]) => ({
        slug: hubSlug,
        name,
        count: liveCounts.get(hubSlug) ?? 0,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    if (matching.length === 0) {
      return {
        slug: normalized,
        name: knownHubName!,
        city: 'Indore',
        state: 'Madhya Pradesh',
        totalListings: 0,
        instantVisitCount: 0,
        medianRentPaise: 0,
        minPrivateRoomPaise: null,
        minFlatPaise: null,
        listings: [],
        siblingLocalities: siblings,
      };
    }

    const name = hubName(matching[0]!.locality);
    const rents = matching.map((x) => x.rentMonthlyPaise).sort((a, b) => a - b);
    const mid = Math.floor(rents.length / 2);
    const median =
      rents.length === 0
        ? 0
        : rents.length % 2 === 1
          ? (rents[mid] ?? 0)
          : Math.round(((rents[mid - 1] ?? 0) + (rents[mid] ?? 0)) / 2);

    const privateRooms = matching.filter((x) => x.isPrivateRoom);
    const flats = matching.filter((x) => !x.isPrivateRoom);

    return {
      slug: normalized,
      name,
      city: matching[0]!.city,
      state: matching[0]!.state,
      totalListings: matching.length,
      instantVisitCount: matching.filter((x) => x.instantVisitReady).length,
      medianRentPaise: median,
      minPrivateRoomPaise: privateRooms.length
        ? Math.min(...privateRooms.map((x) => x.rentMonthlyPaise))
        : null,
      minFlatPaise: flats.length
        ? Math.min(...flats.map((x) => x.rentMonthlyPaise))
        : null,
      listings: matching,
      siblingLocalities: siblings,
    };
  }
}
