'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Home,
  KeyRound,
  Lock,
  MapPin,
  MessageSquare,
  PhoneOff,
  Search,
  ShieldCheck,
  Sparkles,
  UserCircle2,
  Zap,
} from 'lucide-react';
import type {
  BhkType,
  SearchListingsResponse,
} from '@roomrenter/contracts';
import { formatInrFromPaise, formatPinPrice, INDORE_LOCALITIES } from '@roomrenter/geo-utils';
import { Badge, Button, buttonClasses, Card, Chip } from '@roomrenter/ui';
import { RecentlyViewedStrip } from '../components/recently-viewed-strip';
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
  const { user } = useAuth();

  const [bhk, setBhk] = useState<BhkType | 'all'>('all');
  const [query, setQuery] = useState('');
  const [maxRent, setMaxRent] = useState<number | null>(null);
  const [instantOnly, setInstantOnly] = useState(false);
  const [featured, setFeatured] = useState<SearchListingsResponse | null>(null);
  const [localityStats, setLocalityStats] = useState<
    Record<string, { count: number; medianRentPaise: number }>
  >({});

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [searchRes, locRes] = await Promise.all([
          fetch(`${API_BASE}/api/v1/search/listings?limit=6`, {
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
    <div className="min-h-screen bg-[#f6f8f7]">
      {/* Calm Floating Navbar — Hick's Law: minimal cognitive load */}
      <header className="sticky top-0 z-30 border-b border-slate-900/[0.06] bg-[#f6f8f7]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0b6e63] text-white shadow-[0_6px_14px_-6px_rgba(11,110,99,0.65)] ring-1 ring-inset ring-white/20">
              <Home className="h-[18px] w-[18px]" />
            </div>
            <div className="flex items-center gap-2">
              <span className="font-display text-[19px] font-extrabold tracking-[-0.03em] text-slate-950">
                RoomLelo
              </span>
              <span className="hidden rounded-full border border-[#0b6e63]/20 bg-[#e6f4f1] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.04em] text-[#08564d] sm:inline">
                Indore
              </span>
            </div>
          </Link>

          <nav aria-label="Primary navigation" className="flex items-center gap-1 sm:gap-1.5">
            <Link href="/explore" className={buttonClasses({ size: 'sm', variant: 'ghost', className: 'hidden sm:inline-flex' })}>
              Explore Map
            </Link>
            <Link href="/visits" className={buttonClasses({ size: 'sm', variant: 'ghost', className: 'hidden md:inline-flex' })}>
              Visits
            </Link>
            <Link href="/saved" className={buttonClasses({ size: 'sm', variant: 'ghost', className: 'hidden md:inline-flex' })}>
              Saved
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
                {user.fullName.trim().split(/\s+/)[0] || 'Account'}
              </Link>
            ) : (
              <Link href="/login" className={buttonClasses({ size: 'sm', variant: 'primary' })}>
                Sign In
              </Link>
            )}
          </nav>
        </div>
      </header>

      {/* Architectural Alabaster Hero — High Trust, Zero Visual Noise */}
      <section className="rl-hero-surface border-b border-slate-900/[0.06] px-4 pb-10 pt-8 sm:px-6 sm:pb-20 sm:pt-16">
        <div className="mx-auto max-w-4xl text-center">
          <div className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-[#0b6e63]/20 bg-white/90 px-3.5 py-1.5 text-[11px] font-semibold text-[#08564d] shadow-[0_1px_2px_rgba(14,23,38,0.04)] backdrop-blur sm:text-xs">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#0b6e63]" />
            <span className="sm:hidden">Rooms &amp; Flats · Indore Pilot</span>
            <span className="hidden sm:inline">Verified Private Rooms &amp; Whole Flats · Indore Pilot</span>
          </div>

          <h1 className="mx-auto mt-4 max-w-3xl font-display text-[32px] font-extrabold leading-[1.08] tracking-[-0.035em] text-slate-950 sm:mt-6 sm:text-[54px]">
            Rent with calm,{' '}
            <span className="text-[#0b6e63]">not broker chaos.</span>
          </h1>

          <p className="mx-auto mt-3 max-w-xl text-[14px] leading-relaxed text-slate-600 sm:mt-4 sm:text-[17px]">
            <span className="sm:hidden">True cost upfront, fresh listings, and guided 30-min visits across Indore.</span>
            <span className="hidden sm:inline">True monthly cost upfront, live availability checks, and guided 30-minute visits — built for Indore students, IT pros, and families.</span>
          </p>

          {/* Elevated Command Search Box (Nested 8-pt Radius Math: 24 outer, 14 inner) */}
          <form
            onSubmit={handleSearch}
            className="mx-auto mt-6 max-w-3xl space-y-3 rounded-[24px] border border-slate-900/[0.09] bg-white p-3.5 text-left shadow-[0_4px_10px_rgba(14,23,38,0.04),0_26px_60px_-20px_rgba(11,110,99,0.22)] sm:mt-8 sm:space-y-3.5 sm:p-5"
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

            {/* Chunk 2: Dominant Location Input + Single Primary Action */}
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="flex flex-1 items-center rounded-[14px] border border-slate-200 bg-[#f8faf9] px-3.5 py-2.5 transition-all focus-within:border-[#0b6e63] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#0b6e63]/10 sm:px-4 sm:py-3">
                <Search className="mr-2.5 h-[18px] w-[18px] shrink-0 text-slate-400 sm:mr-3" />
                <input
                  value={query}
                  aria-label="Search Indore locality"
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search Vijay Nagar, Palasia..."
                  className="w-full bg-transparent text-[14px] font-medium text-slate-900 placeholder:text-slate-600 focus-visible:outline-none sm:text-[15px]"
                />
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
                    className={`shrink-0 rounded-full border px-2.5 py-1 font-semibold tabular-nums transition-all sm:px-3 ${
                      maxRent === b.value
                        ? 'border-[#0b6e63] bg-[#e6f4f1] text-[#08564d]'
                        : 'border-slate-200/90 bg-white text-slate-600 hover:border-[#0b6e63]/40'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setInstantOnly((v) => !v)}
                className={`inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-full border px-3.5 py-1.5 font-bold transition-all sm:ml-auto sm:w-auto sm:py-1 ${
                  instantOnly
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
              <CheckCircle2 className="h-3.5 w-3.5 text-[#064c44]" />
              Free to browse &amp; visit
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#064c44]" />
              One-time fee on booking: 35% (Room) / 50% (Flat)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#064c44]" />
              Duplicate photo checks on upload
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#064c44]" />
              DPDP Act 2023 compliant
            </span>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-6xl space-y-16 px-4 py-14 sm:px-6">
        {/* Prospect Theory Fear-Removal Trio (Quantified Guarantees) */}
        <section className="grid gap-4 md:grid-cols-3">
          {TRUST_GUARANTEES.map((item) => {
            const Icon = item.icon;
            return (
              <Card
                key={item.title}
                className="group space-y-3 p-6 hover:-translate-y-0.5 hover:border-[#0b6e63]/25 hover:shadow-[0_16px_32px_-16px_rgba(14,23,38,0.14)]"
              >
                <div className="flex items-start justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#e6f4f1] text-[#0b6e63]">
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
              <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#064c44]">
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

          {featured && featured.items.length === 0 ? (
            <Card className="space-y-4 border-dashed border-slate-300/90 bg-white/80 p-10 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e6f4f1] text-[#0b6e63]">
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
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {featured?.items.map((item) => {
                const fairness = featured.priceFairnessById?.[item.id];
                return (
                  <Link key={item.id} href={`/listings/${item.slug}`}>
                    <Card className="group flex h-full flex-col overflow-hidden hover:-translate-y-1 hover:border-[#0b6e63]/30 hover:shadow-[0_20px_40px_-18px_rgba(14,23,38,0.18)]">
                      <div className="relative flex h-44 items-end justify-between bg-gradient-to-br from-slate-900 via-slate-800 to-[#0b6e63] p-4 text-white">
                        {item.media[0]?.url &&
                          !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(item.media[0].url) && (
                          <img
                            src={item.media[0].url}
                            alt={item.title}
                            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105"
                          />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent" />
                        <div className="relative z-10 flex flex-wrap gap-1.5">
                          <Badge tone="verified" className="bg-white/95 text-[#08564d]">
                            {item.bhkType === 'private_room' ? 'Room' : item.bhkType.toUpperCase()}
                          </Badge>
                          {item.instantVisitReady && (
                            <Badge tone="live" className="bg-amber-400 text-slate-950 border-amber-500/40">
                              <Zap className="h-3 w-3" />
                              Instant
                            </Badge>
                          )}
                        </div>
                        <span className="relative z-10 rounded-full bg-white px-3 py-1 text-xs font-extrabold text-slate-950 shadow-sm tabular-nums">
                          {formatPinPrice(item.rentMonthlyPaise)}
                        </span>
                      </div>
                      <div className="flex flex-1 flex-col justify-between gap-3.5 p-4">
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                            <span className="flex items-center gap-1.5 font-semibold text-[#08564d]">
                              <span className="h-1.5 w-1.5 rounded-full bg-[#0b6e63]" />
                              Freshness {item.freshnessScore}%
                            </span>
                            {fairness && (
                              <span
                                className={`rounded-full px-2 py-0.5 font-semibold ${
                                  fairness.anomalySuspect
                                    ? 'bg-red-50 text-red-700'
                                    : fairness.diffPct <= -5
                                      ? 'bg-[#e6f4f1] text-[#08564d]'
                                      : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {fairness.label}
                              </span>
                            )}
                          </div>
                          <h3 className="mt-1.5 font-display text-[16px] font-bold leading-snug tracking-[-0.015em] text-slate-950 group-hover:text-[#0b6e63]">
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
                            <span className="text-[11px] font-medium text-slate-500">
                              /mo · {formatInrFromPaise(item.rentMonthlyPaise + item.maintenancePaise)} {item.electricityBasis === 'included_in_rent' ? '(incl. elec.)' : '+ elec.'}
                            </span>
                          </div>
                          <span className="text-xs font-bold text-[#0b6e63]">View →</span>
                        </div>
                      </div>
                    </Card>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* Recently Viewed */}
        <RecentlyViewedStrip />

        {/* Miller's Law 4-Step Mental Model */}
        <section className="space-y-6">
          <div className="max-w-xl">
            <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#0b6e63]">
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
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#eef2f0] text-slate-900">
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
              <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#0b6e63]">
                Indore Neighbourhoods
              </div>
              <h2 className="mt-1 font-display text-2xl font-extrabold tracking-[-0.025em] text-slate-950 sm:text-[28px]">
                Explore by locality
              </h2>
            </div>
            <Link href="/tools/rent-estimator" className="text-xs font-bold text-[#0b6e63] hover:underline">
              Check fair rent medians →
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {INDORE_LOCALITIES.map((loc) => {
              const stat = localityStats[loc.slug];
              return (
                <Link key={loc.slug} href={`/rooms-in/${loc.slug}`}>
                  <Card className="group flex h-full flex-col justify-between gap-3 p-4 hover:-translate-y-0.5 hover:border-[#085f55]/35 hover:bg-white">
                    <div>
                      <div className="flex items-center justify-between">
                        <div className="font-display text-[15px] font-bold text-slate-950 group-hover:text-[#064c44]">
                          {loc.name}
                        </div>
                        <ArrowUpRight className="h-4 w-4 text-slate-500 transition group-hover:text-[#064c44]" />
                      </div>
                      <div className="mt-0.5 text-xs text-slate-600">{loc.tag}</div>
                    </div>
                    <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] tabular-nums">
                      <span className="font-semibold text-slate-700">
                        {stat && stat.count > 0
                          ? `${stat.count} live · med ${formatPinPrice(stat.medianRentPaise)}`
                          : 'No live listings yet'}
                      </span>
                      <span className="font-bold text-[#064c44]">Explore</span>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Free Viral Utilities */}
        <section className="grid gap-4 md:grid-cols-2">
          <Link href="/tools/hra-receipt">
            <Card className="group flex h-full items-center justify-between gap-4 border-[#0b6e63]/15 bg-gradient-to-br from-[#e6f4f1]/70 to-white p-6 hover:-translate-y-0.5 hover:border-[#0b6e63]/40">
              <div className="space-y-1.5">
                <Badge tone="verified">Free · Income-tax Act, 2025</Badge>
                <h3 className="font-display text-lg font-bold tracking-[-0.015em] text-slate-950">
                  HRA Rent Receipt Generator
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Generate printable monthly tax-saving PDF receipts in 15 seconds with auto PAN rules.
                </p>
              </div>
              <ArrowUpRight className="h-5 w-5 shrink-0 text-[#0b6e63] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Card>
          </Link>
          <Link href="/tools/rent-estimator">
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
        <section className="overflow-hidden rounded-[28px] bg-[#0b2a27] p-8 text-white shadow-[0_24px_60px_-24px_rgba(11,42,39,0.6)] sm:p-12">
          <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div className="max-w-xl space-y-2.5">
              <Badge tone="verified" className="border-white/20 bg-white/10 text-teal-100">
                <ShieldCheck className="h-3.5 w-3.5" />
                For Indore Property Owners
              </Badge>
              <h2 className="font-display text-2xl font-extrabold tracking-[-0.025em] sm:text-3xl">
                Own a room or flat in Indore?
              </h2>
              <p className="text-sm leading-relaxed text-teal-100/80">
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
