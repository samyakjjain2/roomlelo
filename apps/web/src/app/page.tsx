'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ArrowUpRight,
  BedDouble,
  Building,
  Building2,
  CheckCircle2,
  Clock,
  DoorOpen,
  Heart,
  Home,
  KeyRound,
  LayoutGrid,
  Lock,
  MapPin,
  MessageSquare,
  PhoneOff,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserCircle2,
  X,
  Zap,
} from 'lucide-react';
import type {
  BhkType,
  LocalitySuggestion,
  SearchListingsResponse,
} from '@roomrenter/contracts';
import { formatInrFromPaise, formatPinPrice, INDORE_LOCALITIES } from '@roomrenter/geo-utils';
import { Badge, Button, buttonClasses, Card, Chip, Skeleton } from '@roomrenter/ui';
import { BrandMark } from '../components/brand-logo';
import { RecentlyViewedStrip } from '../components/recently-viewed-strip';
import { SwipePhotoCarousel } from '../components/swipe-photo-carousel';
import { useAuth } from '../lib/auth-context';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

const HERO_TABS: Array<{ key: BhkType | 'all'; label: string; shortLabel: string }> = [
  { key: 'all', label: 'All Homes', shortLabel: 'All' },
  { key: 'private_room', label: 'Private Room', shortLabel: 'Room' },
  { key: '1rk', label: '1RK', shortLabel: '1RK' },
  { key: '1bhk', label: '1BHK', shortLabel: '1BHK' },
  { key: '2bhk', label: '2BHK', shortLabel: '2BHK' },
  { key: '3bhk', label: '3BHK+', shortLabel: '3BHK+' },
];

const MOBILE_CATEGORIES = [
  { key: 'all', label: 'All', icon: LayoutGrid, href: '/explore' },
  { key: 'private_room', label: 'Rooms', icon: BedDouble, href: '/explore?bhk=private_room' },
  { key: '1rk', label: '1RK', icon: DoorOpen, href: '/explore?bhk=1rk' },
  { key: '1bhk', label: '1BHK', icon: Home, href: '/explore?bhk=1bhk' },
  { key: '2bhk', label: '2BHK', icon: Building2, href: '/explore?bhk=2bhk' },
  { key: 'instant', label: 'Instant', icon: Zap, href: '/explore?instantVisitOnly=true' },
  { key: '3bhk', label: '3BHK+', icon: Building, href: '/explore?bhk=3bhk' },
];

const TRUST_GUARANTEES = [
  {
    metric: '0',
    unit: 'spam calls',
    icon: PhoneOff,
    title: 'Masked Identity First',
    desc: 'Your real number stays hidden behind PII-redacted chat until you choose to proceed with a visit or booking.',
  },
  {
    metric: '≤ 7d',
    unit: 'freshness lock',
    icon: Clock,
    title: 'No Ghost Listings',
    desc: 'Owners confirm availability regularly. Unconfirmed homes auto-pause and bait pricing gets flagged.',
  },
  {
    metric: 'Beta',
    unit: 'coming soon',
    icon: Lock,
    title: 'Partner Escrow Shield',
    desc: 'Online escrow settlement & e-Stamping are rolling out via regulated payment partners. Never pay advance UPI before visiting.',
  },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    icon: Search,
    title: 'Compare True Cost',
    desc: 'Rent, deposit, maintenance, and electricity meter basis shown upfront — zero surprise fees.',
  },
  {
    step: '02',
    icon: Zap,
    title: 'Tour in 30 Minutes',
    desc: 'Request an instant verified Captain escort or direct owner slot with live arrival tracking.',
  },
  {
    step: '03',
    icon: MessageSquare,
    title: 'Negotiate Safely',
    desc: 'Chat and call without leaking your personal phone number, email, or WhatsApp to brokers.',
  },
  {
    step: '04',
    icon: KeyRound,
    title: 'Move In Protected',
    desc: 'Digital e-Agreement, MP e-Stamp reference, and OTP-gated token release on handover day.',
  },
];

