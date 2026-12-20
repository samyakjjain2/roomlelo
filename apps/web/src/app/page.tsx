'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Clock,
  Home,
  Lock,
  MapPin,
  PhoneOff,
  Search,
  ShieldCheck,
  UserCircle2,
  Zap,
} from 'lucide-react';
import type {
  BhkType,
  SearchListingsResponse,
} from '@roomrenter/contracts';
import { formatInrFromPaise, formatPinPrice } from '@roomrenter/geo-utils';
import { Badge, Button, Card, Chip } from '@roomrenter/ui';
import { RecentlyViewedStrip } from '../components/recently-viewed-strip';
import { useAuth } from '../lib/auth-context';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

const HERO_TABS: Array<{ key: BhkType | 'all'; label: string }> = [
  { key: 'all', label: 'All Homes' },
  { key: 'private_room', label: 'Private Room' },
  { key: '1rk', label: '1RK / Studio' },
  { key: '1bhk', label: '1BHK' },
  { key: '2bhk', label: '2BHK' },
  { key: '3bhk', label: '3BHK+' },
];

const LOCALITY_CARDS = [
  { slug: 'vijay-nagar', name: 'Vijay Nagar', tag: 'IT & Corporate Hub' },
  { slug: 'bhawarkua', name: 'Bhawarkua', tag: 'Students & Coaching' },
  { slug: 'palasia', name: 'Palasia', tag: 'Central Indore' },
  { slug: 'saket-nagar', name: 'Saket Nagar', tag: 'Quiet Residential' },
  { slug: 'scheme-54', name: 'Scheme 54', tag: 'Cafes & Offices' },
  { slug: 'scheme-78', name: 'Scheme 78', tag: 'Modern Apartments' },
  { slug: 'super-corridor', name: 'Super Corridor', tag: 'TCS / Infosys Zone' },
  { slug: 'sudama-nagar', name: 'Sudama Nagar', tag: 'Family & Budget' },
];

