'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Calculator, MapPin, TrendingDown, TrendingUp } from 'lucide-react';
import type { BhkType, Furnishing, SearchListingsResponse } from '@roomrenter/contracts';
import { formatInrFromPaise, INDORE_LOCALITIES, normalizeLocalityHubName } from '@roomrenter/geo-utils';
import { Badge, buttonClasses, Card, Chip } from '@roomrenter/ui';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

const LOCALITIES = ['All Indore', ...INDORE_LOCALITIES.map((l) => l.name)];

const BHK_OPTIONS: Array<{ key: BhkType; label: string }> = [
  { key: 'private_room', label: 'Private Room' },
  { key: '1rk', label: '1RK' },
  { key: '1bhk', label: '1BHK' },
  { key: '2bhk', label: '2BHK' },
  { key: '3bhk', label: '3BHK' },
];

export default function FairRentEstimatorPage() {
  const [locality, setLocality] = useState('Vijay Nagar');
  const [bhk, setBhk] = useState<BhkType>('1bhk');
  const [furnishing, setFurnishing] = useState<Furnishing>('semi_furnished');
  const [quotedRent, setQuotedRent] = useState(12000);
  const [data, setData] = useState<SearchListingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/v1/search/listings?limit=50`, {
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as SearchListingsResponse;
        if (active) setData(json);
      } catch {
        if (active) setError('Could not load live Indore market data right now. Please try again.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const estimate = useMemo(() => {
    const all = data?.items ?? [];
    if (all.length === 0) return null;

    // Filter by BHK first, then normalized locality hub if comps exist
    const bhkMatches = all.filter((x) => x.bhkType === bhk);
    const targetHub = normalizeLocalityHubName(locality).toLowerCase();
    const localMatches =
      locality === 'All Indore'
        ? bhkMatches
        : bhkMatches.filter((x) => normalizeLocalityHubName(x.locality).toLowerCase() === targetHub);

    const pool = localMatches.length > 0 ? localMatches : bhkMatches;
    if (pool.length === 0) return null;
    const rents = pool.map((x) => x.rentMonthlyPaise / 100).sort((a, b) => a - b);
    const mid = Math.floor(rents.length / 2);
    const baseMedian =
      rents.length % 2 === 1 ? rents[mid]! : (rents[mid - 1]! + rents[mid]!) / 2;

    // Furnishing adjustment factor
    const furnFactor = furnishing === 'fully_furnished' ? 1.12 : furnishing === 'unfurnished' ? 0.88 : 1;
    const fairMid = Math.round((baseMedian * furnFactor) / 500) * 500;
    const low = Math.round((fairMid * 0.88) / 500) * 500;
    const high = Math.round((fairMid * 1.12) / 500) * 500;
    const diffPct = Math.round(((quotedRent - fairMid) / Math.max(1, fairMid)) * 100);

    const cheaperComps = pool
      .filter((x) => x.rentMonthlyPaise / 100 <= fairMid * 1.05)
      .slice(0, 3);

    return {
      sampleSize: pool.length,
      usedLocality: localMatches.length > 0,
      low,
      fairMid,
      high,
      diffPct,
      cheaperComps,
    };
  }, [bhk, data?.items, furnishing, locality, quotedRent]);

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
              <ArrowLeft className="h-4 w-4" />
              Home
            </Link>
            <span className="text-slate-300">|</span>
            <span className="flex items-center gap-1.5 font-display text-sm font-bold text-slate-900">
              <Calculator className="h-4 w-4 text-indigo-700" />
              Fair Rent Estimator
            </span>
          </div>
          <Link href="/explore" className={buttonClasses({ size: 'sm', variant: 'secondary' })}>
            Explore Map
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <div className="space-y-1">
          <Badge tone={estimate ? 'verified' : 'warning'}>
            {estimate
              ? `Indore Pilot · ${estimate.sampleSize} ${estimate.usedLocality ? locality : 'Citywide'} Listing${estimate.sampleSize > 1 ? 's' : ''}`
              : loading
                ? 'Loading Indore Market Data...'
                : 'Indore Pilot · Building Live Data'}
          </Badge>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Am I overpaying rent?
          </h1>
          <p className="text-sm text-slate-500">
            Compare any landlord&apos;s quote against verified KamraLelo medians before you sign.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <Card className="space-y-4 p-5">
            <div>
              <label htmlFor="rent-locality" className="mb-1.5 block text-xs font-semibold text-slate-700">Locality</label>
              <select
                id="rent-locality"
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              >
                {LOCALITIES.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Home Type</label>
              <div className="flex flex-wrap gap-1.5">
                {BHK_OPTIONS.map((o) => (
                  <Chip key={o.key} active={bhk === o.key} onClick={() => setBhk(o.key)}>
                    {o.label}
                  </Chip>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Furnishing</label>
              <div className="flex flex-wrap gap-1.5">
                {(['unfurnished', 'semi_furnished', 'fully_furnished'] as const).map((f) => (
                  <Chip key={f} active={furnishing === f} onClick={() => setFurnishing(f)}>
                    {f.replace('_', ' ')}
                  </Chip>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="rent-quoted-slider" className="mb-1 flex justify-between text-xs font-semibold text-slate-700">
                <span>Quoted / Current Rent</span>
                <span className="text-[#1e1b4b] tabular-nums">{formatInrFromPaise(quotedRent * 100)}/mo</span>
              </label>
              <input
                id="rent-quoted-slider"
                type="range"
                min={3000}
                max={65000}
                step={500}
                value={quotedRent}
                onChange={(e) => setQuotedRent(Number(e.target.value))}
                className="w-full accent-indigo-800"
              />
            </div>
          </Card>

          {/* Estimate Result */}
          <Card className="flex flex-col justify-between gap-4 p-6">
            {estimate ? (
              <>
                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Estimated Fair Rent Range ({estimate.usedLocality ? locality : 'Indore BHK benchmark'})
                  </div>
                  <div className="font-display text-3xl font-extrabold text-slate-900 tabular-nums">
                    {formatInrFromPaise(estimate.low * 100)} – {formatInrFromPaise(estimate.high * 100)}
                  </div>
                  <p className="text-xs text-slate-500">
                    Fair midpoint: <strong>{formatInrFromPaise(estimate.fairMid * 100)}/mo</strong> based on{' '}
                    {estimate.sampleSize} verified listing{estimate.sampleSize === 1 ? '' : 's'}.
                  </p>
                </div>

                <div
                  className={`rounded-2xl border p-4 text-sm font-medium ${
                    estimate.diffPct > 12
                      ? 'border-red-200 bg-red-50 text-red-800'
                      : estimate.diffPct < -12
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-indigo-200 bg-indigo-50 text-indigo-950'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold">
                    {estimate.diffPct > 12 ? (
                      <TrendingUp className="h-4 w-4" />
                    ) : (
                      <TrendingDown className="h-4 w-4" />
                    )}
                    {estimate.diffPct > 12
                      ? `Likely overpaying by ${estimate.diffPct}%`
                      : estimate.diffPct < -12
                        ? `Great deal! ${Math.abs(estimate.diffPct)}% below fair value (verify in person)`
                        : 'Fair market rent!'}
                  </div>
                  <p className="mt-1 text-xs opacity-90">
                    Tip: Always check maintenance + electricity basis on top of base rent.
                  </p>
                </div>

                <Link
                  href={`/explore?bhk=${bhk}&maxRent=${estimate.high}${locality !== 'All Indore' ? `&q=${encodeURIComponent(locality)}` : ''}`}
                  className={buttonClasses({ variant: 'primary', className: 'w-full' })}
                >
                  Browse Verified Homes ≤ {formatInrFromPaise(estimate.high * 100)}
                </Link>
              </>
            ) : loading ? (
              <div className="space-y-2 text-center text-sm text-slate-600">
                <p>Loading live Indore rent benchmarks...</p>
              </div>
            ) : error ? (
              <div className="space-y-2 text-center text-sm text-red-800">
                <p>{error}</p>
              </div>
            ) : (
              <div className="space-y-3 text-center text-sm text-slate-500">
                <p>No live Indore listings posted yet for fair-rent calculation.</p>
                <Link href="/landlord/new" className={buttonClasses({ size: 'sm', variant: 'primary' })}>
                  Post First Indore Listing →
                </Link>
              </div>
            )}
          </Card>
        </div>

        {estimate && estimate.cheaperComps.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Verified Homes Near This Fair Rent
            </h2>
            <div className="grid gap-4 sm:grid-cols-3">
              {estimate.cheaperComps.map((c) => (
                <Link key={c.id} href={`/listings/${c.slug}`}>
                  <Card className="h-full space-y-1.5 p-4 transition hover:border-indigo-400">
                    <div className="text-sm font-bold text-slate-900">{c.title}</div>
                    <div className="flex items-center gap-1 text-xs text-slate-500">
                      <MapPin className="h-3.5 w-3.5" />
                      {c.locality}
                    </div>
                    <div className="pt-1 text-base font-bold text-indigo-800 tabular-nums">
                      {formatInrFromPaise(c.rentMonthlyPaise)}/mo
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
