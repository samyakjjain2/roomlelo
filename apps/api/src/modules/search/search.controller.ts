import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { SearchSort } from '@roomrenter/contracts';
import { SearchService, type SearchFilterInput } from './search.service';

function splitList(val?: string): string[] | undefined {
  if (!val) return undefined;
  const list = val.split(',').map((s) => s.trim()).filter(Boolean);
  return list.length > 0 ? list : undefined;
}

function parseBbox(val?: string) {
  if (!val) return undefined;
  const parts = val.split(',').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return undefined;
  return {
    swLng: parts[0]!,
    swLat: parts[1]!,
    neLng: parts[2]!,
    neLat: parts[3]!,
  };
}

function toFilters(query: Record<string, string | undefined>): SearchFilterInput {
  return {
    q: query.q,
    bhk: splitList(query.bhk),
    furnishing: splitList(query.furnishing),
    minRentRupees: query.minRent ? Number(query.minRent) : undefined,
    maxRentRupees: query.maxRent ? Number(query.maxRent) : undefined,
    tenantPref: query.tenantPref,
    bathroomType: query.bathroomType,
    kitchenType: query.kitchenType,
    verifiedOnly: query.verifiedOnly === 'true',
    instantVisitOnly: query.instantVisitOnly === 'true',
    petsAllowed: query.petsAllowed === 'true',
    parking4w: query.parking4w === 'true',
    hasLift: query.hasLift === 'true',
    isGated: query.isGated === 'true',
    nonVegAllowed: query.nonVegAllowed === 'true',
    depositCapMonths: query.depositCapMonths ? Number(query.depositCapMonths) : undefined,
    confirmedWithinHours: query.confirmedWithinHours ? Number(query.confirmedWithinHours) : undefined,
    bbox: parseBbox(query.bbox),
    sort: (query.sort as SearchSort) || 'recommended',
    cursor: query.cursor ? Number(query.cursor) : 0,
    limit: query.limit ? Number(query.limit) : 20,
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
    const zoom = query.zoom ? Number(query.zoom) : 12;
    return this.searchService.getMapClusters(toFilters(query), zoom);
  }

  @Get('localities')
  @ApiOperation({ summary: 'Autocomplete locality suggestions with counts & median rent' })
  localities(@Query('q') q?: string) {
    return this.searchService.getLocalities(q ?? '');
  }
}