export default function HomePage() {
  const router = useRouter();
  const { user } = useAuth();

  const [bhk, setBhk] = useState<BhkType | 'all'>('all');
  const [query, setQuery] = useState('');
  const [maxRent, setMaxRent] = useState<number | null>(null);
  const [instantOnly, setInstantOnly] = useState(false);
  const [featured, setFeatured] = useState<SearchListingsResponse | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/v1/search/listings?limit=6`);
        if (res.ok) setFeatured((await res.json()) as SearchListingsResponse);
      } catch {
        // gracefully keep hero usable
      }
    })();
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
    <div className="min-h-screen bg-slate-50">
      {/* Clean Consumer Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm">
              <Home className="h-5 w-5" />
            </div>
            <div>
              <span className="font-display text-lg font-bold tracking-tight text-slate-900">
                RoomRenter
              </span>
              <span className="ml-2 hidden rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-700 sm:inline">
                Indore
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-1.5 sm:gap-2">
            <Link href="/explore" className="hidden sm:block">
              <Button size="sm" variant="ghost">Explore Map</Button>
            </Link>
            <Link href="/visits" className="hidden md:block">
              <Button size="sm" variant="ghost">Visits</Button>
            </Link>
            <Link href="/saved" className="hidden md:block">
              <Button size="sm" variant="ghost">Saved</Button>
            </Link>
            <Link href="/inbox" className="hidden lg:block">
              <Button size="sm" variant="ghost">Inbox</Button>
            </Link>
            <Link href="/landlord" className="hidden sm:block">
              <Button size="sm" variant="secondary">List Property</Button>
            </Link>
            {user ? (
              <Link href="/account">
                <Button size="sm" variant="primary">
                  <UserCircle2 className="h-4 w-4" />
                  {user.fullName.split(' ')[0]}
                </Button>
              </Link>
            ) : (
              <Link href="/login">
                <Button size="sm" variant="primary">Sign In</Button>
              </Link>
            )}
          </nav>
        </div>
      </header>

      {/* Consumer Hero + Search Box */}
      <section className="border-b border-teal-100 bg-gradient-to-br from-teal-800 via-teal-700 to-emerald-700 px-4 py-12 text-white sm:px-6 sm:py-16">
        <div className="mx-auto max-w-4xl space-y-6 text-center">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1 text-xs font-medium backdrop-blur">
            <ShieldCheck className="h-3.5 w-3.5 text-amber-300" />
            Zero broker spam · Freshness verified · Escrow protected
          </div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-5xl">
            Find your next room or flat,{' '}
            <span className="text-amber-300">without the chaos.</span>
          </h1>
          <p className="mx-auto max-w-2xl text-sm text-teal-50/90 sm:text-base">
            Every home shows true monthly cost upfront, live availability confirmation,
            and Uber-style instant visit dispatch — with zero advance UPI scams.
          </p>

          {/* Elevated Search Card */}
          <form
            onSubmit={handleSearch}
            className="mx-auto max-w-3xl space-y-3 rounded-3xl bg-white p-4 text-left text-slate-900 shadow-2xl sm:p-5"
          >
            {/* Room / Flat Tabs */}
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {HERO_TABS.map((t) => (
                <Chip key={t.key} active={bhk === t.key} onClick={() => setBhk(t.key)}>
                  {t.label}
                </Chip>
              ))}
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="flex flex-1 items-center rounded-2xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 focus-within:border-teal-600 focus-within:bg-white focus-within:ring-2 focus-within:ring-teal-500/20">
                <Search className="mr-2.5 h-5 w-5 shrink-0 text-slate-400" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Try Vijay Nagar, Bhawarkua, Palasia, Saket Nagar..."
                  className="w-full bg-transparent text-sm font-medium outline-none placeholder:text-slate-400"
                />
              </div>
              <Button type="submit" size="lg" variant="primary" className="shrink-0 sm:px-8">
                Search Homes
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="font-medium text-slate-500">Quick budget:</span>
              {[
                { label: 'Under ₹15k', value: 15000 },
                { label: 'Under ₹25k', value: 25000 },
                { label: 'Under ₹40k', value: 40000 },
              ].map((b) => (
                <button
                  key={b.value}
                  type="button"
                  onClick={() => setMaxRent((cur) => (cur === b.value ? null : b.value))}
                  className={`rounded-full border px-3 py-1 font-medium transition ${
                    maxRent === b.value
                      ? 'border-teal-600 bg-teal-50 text-teal-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-teal-300'
                  }`}
                >
                  {b.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setInstantOnly((v) => !v)}
                className={`ml-auto inline-flex items-center gap-1 rounded-full border px-3 py-1 font-semibold transition ${
                  instantOnly
                    ? 'border-amber-500 bg-amber-100 text-amber-950'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-amber-400'
                }`}
              >
                <Zap className="h-3.5 w-3.5 text-amber-500" />
                Instant Visit Ready
              </button>
            </div>
          </form>
        </div>
      </section>

      <main className="mx-auto max-w-6xl space-y-12 px-4 py-12 sm:px-6">
        {/* Trust Trio (Directly fixes top 99acres complaints) */}
        <section className="grid gap-4 md:grid-cols-3">
          {[
            {
              icon: PhoneOff,
              title: 'Zero Spam Calls',
              desc: 'Your real phone number stays hidden behind masked virtual calls & PII-redacted chat until you book.',
            },
            {
              icon: Clock,
              title: 'Freshness Verified',
              desc: 'No stale ghost listings. Unconfirmed homes auto-pause and duplicate or >40% bait prices get flagged.',
            },
            {
              icon: Lock,
              title: 'Escrow Deposit Shield',
              desc: 'Never send advance UPI to strangers to visit. Tokens sit in regulated escrow until move-in OTP verification.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.title} className="space-y-2 p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="font-display text-base font-bold text-slate-900">{item.title}</h2>
                <p className="text-xs leading-relaxed text-slate-500">{item.desc}</p>
              </Card>
            );
          })}
        </section>

        {/* Featured Verified Homes */}
        <section className="space-y-5">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                Verified Homes Ready Now
              </h2>
              <p className="text-sm text-slate-500">
                Live pricing compared against area medians so you know a fair deal immediately.
              </p>
            </div>
            <Link href="/explore">
              <Button variant="secondary" size="sm">
                View All on Map →
              </Button>
            </Link>
          </div>

          {featured && featured.items.length === 0 ? (
            <Card className="space-y-3 border-dashed border-slate-300 bg-white p-8 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-600">
                <Home className="h-6 w-6" />
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900">
                Now launching in Indore!
              </h3>
              <p className="mx-auto max-w-md text-xs text-slate-500">
                All demo data has been cleared. Be the first owner to list a verified room or flat
                in Vijay Nagar, Bhawarkua, Palasia, Saket Nagar, or anywhere in Indore.
              </p>
              <Link href="/landlord/new" className="inline-block">
                <Button size="md" variant="primary">
                  Post Your First Room / Flat →
                </Button>
              </Link>
            </Card>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {featured?.items.map((item) => {
              const fairness = featured.priceFairnessById?.[item.id];
              return (
                <Link key={item.id} href={`/listings/${item.slug}`}>
                  <Card className="group flex h-full flex-col overflow-hidden transition hover:border-teal-300 hover:shadow-lg">
                    <div className="relative flex h-40 items-end justify-between bg-gradient-to-br from-slate-800 via-slate-700 to-teal-800 p-4 text-white">
                      {item.media[0]?.url && (
                        <img
                          src={item.media[0].url}
                          alt={item.title}
                          className="absolute inset-0 h-full w-full object-cover transition group-hover:scale-105"
                        />
                      )}
                      <div className="relative z-10 flex flex-wrap gap-1.5">
                        <Badge tone="verified">
                          {item.bhkType === 'private_room' ? 'Room' : item.bhkType.toUpperCase()}
                        </Badge>
                        {item.instantVisitReady && (
                          <Badge tone="live">
                            <Zap className="h-3 w-3" />
                            Instant
                          </Badge>
                        )}
                      </div>
                      <span className="relative z-10 rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-slate-900 shadow tabular-nums">
                        {formatPinPrice(item.rentMonthlyPaise)}
                      </span>
                    </div>
                    <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                          <span className="flex items-center gap-1 font-medium text-emerald-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            Owner · Freshness {item.freshnessScore}%
                          </span>
                          {fairness && (
                            <span
                              className={`rounded-full px-2 py-0.5 font-semibold ${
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
                        </div>
                        <h3 className="mt-1.5 font-display text-base font-bold text-slate-900 group-hover:text-teal-700">
                          {item.title}
                        </h3>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                          <MapPin className="h-3.5 w-3.5" />
                          {item.propertyName} · {item.locality}
                        </p>
                      </div>
                      <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 tabular-nums">
                        <div>
                          <span className="text-base font-bold text-slate-900">
                            {formatInrFromPaise(item.rentMonthlyPaise)}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            /mo · Total {formatInrFromPaise(item.rentMonthlyPaise + item.maintenancePaise)}
                          </span>
                        </div>
                        <span className="text-xs font-semibold text-teal-700">View →</span>
                      </div>
                    </div>
                  </Card>
                </Link>
              );
            })}
            </div>
          )}
        </section>

        {/* Recently Viewed (localStorage) */}
        <RecentlyViewedStrip />

        {/* Free Viral SEO Utilities */}
        <section className="grid gap-4 md:grid-cols-2">
          <Link href="/tools/hra-receipt">
            <Card className="flex h-full items-center justify-between gap-4 border-teal-100 bg-gradient-to-r from-teal-50 to-white p-5 transition hover:border-teal-400">
              <div>
                <Badge tone="verified">Free Utility · Sec 10(13A)</Badge>
                <h3 className="mt-1.5 font-display text-base font-bold text-slate-900">
                  HRA Rent Receipt Generator
                </h3>
                <p className="text-xs text-slate-500">
                  Create printable monthly PDF receipts in 15 seconds (auto PAN check).
                </p>
              </div>
              <span className="shrink-0 text-sm font-bold text-teal-700">Open →</span>
            </Card>
          </Link>
          <Link href="/tools/rent-estimator">
            <Card className="flex h-full items-center justify-between gap-4 border-amber-100 bg-gradient-to-r from-amber-50 to-white p-5 transition hover:border-amber-400">
              <div>
                <Badge tone="live">Live Indore Data</Badge>
                <h3 className="mt-1.5 font-display text-base font-bold text-slate-900">
                  Fair Rent Estimator
                </h3>
                <p className="text-xs text-slate-500">
                  Check if a landlord&apos;s quote is overpriced before you sign.
                </p>
              </div>
              <span className="shrink-0 text-sm font-bold text-amber-700">Check →</span>
            </Card>
          </Link>
        </section>

        {/* Explore by Locality (SEO Hubs) */}
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Explore Popular Indore Localities
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
            {LOCALITY_CARDS.map((loc) => (
              <Link key={loc.slug} href={`/rooms-in/${loc.slug}`}>
                <Card className="h-full space-y-1 p-4 transition hover:border-teal-400 hover:bg-teal-50/40">
                  <div className="font-display text-sm font-bold text-slate-900">{loc.name}</div>
                  <div className="text-xs text-slate-500">{loc.tag}</div>
                  <div className="pt-1 text-[11px] font-semibold text-teal-700">Browse homes →</div>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-slate-500 sm:px-6">
          <div className="font-medium text-slate-700">
            RoomRenter · Verified Private Rooms &amp; Flats (Zero Broker Spam)
          </div>
          <div className="flex flex-wrap gap-4">
            <Link href="/explore" className="hover:text-teal-700">Explore Map</Link>
            <Link href="/tools/hra-receipt" className="hover:text-teal-700">HRA Receipts</Link>
            <Link href="/tools/rent-estimator" className="hover:text-teal-700">Rent Estimator</Link>
            <Link href="/landlord" className="hover:text-teal-700">Landlord Portal</Link>
            <Link href="/captain" className="hover:text-teal-700">Visit Captain</Link>
            <Link href="/vault" className="hover:text-teal-700">Escrow Vault</Link>
            <Link href="/admin" className="hover:text-teal-700">Admin Console</Link>
            <Link href="/status" className="hover:text-teal-700">System Status</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
