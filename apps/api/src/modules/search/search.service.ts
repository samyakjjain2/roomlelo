import { Injectable } from '@nestjs/common';
import type {
  ListingSummary,
  LocalitySuggestion,
  MapClusterItem,
  MapClustersResponse,
  MapPinItem,
  SearchFacets,
  SearchListingsResponse,
  SearchSort,
} from '@roomrenter/contracts';
import { computeH3Indices, normalizeLocalityHubName } from '@roomrenter/geo-utils';
import { InventoryStore } from '../inventory/inventory.store';

export interface SearchFilterInput {
  q?: string;
  bhk?: string[];
  furnishing?: string[];
  minRentRupees?: number;
  maxRentRupees?: number;
  tenantPref?: string;
  bathroomType?: string;
  kitchenType?: string;
  verifiedOnly?: boolean;
  instantVisitOnly?: boolean;
  petsAllowed?: boolean;
  parking4w?: boolean;
  hasLift?: boolean;
  isGated?: boolean;
  nonVegAllowed?: boolean;
  depositCapMonths?: number;
  confirmedWithinHours?: number;
  bbox?: { swLng: number; swLat: number; neLng: number; neLat: number };
  sort?: SearchSort;
  cursor?: number;
  limit?: number;
}

function hubName(locality: string): string {
  return normalizeLocalityHubName(locality);
}

