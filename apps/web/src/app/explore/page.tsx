'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  Heart,
  Home,
  MapPin,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
  Zap,
} from 'lucide-react';
import type {
  BhkType,
  Furnishing,
  ListingSummary,
  LocalitySuggestion,
  MapClustersResponse,
  SearchListingsResponse,
  SearchSort,
} from '@roomrenter/contracts';
import { formatInrFromPaise, formatPinPrice } from '@roomrenter/geo-utils';
import { Badge, Button, buttonClasses, Card, Chip, Skeleton } from '@roomrenter/ui';
import { BrandMark } from '../../components/brand-logo';
import {
  InteractiveMap,
  type MapViewport,
} from '../../components/interactive-map';
import { SwipePhotoCarousel } from '../../components/swipe-photo-carousel';
import { trackEvent } from '../../lib/analytics';
import { useAuth } from '../../lib/auth-context';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

const BHK_CHIPS: Array<{ key: BhkType | 'all'; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'private_room', label: 'Private Room' },
  { key: '1rk', label: '1RK' },
  { key: '1bhk', label: '1BHK' },
  { key: '2bhk', label: '2BHK' },
  { key: '3bhk', label: '3BHK' },
  { key: '4bhk_plus', label: '4BHK+' },
];

const VALID_BHK = new Set<string>(['private_room', '1rk', '1bhk', '2bhk', '3bhk', '4bhk_plus']);

