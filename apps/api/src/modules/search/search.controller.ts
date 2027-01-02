import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { SearchSort } from '@roomrenter/contracts';
import { SearchService, type SearchFilterInput } from './search.service';

function asStr(val: unknown): string | undefined {
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) return typeof val[0] === 'string' ? val[0] : undefined;
  return undefined;
}

function splitList(val?: unknown): string[] | undefined {
  const str = asStr(val);
  if (!str) return undefined;
  const list = str.split(',').map((s) => s.trim()).filter(Boolean);
  return list.length > 0 ? list : undefined;
}

function parseFiniteNum(val?: unknown): number | undefined {
  const str = asStr(val);
  if (str === undefined || str === '') return undefined;
  const n = Number(str);
  return Number.isFinite(n) ? n : undefined;
}

function parseBbox(val?: unknown) {
  const str = asStr(val);
  if (!str) return undefined;
  const rawParts = str.split(',').map((s) => s.trim());
  if (rawParts.length !== 4 || rawParts.some((s) => s === '')) return undefined;
  const parts = rawParts.map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return undefined;
  const [swLng, swLat, neLng, neLat] = parts as [number, number, number, number];
  if (
    swLng < -180 || swLng > 180 ||
    neLng < -180 || neLng > 180 ||
    swLat < -90 || swLat > 90 ||
    neLat < -90 || neLat > 90 ||
    swLng > neLng || swLat > neLat
  ) {
    return undefined;
  }
  return { swLng, swLat, neLng, neLat };
}

function toFilters(query: Record<string, unknown>): SearchFilterInput {
  return {
    q: asStr(query.q),
    bhk: splitList(query.bhk),
    furnishing: splitList(query.furnishing),
    minRentRupees: parseFiniteNum(query.minRent),
    maxRentRupees: parseFiniteNum(query.maxRent),
    tenantPref: asStr(query.tenantPref),
    bathroomType: asStr(query.bathroomType),
    kitchenType: asStr(query.kitchenType),
    verifiedOnly: asStr(query.verifiedOnly) === 'true',
    instantVisitOnly: asStr(query.instantVisitOnly) === 'true',
    petsAllowed: asStr(query.petsAllowed) === 'true',
    parking4w: asStr(query.parking4w) === 'true',
    hasLift: asStr(query.hasLift) === 'true',
    isGated: asStr(query.isGated) === 'true',
    nonVegAllowed: asStr(query.nonVegAllowed) === 'true',
    depositCapMonths: parseFiniteNum(query.depositCapMonths),
    confirmedWithinHours: parseFiniteNum(query.confirmedWithinHours),
    bbox: parseBbox(query.bbox),
    sort: (asStr(query.sort) as SearchSort) || 'recommended',
    cursor: Math.max(0, Math.floor(parseFiniteNum(query.cursor) ?? 0)),
    limit: Math.min(50, Math.max(1, Math.floor(parseFiniteNum(query.limit) ?? 20))),
  };
}

@ApiTags('search')
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get('listings')
  @ApiOperation({ summary: 'Faceted search & ranked listing results with cursor pagination' })
  searchListings(@Query() query: Record<string, string | undefined>) {
    return this.searchService.searchListings(toFilters(query));
  }

  @Get('map-clusters')
  @ApiOperation({ summary: 'Return Uber H3 clusters (zoom < 13) or individual price pins (zoom >= 13)' })
  mapClusters(@Query() query: Record<string, string | undefined>) {
    const rawZoom = parseFiniteNum(query.zoom) ?? 12;
    const zoom = Math.min(20, Math.max(1, Math.round(rawZoom)));
    return this.searchService.getMapClusters(toFilters(query), zoom);
  }

  @Get('localities')
  @ApiOperation({ summary: 'Autocomplete locality suggestions with counts & median rent' })
  localities(@Query('q') q?: unknown) {
    return this.searchService.getLocalities(asStr(q) ?? '');
  }
}