function toLocalitySlug(name: string): string {
  return hubName(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
}

function fuzzyTokenMatch(haystack: string, query: string): number {
  const q = normalize(query);
  if (!q) return 1;
  const h = normalize(haystack);
  if (h.includes(q)) return 1;

  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 1;

  let hits = 0;
  for (const t of tokens) {
    if (h.includes(t)) {
      hits += 1;
    } else if (t.length >= 4 && h.includes(t.slice(0, t.length - 1))) {
      // Lightweight prefix typo tolerance (e.g., "vijayngr" -> "vijay")
      hits += 0.65;
    } else if (t.length >= 4) {
      // Character-bigram overlap check for transposed letters
      const bigrams = new Set<string>();
      for (let i = 0; i < t.length - 1; i++) bigrams.add(t.slice(i, i + 2));
      let bgHit = 0;
      for (const bg of bigrams) if (h.includes(bg)) bgHit += 1;
      if (bgHit / Math.max(1, bigrams.size) >= 0.6) hits += 0.5;
    }
  }
  return hits / tokens.length;
}

function scoreListing(item: ListingSummary, textScore: number): number {
  const freshness = item.freshnessScore / 100;
  const tier =
    item.verificationTier === 'gold_verified'
      ? 1
      : item.verificationTier === 'field_verified'
        ? 0.9
        : item.verificationTier === 'doc_verified'
          ? 0.6
          : 0.2;
  const sla = item.ownerSlaPct / 100;
  const instant = item.instantVisitReady ? 1 : 0.25;
  return (
    0.25 * freshness +
    0.20 * tier +
    0.15 * sla +
    0.15 * instant +
    0.25 * textScore
  );
}

@Injectable()
export class SearchService {
  constructor(private readonly inventory: InventoryStore) {}

  private applyFilters(items: ListingSummary[], f: SearchFilterInput) {
    const textScores = new Map<string, number>();
    const filtered = items.filter((item) => {
      if (f.q && f.q.trim().length > 0) {
        const hay = `${item.title} ${item.locality} ${item.propertyName} ${item.bhkType.replace('_', ' ')} ${item.city}`;
        const score = fuzzyTokenMatch(hay, f.q);
        if (score < 0.45) return false;
        textScores.set(item.id, score);
      } else {
        textScores.set(item.id, 1);
      }

      if (f.bhk?.length && !f.bhk.includes(item.bhkType)) return false;
      if (f.furnishing?.length && !f.furnishing.includes(item.furnishing)) return false;

      const rentRupees = item.rentMonthlyPaise / 100;
      if (f.minRentRupees !== undefined && rentRupees < f.minRentRupees) return false;
      if (f.maxRentRupees !== undefined && rentRupees > f.maxRentRupees) return false;

      if (
        f.tenantPref &&
        f.tenantPref !== 'any' &&
        !item.tenantPref.includes('any') &&
        !item.tenantPref.includes(f.tenantPref as ListingSummary['tenantPref'][number])
      ) {
        return false;
      }
      if (f.bathroomType && item.bathroomType !== f.bathroomType) return false;
      if (f.kitchenType && item.kitchenType !== f.kitchenType) return false;
      if (f.verifiedOnly && item.verificationTier === 'unverified') return false;
      if (f.instantVisitOnly && !item.instantVisitReady) return false;
      if (f.petsAllowed && !item.petsAllowed) return false;
      if (f.parking4w && item.parking4w < 1) return false;
      if (f.hasLift && !item.hasLift) return false;
      if (f.isGated && !item.isGated) return false;
      if (f.nonVegAllowed && !item.nonVegAllowed) return false;
      if (f.depositCapMonths !== undefined && item.depositPaise > item.rentMonthlyPaise * f.depositCapMonths) {
        return false;
      }
      if (f.confirmedWithinHours !== undefined) {
        const ts = item.lastConfirmedAt ? new Date(item.lastConfirmedAt).getTime() : NaN;
        if (!Number.isFinite(ts) || ts <= 0) return false;
        const ageHours = (Date.now() - ts) / (3600 * 1000);
        if (ageHours > f.confirmedWithinHours) return false;
      }

      if (f.bbox) {
        const { swLng, swLat, neLng, neLat } = f.bbox;
        if (item.lng < swLng || item.lng > neLng || item.lat < swLat || item.lat > neLat) {
          return false;
        }
      }
      return true;
    });

    return { filtered, textScores };
  }

  private computeFacets(items: ListingSummary[]): SearchFacets {
    const byBhk: Record<string, number> = {};
    const byFurnishing: Record<string, number> = {};
    let instantVisitCount = 0;
    let verifiedCount = 0;

    for (const item of items) {
      byBhk[item.bhkType] = (byBhk[item.bhkType] ?? 0) + 1;
      byFurnishing[item.furnishing] = (byFurnishing[item.furnishing] ?? 0) + 1;
      if (item.instantVisitReady) instantVisitCount += 1;
      if (item.verificationTier !== 'unverified') verifiedCount += 1;
    }
    return { byBhk, byFurnishing, instantVisitCount, verifiedCount };
  }

  searchListings(filters: SearchFilterInput): SearchListingsResponse {
    const start = performance.now();
    const base = this.inventory.listPublicActive();

    // Facets computed across query without bbox so counts stay informative
    const { filtered: facetPool } = this.applyFilters(base, {
      ...filters,
      bhk: undefined,
      furnishing: undefined,
      bbox: undefined,
    });
    const facets = this.computeFacets(facetPool);

    const { filtered, textScores } = this.applyFilters(base, filters);
    const sort = filters.sort ?? 'recommended';

    filtered.sort((a, b) => {
      if (sort === 'price_asc') return a.rentMonthlyPaise - b.rentMonthlyPaise;
      if (sort === 'price_desc') return b.rentMonthlyPaise - a.rentMonthlyPaise;
      if (sort === 'newest') return b.createdAt.localeCompare(a.createdAt);
      return (
        scoreListing(b, textScores.get(b.id) ?? 1) -
        scoreListing(a, textScores.get(a.id) ?? 1)
      );
    });

    const offset = Math.max(0, filters.cursor ?? 0);
    const limit = Math.min(50, Math.max(1, filters.limit ?? 20));
    const page = filtered.slice(offset, offset + limit);
    const nextCursor = offset + limit < filtered.length ? String(offset + limit) : null;

    // Compute per-listing Price Fairness vs locality+BHK median (fallback to city BHK median when sample >= 3)
    const bhkRents = new Map<string, number[]>();
    const locBhkRents = new Map<string, number[]>();
    for (const item of base) {
      const cbKey = `${normalize(item.city)}::${item.bhkType}`;
      const bArr = bhkRents.get(cbKey) ?? [];
      bArr.push(item.rentMonthlyPaise);
      bhkRents.set(cbKey, bArr);

      const lbKey = `${normalize(item.city)}::${hubName(item.locality).toLowerCase()}::${item.bhkType}`;
      const lbArr = locBhkRents.get(lbKey) ?? [];
      lbArr.push(item.rentMonthlyPaise);
      locBhkRents.set(lbKey, lbArr);
    }
    const priceFairnessById: NonNullable<SearchListingsResponse['priceFairnessById']> = {};
    for (const item of page) {
      const lbKey = `${normalize(item.city)}::${hubName(item.locality).toLowerCase()}::${item.bhkType}`;
      const cbKey = `${normalize(item.city)}::${item.bhkType}`;
      const localSamples = locBhkRents.get(lbKey) ?? [];
      const citySamples = bhkRents.get(cbKey) ?? [];
      const pool = localSamples.length >= 3 ? localSamples : citySamples;

      if (pool.length < 3) {
        priceFairnessById[item.id] = {
          medianRentPaise: item.rentMonthlyPaise,
          diffPct: 0,
          label: 'Insufficient market data',
          anomalySuspect: false,
        };
        continue;
      }

      const sorted = [...pool].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      const median =
        sorted.length % 2 === 1
          ? (sorted[mid] ?? item.rentMonthlyPaise)
          : Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
      const diffPct = Math.round(((item.rentMonthlyPaise - median) / Math.max(1, median)) * 100);
      const anomalySuspect = diffPct <= -40;
      const label = anomalySuspect
        ? 'Unusually low — verify'
        : diffPct <= -5
          ? `${Math.abs(diffPct)}% below avg`
          : diffPct >= 10
            ? `${diffPct}% above avg`
            : 'Fair price';
      priceFairnessById[item.id] = {
        medianRentPaise: median,
        diffPct,
        label,
        anomalySuspect,
      };
    }

    // Smart empty/low-result recovery: suggest nearby localities with inventory (exclude current query)
    let nearbyAlternatives: SearchListingsResponse['nearbyAlternatives'] = undefined;
    if (filtered.length < 3) {
      const qNorm = normalize(filters.q ?? '');
      nearbyAlternatives = this.getLocalities('')
        .filter((loc) => !qNorm || !normalize(loc.name).includes(qNorm))
        .slice(0, 4)
        .map((loc) => ({
          name: loc.name,
          slug: toLocalitySlug(loc.name),
          count: loc.count,
          medianRentPaise: loc.medianRentPaise,
        }));
    }

    return {
      items: page,
      total: filtered.length,
      nextCursor,
      facets,
      priceFairnessById,
      ...(nearbyAlternatives ? { nearbyAlternatives } : {}),
      engine: 'memory_ranker',
      latencyMs: Math.round((performance.now() - start) * 100) / 100,
    };
  }

  getMapClusters(filters: SearchFilterInput, zoom: number): MapClustersResponse {
    const start = performance.now();
    const base = this.inventory.listPublicActive();
    const { filtered } = this.applyFilters(base, filters);

    if (zoom >= 13) {
      const pins: MapPinItem[] = filtered.map((item) => ({
        id: item.id,
        slug: item.slug,
        lat: item.lat,
        lng: item.lng,
        rentMonthlyPaise: item.rentMonthlyPaise,
        bhkType: item.bhkType,
        title: item.title,
        locality: item.locality,
        instantVisitReady: item.instantVisitReady,
        verificationTier: item.verificationTier,
      }));
      return {
        mode: 'pins',
        zoom,
        totalMatching: filtered.length,
        clusters: [],
        pins,
        latencyMs: Math.round((performance.now() - start) * 100) / 100,
      };
    }

    // Group by coarse Uber H3 Res-7/8 zone (~neighborhood level) when zoomed out
    const buckets = new Map<string, ListingSummary[]>();
    for (const item of filtered) {
      // Cluster by H3 Res-8 (tight neighborhood cluster)
      const cell = item.h3Res8 || computeH3Indices(item.lat, item.lng).res8Hex;
      const groupKey = zoom <= 11 ? hubName(item.locality) : cell;
      const arr = buckets.get(groupKey) ?? [];
      arr.push(item);
      buckets.set(groupKey, arr);
    }

    const clusters: MapClusterItem[] = Array.from(buckets.entries()).map(([key, group]) => {
      const avgLat = group.reduce((s, x) => s + x.lat, 0) / group.length;
      const avgLng = group.reduce((s, x) => s + x.lng, 0) / group.length;
      const minRentPaise = Math.min(...group.map((x) => x.rentMonthlyPaise));
      const avgRentPaise = Math.round(
        group.reduce((s, x) => s + x.rentMonthlyPaise, 0) / group.length,
      );
      return {
        h3Cell: key,
        lat: avgLat,
        lng: avgLng,
        count: group.length,
        minRentPaise,
        avgRentPaise,
        hasInstantVisit: group.some((x) => x.instantVisitReady),
      };
    });

    return {
      mode: 'clusters',
      zoom,
      totalMatching: filtered.length,
      clusters,
      pins: [],
      latencyMs: Math.round((performance.now() - start) * 100) / 100,
    };
  }

  getLocalities(query = ''): LocalitySuggestion[] {
    const items = this.inventory.listPublicActive();
    const groups = new Map<string, ListingSummary[]>();

    for (const item of items) {
      const hub = hubName(item.locality);
      const arr = groups.get(hub) ?? [];
      arr.push(item);
      groups.set(hub, arr);
    }

    const suggestions: LocalitySuggestion[] = Array.from(groups.entries()).map(
      ([name, group]) => {
        const sortedRents = group.map((x) => x.rentMonthlyPaise).sort((a, b) => a - b);
        const median = sortedRents[Math.floor(sortedRents.length / 2)] ?? 0;
        return {
          name,
          city: group[0]?.city ?? 'Indore',
          lat: group.reduce((s, x) => s + x.lat, 0) / group.length,
          lng: group.reduce((s, x) => s + x.lng, 0) / group.length,
          count: group.length,
          medianRentPaise: median,
        };
      },
    );

    const q = query.trim();
    if (!q) {
      return suggestions.sort((a, b) => b.count - a.count);
    }
    return suggestions
      .filter((s) => fuzzyTokenMatch(s.name, q) >= 0.45)
      .sort((a, b) => b.count - a.count);
  }
}