function relativeConfirmed(iso: string | null): string {
  if (!iso) return 'Recently';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'Recently';
  const min = Math.floor((Date.now() - ts) / 60000);
  if (min < 60) return `${Math.max(1, min)}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function ExploreContent() {
  const sp = useSearchParams();
  const { user, apiFetch } = useAuth();
  // Search & Filter State (hydrated from homepage search URL params with safe numeric parsing)
  const [query, setQuery] = useState(sp.get('q') ?? '');
  const [suggestions, setSuggestions] = useState<LocalitySuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [bhk, setBhk] = useState<BhkType | 'all'>(() => {
    const raw = sp.get('bhk') ?? '';
    return VALID_BHK.has(raw) ? (raw as BhkType) : 'all';
  });
  const [furnishing, setFurnishing] = useState<Furnishing[]>([]);
  const [maxRent, setMaxRent] = useState<number>(() => {
    const raw = sp.get('maxRent');
    const parsed = raw ? Number(raw) : NaN;
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(60000, Math.round(parsed)) : 60000;
  });
  const [tenantPref, setTenantPref] = useState<string>('any');
  const [bathroomType, setBathroomType] = useState<string>('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [instantVisitOnly, setInstantVisitOnly] = useState(sp.get('instantVisitOnly') === 'true');
  const [petsAllowed, setPetsAllowed] = useState(false);
  const [parking4w, setParking4w] = useState(false);
  const [hasLift, setHasLift] = useState(false);
  const [isGated, setIsGated] = useState(false);
  const [nonVegAllowed, setNonVegAllowed] = useState(false);
  const [lowDepositOnly, setLowDepositOnly] = useState(false);
  const [confirmedWithinHours, setConfirmedWithinHours] = useState<string>('');

  const spKey = sp.toString();
  useEffect(() => {
    const p = new URLSearchParams(spKey);
    const nextQ = p.get('q') ?? '';
    const nextBhk = p.get('bhk') ?? '';
    const nextMaxRaw = p.get('maxRent');
    const nextMax = nextMaxRaw ? Number(nextMaxRaw) : NaN;
    setQuery(nextQ);
    setBhk(VALID_BHK.has(nextBhk) ? (nextBhk as BhkType) : 'all');
    setMaxRent(
      Number.isFinite(nextMax) && nextMax > 0 ? Math.min(60000, Math.round(nextMax)) : 60000,
    );
    setInstantVisitOnly(p.get('instantVisitOnly') === 'true');
  }, [spKey]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [sort, setSort] = useState<SearchSort>('recommended');
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [mobileView, setMobileView] = useState<'list' | 'map'>('list');

  // Map Viewport State (centered on Indore, Madhya Pradesh)
  const [viewport, setViewport] = useState<MapViewport>({
    centerLat: 22.7196,
    centerLng: 75.8577,
    zoom: 12,
    bbox: { swLng: 75.74, swLat: 22.62, neLng: 75.96, neLat: 22.80 },
  });
  const [searchByMap, setSearchByMap] = useState(false);

  // Data & Bidirectional Sync
  const [searchData, setSearchData] = useState<SearchListingsResponse | null>(null);
  const [mapData, setMapData] = useState<MapClustersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<ListingSummary | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    trackEvent('map_view', { locality: sp.get('q') ?? 'Indore' });
  }, [sp]);

  useEffect(() => {
    if (!user) {
      setSavedIds([]);
      return;
    }
    void (async () => {
      try {
        const res = await apiFetch('/api/v1/saved/ids');
        if (res.ok) {
          const body = (await res.json()) as { ids: string[] };
          setSavedIds(Array.isArray(body.ids) ? body.ids : []);
        }
      } catch {
        // Ignore transient shortlist fetch failures
      }
    })();
  }, [apiFetch, user]);

  const buildQueryString = useCallback(
    (includeBbox: boolean) => {
      const sp = new URLSearchParams();
      if (query.trim()) sp.set('q', query.trim());
      if (bhk !== 'all') sp.set('bhk', bhk);
      if (furnishing.length > 0) sp.set('furnishing', furnishing.join(','));
      if (maxRent < 60000) sp.set('maxRent', String(maxRent));
      if (tenantPref !== 'any') sp.set('tenantPref', tenantPref);
      if (bathroomType) sp.set('bathroomType', bathroomType);
      if (verifiedOnly) sp.set('verifiedOnly', 'true');
      if (instantVisitOnly) sp.set('instantVisitOnly', 'true');
      if (petsAllowed) sp.set('petsAllowed', 'true');
      if (parking4w) sp.set('parking4w', 'true');
      if (hasLift) sp.set('hasLift', 'true');
      if (isGated) sp.set('isGated', 'true');
      if (nonVegAllowed) sp.set('nonVegAllowed', 'true');
      if (lowDepositOnly) sp.set('depositCapMonths', '2');
      if (confirmedWithinHours) sp.set('confirmedWithinHours', confirmedWithinHours);
      sp.set('sort', sort);
      if (includeBbox) {
        const { swLng, swLat, neLng, neLat } = viewport.bbox;
        sp.set('bbox', `${swLng},${swLat},${neLng},${neLat}`);
      }
      return sp.toString();
    },
    [
      bathroomType,
      bhk,
      confirmedWithinHours,
      furnishing,
      hasLift,
      instantVisitOnly,
      isGated,
      lowDepositOnly,
      maxRent,
      nonVegAllowed,
      parking4w,
      petsAllowed,
      query,
      sort,
      tenantPref,
      verifiedOnly,
      viewport.bbox,
    ],
  );

  // Fetch Listings & Map Clusters (debounced + AbortController prevents stale responses)
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void (async () => {
        setLoading(true);
        setFetchError(false);
        try {
          const listQs = buildQueryString(searchByMap);
          const mapQs = `${buildQueryString(false)}&zoom=${viewport.zoom}`;
          const [listRes, mapRes] = await Promise.all([
            fetch(`${API_BASE}/api/v1/search/listings?${listQs}`, { signal: controller.signal }),
            fetch(`${API_BASE}/api/v1/search/map-clusters?${mapQs}`, { signal: controller.signal }),
          ]);
          if (listRes.ok) {
            setSearchData((await listRes.json()) as SearchListingsResponse);
          } else {
            setFetchError(true);
          }
          if (mapRes.ok) setMapData((await mapRes.json()) as MapClustersResponse);
        } catch (err) {
          if ((err as { name?: string })?.name !== 'AbortError') {
            setFetchError(true);
          }
        } finally {
          if (!controller.signal.aborted) setLoading(false);
        }
      })();
    }, 100);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [buildQueryString, searchByMap, viewport.zoom]);

  // Locality autocomplete
  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch(
            `${API_BASE}/api/v1/search/localities?q=${encodeURIComponent(query)}`,
            { signal: controller.signal },
          );
          if (res.ok) setSuggestions((await res.json()) as LocalitySuggestion[]);
        } catch {
          // Ignore aborted / offline autocomplete requests
        }
      })();
    }, 120);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [query]);

  const latestSelectedPinRef = useRef<string | null>(null);

  const handleSelectPin = useCallback(
    (id: string) => {
      latestSelectedPinRef.current = id;
      setSelectedId(id);
      const el = cardRefs.current[id];
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const found = searchData?.items.find((x) => x.id === id);
      if (found) {
        setPreviewItem(found);
        return;
      }
      // Pins beyond the first 20 search results still open cleanly by fetching the listing card
      void fetch(`${API_BASE}/api/v1/listings/${encodeURIComponent(id)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((item: ListingSummary | null) => {
          if (item && item.id === id && latestSelectedPinRef.current === id) {
            setPreviewItem(item);
          }
        })
        .catch(() => undefined);
    },
    [searchData?.items],
  );

  useEffect(() => {
    if (!filterDrawerOpen && !previewItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (previewItem) setPreviewItem(null);
      else if (filterDrawerOpen) setFilterDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filterDrawerOpen, previewItem]);

  const activeFilterCount =
    furnishing.length +
    (maxRent < 60000 ? 1 : 0) +
    (tenantPref !== 'any' ? 1 : 0) +
    (bathroomType ? 1 : 0) +
    (petsAllowed ? 1 : 0) +
    (parking4w ? 1 : 0) +
    (hasLift ? 1 : 0) +
    (isGated ? 1 : 0) +
    (nonVegAllowed ? 1 : 0) +
    (lowDepositOnly ? 1 : 0) +
    (confirmedWithinHours ? 1 : 0);

  function resetAllFilters() {
    setQuery('');
    setBhk('all');
    setFurnishing([]);
    setMaxRent(60000);
    setTenantPref('any');
    setBathroomType('');
    setVerifiedOnly(false);
    setInstantVisitOnly(false);
    setPetsAllowed(false);
    setParking4w(false);
    setHasLift(false);
    setIsGated(false);
    setNonVegAllowed(false);
    setLowDepositOnly(false);
    setConfirmedWithinHours('');
    setSort('recommended');
  }

  async function toggleLocalHeart(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    if (!user) {
      window.location.href = '/login?next=/explore';
      return;
    }
    const prev = savedIds;
    setSavedIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    try {
      const res = await apiFetch(`/api/v1/saved/${id}/toggle`, { method: 'POST' });
      if (res.ok) {
        const body = (await res.json()) as { saved: boolean };
        setSavedIds((cur) =>
          body.saved ? Array.from(new Set([...cur, id])) : cur.filter((x) => x !== id),
        );
        if (body.saved) trackEvent('shortlist_toggle', { userId: user.id, listingId: id });
      } else {
        setSavedIds(prev);
      }
    } catch {
      setSavedIds(prev);
    }
  }

  return (
    <div className="flex h-[calc(100dvh-4rem-env(safe-area-inset-bottom))] flex-col overflow-hidden bg-[#f6f7fb] md:h-[100dvh]">
      {/* Top Search Header */}
      <header className="z-30 border-b border-slate-900/[0.07] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] items-center gap-3 px-4 py-3">
          <Link href="/" className="flex shrink-0 items-center gap-2">
            <BrandMark className="h-9 w-9 shrink-0 rounded-xl shadow-[0_6px_14px_-6px_rgba(49,46,129,0.65)]" />
            <span className="hidden font-display text-base font-extrabold tracking-[-0.025em] text-slate-950 sm:inline">
              KamraLelo
            </span>
            <span className="hidden rounded-full border border-[#3730a3]/20 bg-[#eef2ff] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.04em] text-[#25206b] md:inline">
              Indore
            </span>
          </Link>

          {/* Search Input w/ Locality Autocomplete */}
          <div className="relative flex-1 max-w-xl">
            <div className="flex items-center rounded-full border border-slate-200 bg-[#f7f8fc] px-4 py-2 transition-all focus-within:border-[#3730a3] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#3730a3]/10">
              <Search className="mr-2 h-4 w-4 text-slate-600" />
              <input
                value={query}
                aria-label="Search Indore locality"
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Indore locality, e.g. Vijay Nagar, Bhawarkua, Palasia..."
                className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-600 focus-visible:outline-none"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search query"
                  onClick={() => setQuery('')}
                  className="text-slate-600 hover:text-slate-900"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            {showSuggestions && suggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-12 z-40 max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
                {suggestions.map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    onMouseDown={() => {
                      setQuery(s.name);
                      setViewport((vp) => ({ ...vp, centerLat: s.lat, centerLng: s.lng, zoom: 14 }));
                      setShowSuggestions(false);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs hover:bg-indigo-50"
                  >
                    <span className="flex items-center gap-2 font-medium text-slate-900">
                      <MapPin className="h-3.5 w-3.5 text-indigo-700" />
                      {s.name}
                    </span>
                    <span className="text-slate-500 tabular-nums">
                      {s.count} homes · med {formatPinPrice(s.medianRentPaise)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <Button
            size="sm"
            variant={activeFilterCount > 0 ? 'primary' : 'secondary'}
            onClick={() => setFilterDrawerOpen(true)}
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </Button>
          <Link
            href="/landlord"
            className={buttonClasses({ size: 'sm', variant: 'ghost', className: 'hidden md:inline-flex' })}
          >
            List Property
          </Link>
        </div>

        {/* Horizontal Quick Filter Chips */}
        <div className="no-scrollbar mx-auto flex max-w-[1600px] items-center gap-2 overflow-x-auto px-4 pb-2.5">
          {BHK_CHIPS.map((c) => {
            const count =
              c.key === 'all'
                ? searchData?.total
                : searchData?.facets.byBhk[c.key];
            return (
              <Chip key={c.key} active={bhk === c.key} onClick={() => setBhk(c.key)}>
                {c.label}
                {typeof count === 'number' && count > 0 ? ` (${count})` : ''}
              </Chip>
            );
          })}
          <span className="mx-1 h-4 w-px shrink-0 bg-slate-200" />
          <Chip
            active={maxRent === 10000}
            onClick={() => setMaxRent((cur) => (cur === 10000 ? 60000 : 10000))}
          >
            ≤ ₹10k
          </Chip>
          <Chip
            active={furnishing.includes('fully_furnished')}
            onClick={() =>
              setFurnishing((prev) =>
                prev.includes('fully_furnished')
                  ? prev.filter((f) => f !== 'fully_furnished')
                  : [...prev, 'fully_furnished'],
              )
            }
          >
            Furnished
          </Chip>
          <Chip active={lowDepositOnly} onClick={() => setLowDepositOnly((v) => !v)}>
            Low Deposit
          </Chip>
          <Chip active={verifiedOnly} onClick={() => setVerifiedOnly((v) => !v)}>
            <ShieldCheck className="mr-1 h-3 w-3" />
            Verified Only
          </Chip>
          <Chip active={instantVisitOnly} onClick={() => setInstantVisitOnly((v) => !v)}>
            <Zap className="mr-1 h-3 w-3" />
            Instant Visit
          </Chip>
          <label className="ml-auto hidden shrink-0 cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600 lg:flex">
            <input
              type="checkbox"
              checked={searchByMap}
              onChange={(e) => setSearchByMap(e.target.checked)}
              className="accent-indigo-700"
            />
            Search as I move map
          </label>
        </div>
      </header>

      {/* Main Split View: Card Grid + Interactive Map */}
      <div className="relative grid flex-1 overflow-hidden lg:grid-cols-[minmax(440px,46%)_1fr]">
        {/* Left: Ranked Cards */}
        <section
          className={`overflow-y-auto border-r border-slate-200 bg-slate-50 p-4 pb-20 lg:pb-4 ${
            mobileView === 'map' ? 'hidden lg:block' : 'block'
          }`}
        >
          <h1 className="sr-only">Explore Verified Rooms and Flats in Indore</h1>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-semibold text-slate-800 tabular-nums">
              {searchData ? `${searchData.total} rooms & flats` : 'Searching...'}
            </div>
            <select
              aria-label="Sort listings"
              value={sort}
              onChange={(e) => setSort(e.target.value as SearchSort)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800"
            >
              <option value="recommended">Recommended</option>
              <option value="price_asc">Rent: Low → High</option>
              <option value="price_desc">Rent: High → Low</option>
              <option value="newest">Newest First</option>
            </select>
          </div>

          {loading && !searchData ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-36 w-full" />
              ))}
            </div>
          ) : searchData && searchData.items.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-sm font-semibold text-slate-800">No listings in Indore match yet</p>
              <p className="mt-1 text-xs text-slate-500">
                No verified homes match these filters right now. Adjust your budget or list the first room or flat in this area.
              </p>
              <div className="mt-4 flex justify-center gap-2">
                <Button size="sm" variant="secondary" onClick={resetAllFilters}>
                  Clear filters
                </Button>
                <Link href="/landlord/new" className={buttonClasses({ size: 'sm', variant: 'primary' })}>
                  List Property
                </Link>
              </div>
            </Card>
          ) : (
            <div className="space-y-3">
              {searchData?.nearbyAlternatives && searchData.nearbyAlternatives.length > 0 && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs">
                  <div className="mb-1.5 font-semibold text-indigo-950">
                    Low inventory here — try nearby areas:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {searchData.nearbyAlternatives.map((alt) => (
                      <Link
                        key={alt.slug}
                        href={`/rooms-in/${alt.slug}`}
                        className="rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-900 hover:bg-indigo-100 tabular-nums"
                      >
                        {alt.name} ({alt.count}) · med {formatPinPrice(alt.medianRentPaise)}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
              {fetchError && !loading && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-900">
                  Could not load live listings right now. Please try again in a moment.
                </div>
              )}
              {searchData?.items.map((item) => {
                const active = hoveredId === item.id || selectedId === item.id;
                const trueMonthly = item.rentMonthlyPaise + item.maintenancePaise;
                const fairness = searchData.priceFairnessById?.[item.id];
                const thumb = item.media[0]?.url;
                return (
                  <div
                    key={item.id}
                    ref={(el) => {
                      cardRefs.current[item.id] = el;
                    }}
                    onMouseEnter={() => setHoveredId(item.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => {
                      setSelectedId(item.id);
                      setPreviewItem(item);
                      setViewport((vp) => ({
                        ...vp,
                        centerLat: item.lat,
                        centerLng: item.lng,
                        zoom: Math.max(vp.zoom, 14),
                      }));
                    }}
                    className={`cursor-pointer overflow-hidden rounded-2xl border bg-white transition-all ${
                      active
                        ? 'border-amber-400 shadow-md ring-2 ring-amber-400/30'
                        : 'border-slate-200 hover:border-indigo-300 hover:shadow-sm'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row">
                      <div className="relative w-full shrink-0 sm:w-40">
                        <SwipePhotoCarousel
                          media={item.media}
                          title={item.title}
                          bhkLabel={item.bhkType.replace('_', ' ')}
                          heightClass="h-44 sm:h-full sm:min-h-[140px]"
                          stopLinkClick
                        />
                        {item.instantVisitReady && (
                          <span className="pointer-events-none absolute left-2 top-2 z-10 inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-950 shadow-sm">
                            <Zap className="h-2.5 w-2.5" />
                            Instant
                          </span>
                        )}
                        <button
                          type="button"
                          aria-label="Save listing"
                          onClick={(e) => toggleLocalHeart(e, item.id)}
                          className="absolute right-2.5 top-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-slate-700 shadow-sm backdrop-blur active:scale-90 sm:hidden"
                        >
                          <Heart
                            className={`h-4 w-4 ${savedIds.includes(item.id) ? 'fill-red-500 text-red-500' : ''}`}
                          />
                        </button>
                      </div>
                      <div className="flex flex-1 flex-col justify-between gap-2 p-3.5">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              Owner · {relativeConfirmed(item.lastConfirmedAt)}
                            </span>
                            <div className="flex items-center gap-1">
                              {fairness && (
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                    fairness.anomalySuspect
                                      ? 'bg-red-50 text-red-700'
                                      : fairness.diffPct <= -5
                                        ? 'bg-emerald-50 text-emerald-800'
                                        : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {fairness.label}
                                </span>
                              )}
                              {item.verificationTier !== 'unverified' && (
                                <Badge tone="verified">Verified</Badge>
                              )}
                            </div>
                          </div>
                          <h3 className="mt-1 font-display text-sm font-bold text-slate-900">
                            {item.title}
                          </h3>
                          <p className="flex items-center gap-1 text-xs text-slate-500">
                            <MapPin className="h-3 w-3" />
                            {item.propertyName} · {item.locality}
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1 text-[10px] text-slate-600">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 capitalize">
                              {item.furnishing.replace('_', ' ')}
                            </span>
                            {item.carpetAreaSqft && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 tabular-nums">
                                {item.carpetAreaSqft} sq.ft
                              </span>
                            )}
                            {item.isPrivateRoom && item.bathroomType && (
                              <span className="rounded bg-indigo-50 px-1.5 py-0.5 capitalize text-indigo-900">
                                {item.bathroomType} bath
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-end justify-between border-t border-slate-100 pt-2">
                          <div className="tabular-nums">
                            <span className="text-base font-bold text-slate-900">
                              {formatInrFromPaise(item.rentMonthlyPaise)}
                            </span>
                            <span className="text-[11px] text-slate-600">
                              /mo {item.electricityBasis === 'included_in_rent' ? 'incl. elec.' : '+ elec.'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label="Save listing"
                              onClick={(e) => toggleLocalHeart(e, item.id)}
                              className="hidden h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 hover:border-red-300 hover:text-red-500 sm:flex"
                            >
                              <Heart
                                className={`h-4 w-4 ${savedIds.includes(item.id) ? 'fill-red-500 text-red-500' : ''}`}
                              />
                            </button>
                            <Link
                              href={`/listings/${item.slug}`}
                              onClick={(e) => e.stopPropagation()}
                              className={buttonClasses({
                                size: 'sm',
                                variant: item.instantVisitReady ? 'primary' : 'secondary',
                              })}
                            >
                              {item.instantVisitReady ? 'Visit Now' : 'View →'}
                            </Link>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Interactive H3 Map */}
        <section
          className={`relative ${
            mobileView === 'map' ? 'block h-full w-full' : 'hidden lg:block'
          }`}
        >
          <InteractiveMap
            mode={mapData?.mode ?? 'clusters'}
            clusters={mapData?.clusters ?? []}
            pins={mapData?.pins ?? []}
            centerLat={viewport.centerLat}
            centerLng={viewport.centerLng}
            zoom={viewport.zoom}
            hoveredListingId={hoveredId}
            selectedListingId={selectedId}
            onViewportChange={setViewport}
            onHoverPin={setHoveredId}
            onSelectPin={handleSelectPin}
          />
        </section>

        {/* Mobile Floating Map / List Toggle */}
        <div className="pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom,0px)+4.75rem)] left-1/2 z-30 -translate-x-1/2 lg:hidden md:bottom-6">
          <div className="pointer-events-auto inline-flex items-center rounded-full border border-slate-900/15 bg-slate-950 p-1 text-xs font-bold text-white shadow-xl">
            <button
              type="button"
              onClick={() => setMobileView('list')}
              className={`rounded-full px-4 py-1.5 transition ${
                mobileView === 'list' ? 'bg-white text-slate-950' : 'text-white/80 hover:text-white'
              }`}
            >
              List
            </button>
            <button
              type="button"
              onClick={() => setMobileView('map')}
              className={`rounded-full px-4 py-1.5 transition ${
                mobileView === 'map' ? 'bg-white text-slate-950' : 'text-white/80 hover:text-white'
              }`}
            >
              Map
            </button>
          </div>
        </div>
      </div>

      {/* Filter Drawer Modal */}
      {filterDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[1px]">
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="font-display text-base font-bold text-slate-900">
                Smart Filters
              </h2>
              <button
                type="button"
                aria-label="Close filters"
                onClick={() => setFilterDrawerOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
              <div>
                <div className="mb-2 flex justify-between font-semibold text-slate-800">
                  <span>Max Monthly Rent</span>
                  <span className="text-indigo-800 tabular-nums">
                    {maxRent >= 60000 ? 'Any' : formatInrFromPaise(maxRent * 100)}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Maximum monthly rent"
                  min={8000}
                  max={60000}
                  step={2000}
                  value={maxRent}
                  onChange={(e) => setMaxRent(Number(e.target.value))}
                  className="w-full accent-indigo-800"
                />
              </div>

              <div>
                <div className="mb-2 font-semibold text-slate-800">Furnishing</div>
                <div className="flex flex-wrap gap-2">
                  {(['fully_furnished', 'semi_furnished', 'unfurnished'] as const).map((f) => {
                    const active = furnishing.includes(f);
                    return (
                      <Chip
                        key={f}
                        active={active}
                        onClick={() =>
                          setFurnishing((prev) =>
                            active ? prev.filter((x) => x !== f) : [...prev, f],
                          )
                        }
                      >
                        {f.replace('_', ' ')}
                      </Chip>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-2 font-semibold text-slate-800">Tenant Eligibility</div>
                <select
                  aria-label="Tenant eligibility"
                  value={tenantPref}
                  onChange={(e) => setTenantPref(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                >
                  <option value="any">Anyone</option>
                  <option value="family">Family</option>
                  <option value="working_professional">Working Professional</option>
                  <option value="couple_friendly">Couple Friendly</option>
                  <option value="bachelor_female">Female Bachelors</option>
                  <option value="bachelor_male">Male Bachelors</option>
                  <option value="student">Students</option>
                </select>
              </div>

              <div>
                <div className="mb-2 font-semibold text-slate-800">
                  Bathroom (Private Rooms)
                </div>
                <div className="flex gap-2">
                  {[['', 'Any'], ['attached', 'Attached'], ['common', 'Common']].map(([val, label]) => (
                    <Chip key={label} active={bathroomType === val} onClick={() => setBathroomType(val!)}>
                      {label}
                    </Chip>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 font-semibold text-slate-800">
                  Freshness Window (Confirmed Available)
                </div>
                <div className="flex flex-wrap gap-2">
                  {[['', 'Any'], ['24', 'Last 24h'], ['72', 'Last 3d'], ['168', 'Last 7d']].map(([val, label]) => (
                    <Chip key={label} active={confirmedWithinHours === val} onClick={() => setConfirmedWithinHours(val!)}>
                      {label}
                    </Chip>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-4">
                <div className="mb-1 font-semibold text-slate-800">Society, Rules &amp; Deposit</div>
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5">
                  <span className="font-medium text-slate-800">Low Deposit (≤ 2 Months Rent)</span>
                  <input type="checkbox" checked={lowDepositOnly} onChange={(e) => setLowDepositOnly(e.target.checked)} className="h-4 w-4 accent-indigo-700" />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5">
                  <span className="font-medium text-slate-800">Lift Available</span>
                  <input type="checkbox" checked={hasLift} onChange={(e) => setHasLift(e.target.checked)} className="h-4 w-4 accent-indigo-700" />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5">
                  <span className="font-medium text-slate-800">Gated Society / Security</span>
                  <input type="checkbox" checked={isGated} onChange={(e) => setIsGated(e.target.checked)} className="h-4 w-4 accent-indigo-700" />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5">
                  <span className="font-medium text-slate-800">Non-Veg Allowed</span>
                  <input type="checkbox" checked={nonVegAllowed} onChange={(e) => setNonVegAllowed(e.target.checked)} className="h-4 w-4 accent-indigo-700" />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5">
                  <span className="font-medium text-slate-800">4-Wheeler Car Parking</span>
                  <input type="checkbox" checked={parking4w} onChange={(e) => setParking4w(e.target.checked)} className="h-4 w-4 accent-indigo-700" />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5">
                  <span className="font-medium text-slate-800">Pets Allowed</span>
                  <input type="checkbox" checked={petsAllowed} onChange={(e) => setPetsAllowed(e.target.checked)} className="h-4 w-4 accent-indigo-700" />
                </label>
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 p-4">
              <Button variant="ghost" onClick={resetAllFilters}>
                Clear all
              </Button>
              <Button variant="primary" onClick={() => setFilterDrawerOpen(false)}>
                Show {searchData?.total ?? 0} Homes
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Slide-Up Map Pin Preview Card */}
      {previewItem && mobileView === 'map' && (
        <div className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+8.25rem)] inset-x-3 z-40 lg:hidden md:bottom-20">
          <div className="relative flex overflow-hidden rounded-2xl border border-slate-900/10 bg-white shadow-2xl">
            <div className="w-28 shrink-0">
              <SwipePhotoCarousel
                media={previewItem.media}
                title={previewItem.title}
                bhkLabel={previewItem.bhkType.replace('_', ' ')}
                heightClass="h-full min-h-[104px]"
              />
            </div>
            <div className="flex min-w-0 flex-1 flex-col justify-between p-3 pr-9">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  {previewItem.instantVisitReady && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                      <Zap className="h-2.5 w-2.5" />
                      Instant
                    </span>
                  )}
                  <span className="truncate text-[10px] font-semibold uppercase text-slate-500">
                    {previewItem.bhkType.replaceAll('_', ' ')}
                  </span>
                </div>
                <div className="mt-1 truncate font-display text-sm font-bold text-slate-950">
                  {previewItem.title}
                </div>
                <div className="truncate text-[11px] text-slate-600">{previewItem.locality}</div>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 tabular-nums">
                <span className="text-sm font-extrabold text-slate-950">
                  {formatInrFromPaise(previewItem.rentMonthlyPaise)}
                  <span className="text-[10px] font-medium text-slate-500">/mo</span>
                </span>
                <Link
                  href={`/listings/${previewItem.slug}`}
                  className={buttonClasses({ size: 'sm', variant: 'primary' })}
                >
                  View →
                </Link>
              </div>
            </div>
            <button
              type="button"
              aria-label="Close pin preview"
              onClick={() => setPreviewItem(null)}
              className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Quick Preview Modal (Desktop & List Mode) */}
      {previewItem && (mobileView !== 'map') && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewItem.title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[1px]"
          onClick={() => setPreviewItem(null)}
        >
          <Card
            className="w-full max-w-lg space-y-4 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone="verified">
                    <CheckCircle2 className="h-3 w-3" />
                    {previewItem.verificationTier.replace('_', ' ')}
                  </Badge>
                  {previewItem.instantVisitReady && (
                    <Badge tone="live">
                      <Zap className="h-3 w-3" />
                      Instant Visit Ready
                    </Badge>
                  )}
                </div>
                <h3 className="mt-2 font-display text-lg font-bold text-slate-900">
                  {previewItem.title}
                </h3>
                <p className="text-xs text-slate-500">
                  {previewItem.propertyName} · {previewItem.locality}, {previewItem.city}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close listing preview"
                onClick={() => setPreviewItem(null)}
                className="rounded-lg p-1 text-slate-600 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs tabular-nums">
              <div className="mb-1.5 font-semibold text-slate-700">True Monthly Cost Breakdown</div>
              <div className="flex justify-between py-0.5 text-slate-600">
                <span>Base Rent</span>
                <span>{formatInrFromPaise(previewItem.rentMonthlyPaise)}</span>
              </div>
              <div className="flex justify-between py-0.5 text-slate-600">
                <span>Maintenance</span>
                <span>{formatInrFromPaise(previewItem.maintenancePaise)}</span>
              </div>
              <div className="flex justify-between py-0.5 text-slate-600">
                <span>Electricity</span>
                <span className="capitalize">{previewItem.electricityBasis.replaceAll('_', ' ')}</span>
              </div>
              <div className="mt-1 flex justify-between border-t border-slate-200 pt-1.5 font-bold text-slate-900">
                <span>True Monthly Total</span>
                <span>
                  {formatInrFromPaise(previewItem.rentMonthlyPaise + previewItem.maintenancePaise)}
                </span>
              </div>
              <div className="mt-1 flex justify-between text-[11px] text-slate-500">
                <span>Refundable Deposit</span>
                <span>{formatInrFromPaise(previewItem.depositPaise)}</span>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Locality: {previewItem.locality}</span>
              <span>Owner SLA: {previewItem.ownerSlaPct}%</span>
            </div>

            <div className="flex gap-2">
              <Link
                href={`/listings/${previewItem.slug}`}
                className={buttonClasses({ variant: 'primary', className: 'flex-1' })}
              >
                View Full Listing Page →
              </Link>
              <Button variant="secondary" onClick={() => setPreviewItem(null)}>
                Close
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

export default function ExplorePage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading map &amp; listings...
        </div>
      }
    >
      <ExploreContent />
    </Suspense>
  );
}