export default function HomePage() {
  const router = useRouter();
  const { user, apiFetch } = useAuth();

  const [bhk, setBhk] = useState<BhkType | 'all'>('all');
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<LocalitySuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [maxRent, setMaxRent] = useState<number | null>(null);
  const [instantOnly, setInstantOnly] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [featured, setFeatured] = useState<SearchListingsResponse | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [localityStats, setLocalityStats] = useState<
    Record<string, { count: number; medianRentPaise: number }>
  >({});

  useEffect(() => {
    if (!user) {
      setSavedIds([]);
      return;
    }
    let active = true;
    void apiFetch('/api/v1/saved')
      .then((r) => (r.ok ? r.json() : null))
      .then((rows: Array<{ id: string }> | null) => {
        if (active && Array.isArray(rows)) setSavedIds(rows.map((x) => x.id));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiFetch, user]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSuggestions([]);
      return;
    }
    const ac = new AbortController();
    const timer = setTimeout(() => {
      void fetch(`${API_BASE}/api/v1/search/localities?q=${encodeURIComponent(trimmed)}`, {
        signal: ac.signal,
      })
        .then((r) => (r.ok ? r.json() : []))
        .then((rows: LocalitySuggestion[]) => {
          if (Array.isArray(rows)) setSuggestions(rows);
        })
        .catch(() => undefined);
    }, 180);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [query]);

  async function toggleSave(listingId: string) {
    if (!user) {
      router.push('/login');
      return;
    }
    const isSaved = savedIds.includes(listingId);
    setSavedIds((prev) =>
      isSaved ? prev.filter((id) => id !== listingId) : [...prev, listingId],
    );
    try {
      const res = await apiFetch(`/api/v1/saved/${listingId}/toggle`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error('save failed');
    } catch {
      setSavedIds((prev) =>
        isSaved ? [...prev, listingId] : prev.filter((id) => id !== listingId),
      );
    }
  }

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [searchRes, locRes] = await Promise.all([
          fetch(`${API_BASE}/api/v1/search/listings?limit=12`, {
            signal: AbortSignal.timeout(6000),
          }),
          fetch(`${API_BASE}/api/v1/localities`, {
            signal: AbortSignal.timeout(6000),
          }),
        ]);
        if (active && searchRes.ok) {
          setFeatured((await searchRes.json()) as SearchListingsResponse);
        }
        if (active && locRes.ok) {
          const rows = (await locRes.json()) as Array<{
            slug: string;
            count: number;
            medianRentPaise: number;
          }>;
          const map: Record<string, { count: number; medianRentPaise: number }> = {};
          for (const r of rows) map[r.slug] = { count: r.count, medianRentPaise: r.medianRentPaise };
          setLocalityStats(map);
        }
      } catch {
        // Keep hero fully usable when API is cold
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!mobileSearchOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileSearchOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileSearchOpen]);

  function handleSearch(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const sp = new URLSearchParams();
    if (query.trim()) sp.set('q', query.trim());
    if (bhk !== 'all') sp.set('bhk', bhk);
    if (maxRent) sp.set('maxRent', String(maxRent));
    if (instantOnly) sp.set('instantVisitOnly', 'true');
    router.push(`/explore${sp.toString() ? `?${sp.toString()}` : ''}`);
  }

  return (
    <div className="min-h-screen bg-[#f6f7fb]">
      {/* Calm Floating Navbar — Hick's Law: minimal cognitive load */}
      <header className="sticky top-0 z-30 border-b border-slate-900/[0.06] bg-[#f6f7fb]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandMark className="h-9 w-9 shrink-0 rounded-xl shadow-[0_6px_14px_-6px_rgba(49,46,129,0.65)]" />
            <div className="flex items-center gap-2">
              <span className="font-display text-[19px] font-extrabold tracking-[-0.03em] text-slate-950">
                KamraLelo
              </span>
              <span className="hidden rounded-full border border-[#3730a3]/20 bg-[#eef2ff] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.04em] text-[#25206b] sm:inline">
                Indore
              </span>
            </div>
          </Link>

          <form
            onSubmit={handleSearch}
            className="mx-4 hidden max-w-sm flex-1 items-center rounded-full border border-slate-200/90 bg-white px-3.5 py-1.5 shadow-sm transition focus-within:border-[#3730a3] focus-within:ring-2 focus-within:ring-[#3730a3]/10 lg:flex"
          >
            <Search className="mr-2 h-3.5 w-3.5 shrink-0 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search locality, 1BHK, budget..."
              aria-label="Quick search Indore homes"
              className="w-full bg-transparent text-xs font-medium text-slate-900 placeholder:text-slate-500 focus-visible:outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="ml-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </form>

          <nav aria-label="Primary navigation" className="flex items-center gap-1 sm:gap-1.5">
            <Link href="/explore" className={buttonClasses({ size: 'sm', variant: 'ghost', className: 'hidden sm:inline-flex' })}>
              Explore Map
            </Link>
            <Link href="/visits" className={buttonClasses({ size: 'sm', variant: 'ghost', className: 'hidden md:inline-flex' })}>
              Visits
            </Link>
            <Link href="/saved" className={buttonClasses({ size: 'sm', variant: 'ghost', className: 'hidden md:inline-flex gap-1.5' })}>
              Saved
              {savedIds.length > 0 && (
                <span className="rounded-full bg-[#3730a3] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white tabular-nums">
                  {savedIds.length}
                </span>
              )}
            </Link>
            <Link href="/inbox" className={buttonClasses({ size: 'sm', variant: 'ghost', className: 'hidden lg:inline-flex' })}>
              Inbox
            </Link>
            <Link href="/landlord" className={buttonClasses({ size: 'sm', variant: 'secondary', className: 'hidden sm:inline-flex' })}>
              List Property
            </Link>
            {user ? (
              <Link href="/account" className={buttonClasses({ size: 'sm', variant: 'primary' })}>
                <UserCircle2 className="h-4 w-4" />
                {(user.fullName ?? '').trim().split(/\s+/)[0] || 'Account'}
              </Link>
            ) : (
              <Link href="/login" className={buttonClasses({ size: 'sm', variant: 'primary' })}>
                Sign In
              </Link>
            )}
          </nav>
        </div>
      </header>

      {/* Airbnb-Style Mobile Search Pill + Icon Category Strip (< md only) */}
      <section className="border-b border-slate-900/[0.06] bg-white px-4 pb-2 pt-3 md:hidden">
        <h1 className="mb-2 font-display text-lg font-extrabold tracking-tight text-slate-950">
          Verified rooms &amp; flats in Indore
        </h1>
        <button
          type="button"
          onClick={() => setMobileSearchOpen(true)}
          className="flex w-full items-center gap-3 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-left shadow-[0_3px_14px_rgba(14,23,38,0.09)] active:scale-[0.99]"
        >
          <Search className="h-4 w-4 shrink-0 text-[#312e81]" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-bold text-slate-950">
              {query.trim() ? query.trim() : 'Where in Indore?'}
            </div>
            <div className="truncate text-[11px] font-medium text-slate-500">
              {bhk === 'all' ? 'Rooms & flats' : bhk.replace('_', ' ').toUpperCase()} ·{' '}
              {maxRent ? `≤ ₹${Math.round(maxRent / 1000)}k` : 'Any budget'}
              {instantOnly ? ' · Instant' : ''}
            </div>
          </div>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-700">
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </span>
        </button>

        <div className="no-scrollbar mt-3 flex gap-5 overflow-x-auto pb-1">
          {MOBILE_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            return (
              <Link
                key={cat.key}
                href={cat.href}
                className="flex shrink-0 flex-col items-center gap-1.5 border-b-2 border-transparent pb-1.5 text-slate-600 transition hover:border-[#312e81] hover:text-[#312e81]"
              >
                <Icon className="h-5 w-5" />
                <span className="text-[11px] font-semibold">{cat.label}</span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Full-Screen Mobile Search Sheet */}
      {mobileSearchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Search homes in Indore"
          className="fixed inset-0 z-50 flex flex-col bg-[#f6f7fb] md:hidden"
        >
          <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
            <span className="font-display text-sm font-bold text-slate-950">Search Indore Homes</span>
            <button
              type="button"
              aria-label="Close search"
              onClick={() => setMobileSearchOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <form
            onSubmit={(e) => {
              setMobileSearchOpen(false);
              handleSearch(e);
            }}
            className="flex flex-1 flex-col gap-5 overflow-y-auto p-4"
          >
            <div className="space-y-2 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-900/5">
              <label htmlFor="mobile-search-input" className="text-xs font-bold text-slate-900">
                Locality
              </label>
              <div className="flex items-center rounded-xl border border-slate-200 bg-[#f7f8fc] px-3.5 py-2.5">
                <Search className="mr-2.5 h-4 w-4 shrink-0 text-slate-500" />
                <input
                  id="mobile-search-input"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Vijay Nagar, Palasia, Bhawarkua..."
                  className="w-full bg-transparent text-sm font-medium text-slate-900 focus-visible:outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {INDORE_LOCALITIES.slice(0, 5).map((loc) => (
                  <button
                    key={loc.slug}
                    type="button"
                    onClick={() => setQuery(loc.name)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${query.toLowerCase() === loc.name.toLowerCase()
                        ? 'border-[#312e81] bg-[#eef2ff] text-[#1e1b4b]'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                  >
                    {loc.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-900/5">
              <div className="text-xs font-bold text-slate-900">Home Type</div>
              <div className="flex flex-wrap gap-2">
                {HERO_TABS.map((t) => (
                  <Chip key={t.key} active={bhk === t.key} onClick={() => setBhk(t.key)}>
                    {t.label}
                  </Chip>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-900/5">
              <div className="text-xs font-bold text-slate-900">Monthly Budget</div>
              <div className="flex flex-wrap gap-2 text-xs">
                {[
                  { label: '≤ ₹10k', value: 10000 },
                  { label: '≤ ₹15k', value: 15000 },
                  { label: '≤ ₹25k', value: 25000 },
                  { label: '≤ ₹40k', value: 40000 },
                ].map((b) => (
                  <button
                    key={b.value}
                    type="button"
                    onClick={() => setMaxRent((cur) => (cur === b.value ? null : b.value))}
                    className={`rounded-full border px-3.5 py-1.5 font-semibold tabular-nums ${maxRent === b.value
                        ? 'border-[#312e81] bg-[#eef2ff] text-[#1e1b4b]'
                        : 'border-slate-200 bg-white text-slate-700'
                      }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setInstantOnly((v) => !v)}
                className={`mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-bold ${instantOnly
                    ? 'border-amber-500 bg-amber-400 text-slate-950'
                    : 'border-amber-300/80 bg-amber-50 text-amber-900'
                  }`}
              >
                <Zap className="h-3.5 w-3.5" />
                Instant Visit Ready Only
              </button>
            </div>

            <div className="mt-auto flex items-center gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={() => {
                  setQuery('');
                  setBhk('all');
                  setMaxRent(null);
                  setInstantOnly(false);
                }}
              >
                Clear
              </Button>
              <Button type="submit" variant="primary" size="lg" className="flex-1">
                Find Homes
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Architectural Alabaster Hero — Desktop (>= md) intact */}
      <section className="rl-hero-surface hidden border-b border-slate-900/[0.06] px-4 pb-16 pt-12 md:block sm:px-6 sm:pb-20 sm:pt-16">
        <div className="mx-auto max-w-4xl text-center">
          <div className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-[#3730a3]/20 bg-white/90 px-3.5 py-1.5 text-[11px] font-semibold text-[#25206b] shadow-[0_1px_2px_rgba(14,23,38,0.04)] backdrop-blur sm:text-xs">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#3730a3]" />
            <span className="sm:hidden">Rooms &amp; Flats · Indore Pilot</span>
            <span className="hidden sm:inline">Verified Private Rooms &amp; Whole Flats · Indore Pilot</span>
          </div>

          <h1 className="mx-auto mt-4 max-w-3xl font-display text-[32px] font-extrabold leading-[1.08] tracking-[-0.035em] text-slate-950 sm:mt-6 sm:text-[54px]">
            Rent with calm,{' '}
            <span className="text-[#3730a3]">not broker chaos.</span>
          </h1>

          <p className="mx-auto mt-3 max-w-xl text-[14px] leading-relaxed text-slate-600 sm:mt-4 sm:text-[17px]">
            <span className="sm:hidden">True cost upfront, fresh listings, and guided 30-min visits across Indore.</span>
            <span className="hidden sm:inline">True monthly cost upfront, live availability checks, and guided 30-minute visits — built for Indore students, IT pros, and families.</span>
          </p>

          {/* Elevated Command Search Box (Nested 8-pt Radius Math: 24 outer, 14 inner) */}
          <form
            onSubmit={handleSearch}
            className="mx-auto mt-6 max-w-3xl space-y-3 rounded-[24px] border border-slate-900/[0.09] bg-white p-3.5 text-left shadow-[0_4px_10px_rgba(14,23,38,0.04),0_26px_60px_-20px_rgba(49,46,129,0.22)] sm:mt-8 sm:space-y-3.5 sm:p-5"
          >
            {/* Chunk 1: Home Type */}
            <div className="relative">
              <div className="flex gap-1.5 overflow-x-auto pb-0.5 pr-6">
                {HERO_TABS.map((t) => (
                  <Chip key={t.key} active={bhk === t.key} onClick={() => setBhk(t.key)}>
                    <span className="sm:hidden">{t.shortLabel}</span>
                    <span className="hidden sm:inline">{t.label}</span>
                  </Chip>
                ))}
              </div>
              <div className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-white to-transparent sm:hidden" />
            </div>

            {/* Chunk 2: Dominant Location Input + Live Autocomplete + Single Primary Action */}
            <div className="relative flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex flex-1 items-center rounded-[14px] border border-slate-200 bg-[#f7f8fc] px-3.5 py-2.5 transition-all focus-within:border-[#3730a3] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#3730a3]/10 sm:px-4 sm:py-3">
                <Search className="mr-2.5 h-[18px] w-[18px] shrink-0 text-slate-400 sm:mr-3" />
                <input
                  value={query}
                  aria-label="Search Indore locality"
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 160)}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setShowSuggestions(true);
                  }}
                  placeholder="Search Vijay Nagar, Palasia, Bhawarkua..."
                  className="w-full bg-transparent text-[14px] font-medium text-slate-900 placeholder:text-slate-600 focus-visible:outline-none sm:text-[15px]"
                />
                {showSuggestions && query.trim().length > 0 && (
                  <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1.5 shadow-xl">
                    {(suggestions.length > 0
                      ? suggestions
                      : INDORE_LOCALITIES.filter((l) =>
                        l.name.toLowerCase().includes(query.trim().toLowerCase()),
                      ).map((l) => ({
                        name: l.name,
                        city: 'Indore',
                        count: localityStats[l.slug]?.count ?? 0,
                        avgRentPaise: localityStats[l.slug]?.medianRentPaise ?? 0,
                      }))
                    )
                      .slice(0, 5)
                      .map((s) => (
                        <button
                          key={s.name}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setQuery(s.name);
                            setShowSuggestions(false);
                            const p = new URLSearchParams();
                            p.set('q', s.name);
                            if (bhk !== 'all') p.set('bhk', bhk);
                            if (maxRent) p.set('maxRent', String(maxRent));
                            if (instantOnly) p.set('instantVisitOnly', 'true');
                            router.push(`/explore?${p.toString()}`);
                          }}
                          className="flex w-full items-center justify-between px-4 py-2 text-left text-xs hover:bg-[#eef2ff]"
                        >
                          <span className="flex items-center gap-2 font-semibold text-slate-900">
                            <MapPin className="h-3.5 w-3.5 text-[#3730a3]" />
                            {s.name}
                          </span>
                          <span className="text-[11px] font-medium text-slate-500">
                            {s.count > 0 ? `${s.count} homes` : 'Explore area →'}
                          </span>
                        </button>
                      ))}
                  </div>
                )}
              </div>
              <Button type="submit" size="lg" variant="primary" className="shrink-0 sm:px-7">
                Find Homes
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>

            {/* Chunk 3: Budget Anchors (clean single row on mobile) + Instant Visit Pill */}
            <div className="flex flex-col gap-2 pt-0.5 text-xs sm:flex-row sm:items-center">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <span className="shrink-0 font-semibold text-slate-500">Budget:</span>
                {[
                  { label: '≤ ₹10k', value: 10000 },
                  { label: '≤ ₹15k', value: 15000 },
                  { label: '≤ ₹25k', value: 25000 },
                  { label: '≤ ₹40k', value: 40000 },
                ].map((b) => (
                  <button
                    key={b.value}
                    type="button"
                    onClick={() => setMaxRent((cur) => (cur === b.value ? null : b.value))}
                    className={`shrink-0 rounded-full border px-2.5 py-1 font-semibold tabular-nums transition-all sm:px-3 ${maxRent === b.value
                        ? 'border-[#3730a3] bg-[#eef2ff] text-[#25206b]'
                        : 'border-slate-200/90 bg-white text-slate-600 hover:border-[#3730a3]/40'
                      }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setInstantOnly((v) => !v)}
                className={`inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-full border px-3.5 py-1.5 font-bold transition-all sm:ml-auto sm:w-auto sm:py-1 ${instantOnly
                    ? 'border-amber-500 bg-amber-400 text-slate-950 shadow-sm'
                    : 'border-amber-300/80 bg-amber-50 text-amber-900 hover:bg-amber-100'
                  }`}
              >
                <Zap className="h-3.5 w-3.5" />
                Instant Visit Ready
              </button>
            </div>
          </form>

          {/* Subtle Calm Proof Line */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-slate-700">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#1e1b4b]" />
              Free to browse &amp; visit
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#1e1b4b]" />
              One-time fee on booking: 35% (Room) / 50% (Flat)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#1e1b4b]" />
              Duplicate photo checks on upload
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#1e1b4b]" />
              DPDP Act 2023 compliant
            </span>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-6 md:space-y-16 md:py-14 sm:px-6">
        {/* Prospect Theory Fear-Removal Trio (desktop first; shown after featured homes feel snappier) */}
        <section className="hidden gap-4 md:grid md:grid-cols-3">
          {TRUST_GUARANTEES.map((item) => {
            const Icon = item.icon;
            return (
              <Card
                key={item.title}
                className="group space-y-3 p-6 hover:-translate-y-0.5 hover:border-[#3730a3]/25 hover:shadow-[0_16px_32px_-16px_rgba(14,23,38,0.14)]"
              >
                <div className="flex items-start justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#eef2ff] text-[#3730a3]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-display text-2xl font-extrabold leading-none tracking-[-0.03em] text-slate-950">
                      {item.metric}
                    </div>
                    <div className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-slate-600">
                      {item.unit}
                    </div>
                  </div>
                </div>
                <div>
                  <h2 className="font-display text-base font-bold tracking-[-0.015em] text-slate-950">
                    {item.title}
                  </h2>
                  <p className="mt-1 text-[13px] leading-relaxed text-slate-600">{item.desc}</p>
                </div>
              </Card>
            );
          })}
        </section>

        {/* Featured Verified Homes */}
        <section className="space-y-6">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#1e1b4b]">
                Indore Pilot
              </div>
              <h2 className="mt-1 font-display text-2xl font-extrabold tracking-[-0.025em] text-slate-950 sm:text-[28px]">
                {featured && featured.items.length > 0
                  ? 'Featured homes in Indore'
                  : 'Onboarding Indore listings'}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {featured && featured.items.length > 0
                  ? 'Live listings published by owners — benchmarked once local medians build.'
                  : 'We are currently onboarding our first verified rooms and flats across Indore.'}
              </p>
            </div>
            <Link href="/explore" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
              Open Live Map
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {featured === null ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((idx) => (
                <Card key={idx} className="overflow-hidden rounded-2xl border-slate-900/[0.06] p-0">
                  <Skeleton className="h-48 w-full rounded-none sm:h-44" />
                  <div className="space-y-3 p-4">
                    <Skeleton className="h-3 w-28" />
                    <Skeleton className="h-5 w-4/5" />
                    <Skeleton className="h-3 w-2/3" />
                    <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                      <Skeleton className="h-5 w-24" />
                      <Skeleton className="h-4 w-12" />
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          ) : featured.items.length === 0 ? (
            <Card className="space-y-4 border-dashed border-slate-300/90 bg-white/80 p-10 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#eef2ff] text-[#3730a3]">
                <Sparkles className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-bold tracking-[-0.02em] text-slate-950">
                  Be the first verified home in Indore
                </h3>
                <p className="mx-auto max-w-md text-sm text-slate-600">
                  We&apos;re onboarding verified rooms &amp; flats across Vijay Nagar, Palasia, and Bhawarkua right now.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <Link href="/landlord/new" className={buttonClasses({ size: 'md', variant: 'primary' })}>
                  List a Property Free
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="/explore" className={buttonClasses({ size: 'md', variant: 'secondary' })}>
                  Explore Indore Map
                </Link>
              </div>
            </Card>
          ) : (
            <div className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:gap-5 sm:overflow-visible sm:pb-0 lg:grid-cols-3">
              {featured.items.slice(0, 6).map((item) => {
                const fairness = featured.priceFairnessById?.[item.id];
                const isSaved = savedIds.includes(item.id);
                const brokerSavingsPaise = Math.max(
                  0,
                  item.rentMonthlyPaise -
                  Math.round(item.rentMonthlyPaise * (item.isPrivateRoom ? 0.35 : 0.5)),
                );
                return (
                  <Link
                    key={item.id}
                    href={`/listings/${item.slug}`}
                    className="block w-[84vw] shrink-0 snap-start sm:w-auto sm:shrink"
                  >
                    <Card className="group flex h-full flex-col overflow-hidden rounded-2xl border-slate-900/[0.06] shadow-sm hover:-translate-y-1 hover:border-[#3730a3]/30 hover:shadow-[0_20px_40px_-18px_rgba(14,23,38,0.18)]">
                      <div className="relative">
                        <SwipePhotoCarousel
                          media={item.media}
                          title={item.title}
                          bhkLabel={item.bhkType === 'private_room' ? 'Room' : item.bhkType.toUpperCase()}
                          heightClass="h-48 sm:h-44"
                        />
                        <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap gap-1.5">
                          <Badge tone="verified" className="bg-white/95 text-[#25206b] shadow-sm">
                            {item.bhkType === 'private_room' ? 'Room' : item.bhkType.toUpperCase()}
                          </Badge>
                          {item.instantVisitReady && (
                            <Badge tone="live" className="border-amber-500/40 bg-amber-400 text-slate-950 shadow-sm">
                              <Zap className="h-3 w-3" />
                              Instant
                            </Badge>
                          )}
                        </div>
                        <button
                          type="button"
                          aria-label={isSaved ? 'Remove from saved' : 'Save listing'}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            void toggleSave(item.id);
                          }}
                          className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-slate-700 shadow-sm transition hover:scale-105 hover:text-rose-600"
                        >
                          <Heart
                            className={`h-4 w-4 ${isSaved ? 'fill-rose-500 text-rose-500' : ''}`}
                          />
                        </button>
                        <span className="pointer-events-none absolute bottom-3 right-3 z-10 rounded-full bg-white/95 px-2.5 py-0.5 text-xs font-extrabold text-slate-950 shadow-sm tabular-nums">
                          {formatPinPrice(item.rentMonthlyPaise)}
                        </span>
                      </div>
                      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                            <span className="flex items-center gap-1.5 font-semibold text-[#25206b]">
                              <span className="h-1.5 w-1.5 rounded-full bg-[#3730a3]" />
                              Freshness {item.freshnessScore}%
                            </span>
                            {fairness ? (
                              <span
                                className={`rounded-full px-2 py-0.5 font-semibold ${fairness.anomalySuspect
                                    ? 'bg-red-50 text-red-700'
                                    : fairness.diffPct <= -5
                                      ? 'bg-[#eef2ff] text-[#25206b]'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                              >
                                {fairness.label}
                              </span>
                            ) : (
                              brokerSavingsPaise > 0 && (
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">
                                  Save {formatPinPrice(brokerSavingsPaise)} vs broker
                                </span>
                              )
                            )}
                          </div>
                          <h3 className="mt-1.5 font-display text-[16px] font-bold leading-snug tracking-[-0.015em] text-slate-950 group-hover:text-[#3730a3]">
                            {item.title}
                          </h3>
                          <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{item.propertyName} · {item.locality}</span>
                          </p>
                        </div>
                        <div className="flex items-baseline justify-between border-t border-slate-100 pt-3 tabular-nums">
                          <div>
                            <span className="text-[17px] font-extrabold text-slate-950">
                              {formatInrFromPaise(item.rentMonthlyPaise)}
                            </span>
                            <span className="text-[11px] font-medium text-slate-600">
                              /mo {item.electricityBasis === 'included_in_rent' ? 'incl. elec.' : '+ elec.'} · Dep {formatPinPrice(item.depositPaise)}
                            </span>
                          </div>
                          <span className="text-xs font-bold text-[#3730a3]">View →</span>
                        </div>
                      </div>
                    </Card>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* Curated Collections (Amazon/Flipkart Merchandising Shelves) */}
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#3730a3]">
                Quick Collections
              </div>
              <h2 className="mt-1 font-display text-xl font-extrabold tracking-[-0.025em] text-slate-950 sm:text-2xl">
                Browse by what matters most
              </h2>
            </div>
            <Link href="/explore" className="text-xs font-bold text-[#3730a3] hover:underline">
              See all filters →
            </Link>
          </div>
          <div className="no-scrollbar flex snap-x snap-mandatory gap-3.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-3 sm:overflow-visible sm:pb-0">
            {[
              {
                title: 'Student Picks ≤ ₹10k',
                subtitle: 'Private rooms & 1RK near Bhawarkua & Geeta Bhawan',
                href: '/explore?maxRent=10000&bhk=private_room',
                badge: 'Budget Friendly',
                tone: 'bg-indigo-50 border-indigo-200/80 text-[#1e1b4b]',
              },
              {
                title: 'Instant 30-Min Visits',
                subtitle: 'Captain-ready homes you can tour today',
                href: '/explore?instantVisitOnly=true',
                badge: 'Fast Tour',
                tone: 'bg-amber-50 border-amber-200/80 text-amber-950',
              },
              {
                title: 'IT Hub Commute (Vijay Nagar)',
                subtitle: 'Furnished 1BHK & 2BHK near Brilliant & TCS',
                href: '/explore?q=Vijay+Nagar',
                badge: 'IT Corridor',
                tone: 'bg-emerald-50 border-emerald-200/80 text-emerald-950',
              },
            ].map((col) => (
              <Link
                key={col.title}
                href={col.href}
                className={`group flex w-[76vw] shrink-0 snap-start flex-col justify-between gap-3 rounded-2xl border p-4 transition hover:-translate-y-0.5 hover:shadow-md sm:w-auto ${col.tone}`}
              >
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide shadow-sm">
                    {col.badge}
                  </span>
                  <ArrowUpRight className="h-4 w-4 opacity-70 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold">{col.title}</h3>
                  <p className="mt-0.5 text-xs opacity-80">{col.subtitle}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Recently Viewed */}
        <RecentlyViewedStrip />

        {/* Miller's Law 4-Step Mental Model */}
        <section className="space-y-6">
          <div className="max-w-xl">
            <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#3730a3]">
              How It Works
            </div>
            <h2 className="mt-1 font-display text-2xl font-extrabold tracking-[-0.025em] text-slate-950 sm:text-[28px]">
              From search to keys in 4 calm steps
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {HOW_IT_WORKS.map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.step} className="space-y-3 p-5">
                  <div className="flex items-center justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#eceef6] text-slate-900">
                      <Icon className="h-4 w-4" />
                    </div>
                    <span className="font-mono text-xs font-bold text-slate-600 tabular-nums">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="font-display text-[15px] font-bold text-slate-950">{item.title}</h3>
                  <p className="text-xs leading-relaxed text-slate-600">{item.desc}</p>
                </Card>
              );
            })}
          </div>
        </section>

        {/* Indore Micro-Market Grid with Real Price Ranges */}
        <section className="space-y-6">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#3730a3]">
                Indore Neighbourhoods
              </div>
              <h2 className="mt-1 font-display text-2xl font-extrabold tracking-[-0.025em] text-slate-950 sm:text-[28px]">
                Explore by locality
              </h2>
            </div>
            <Link href="/tools/rent-estimator" className="text-xs font-bold text-[#3730a3] hover:underline">
              Check fair rent medians →
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {INDORE_LOCALITIES.map((loc) => {
              const stat = localityStats[loc.slug];
              return (
                <Link key={loc.slug} href={`/rooms-in/${loc.slug}`} className="block">
                  <Card className="group flex h-full flex-col justify-between gap-3 p-4 hover:-translate-y-0.5 hover:border-[#312e81]/35 hover:bg-white">
                    <div>
                      <div className="flex items-center justify-between">
                        <div className="font-display text-[15px] font-bold text-slate-950 group-hover:text-[#1e1b4b]">
                          {loc.name}
                        </div>
                        <ArrowUpRight className="h-4 w-4 text-slate-500 transition group-hover:text-[#1e1b4b]" />
                      </div>
                      <div className="mt-0.5 text-xs text-slate-600">{loc.tag}</div>
                    </div>
                    <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] tabular-nums">
                      <span className="font-semibold text-slate-700">
                        {stat && stat.count > 0
                          ? `${stat.count} live · med ${formatPinPrice(stat.medianRentPaise)}`
                          : 'No live listings yet'}
                      </span>
                      <span className="font-bold text-[#1e1b4b]">Explore</span>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Free Viral Utilities */}
        <section className="grid gap-4 md:grid-cols-2">
          <Link href="/tools/hra-receipt" className="block">
            <Card className="group flex h-full items-center justify-between gap-4 border-[#3730a3]/15 bg-gradient-to-br from-[#eef2ff]/70 to-white p-6 hover:-translate-y-0.5 hover:border-[#3730a3]/40">
              <div className="space-y-1.5">
                <Badge tone="verified">Free · Income-tax Act, 2025</Badge>
                <h3 className="font-display text-lg font-bold tracking-[-0.015em] text-slate-950">
                  HRA Rent Receipt Generator
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Generate printable monthly tax-saving PDF receipts in 15 seconds with auto PAN rules.
                </p>
              </div>
              <ArrowUpRight className="h-5 w-5 shrink-0 text-[#3730a3] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Card>
          </Link>
          <Link href="/tools/rent-estimator" className="block">
            <Card className="group flex h-full items-center justify-between gap-4 border-amber-200/80 bg-gradient-to-br from-amber-50/70 to-white p-6 hover:-translate-y-0.5 hover:border-amber-400">
              <div className="space-y-1.5">
                <Badge tone="live">Indore Pilot Tool</Badge>
                <h3 className="font-display text-lg font-bold tracking-[-0.015em] text-slate-950">
                  Fair Rent Estimator
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Verify whether a landlord&apos;s rent quote is fair before paying a single rupee.
                </p>
              </div>
              <ArrowUpRight className="h-5 w-5 shrink-0 text-amber-700 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Card>
          </Link>
        </section>

        {/* Peak-End Owner Acquisition Band */}
        <section className="overflow-hidden rounded-[28px] bg-[#1e1b4b] p-8 text-white shadow-[0_24px_60px_-24px_rgba(30,27,75,0.6)] sm:p-12">
          <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div className="max-w-xl space-y-2.5">
              <Badge tone="verified" className="border-white/20 bg-white/10 text-indigo-100">
                <ShieldCheck className="h-3.5 w-3.5" />
                For Indore Property Owners
              </Badge>
              <h2 className="font-display text-2xl font-extrabold tracking-[-0.025em] sm:text-3xl">
                Own a room or flat in Indore?
              </h2>
              <p className="text-sm leading-relaxed text-indigo-100/80">
                List in 60 seconds for free. We screen every tenant, shield your number from broker spam, and confirm visits only when you say yes.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/landlord/new" className={buttonClasses({ size: 'lg', variant: 'accent' })}>
                Post Your Property Free
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/landlord"
                className={buttonClasses({
                  size: 'lg',
                  variant: 'ghost',
                  className: 'text-white hover:bg-white/10 hover:text-white',
                })}
              >
                Owner Dashboard
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
