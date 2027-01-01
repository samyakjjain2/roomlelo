import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Bell, Home, MapPin, ShieldCheck, Zap } from 'lucide-react';
import type { LocalityPageResponse } from '@roomrenter/contracts';
import { formatInrFromPaise } from '@roomrenter/geo-utils';
import { Badge, buttonClasses, Card } from '@roomrenter/ui';

const API_BASE =
  process.env.API_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  'http://localhost:4000';

type LocalityFetchResult =
  | { status: 'ok'; data: LocalityPageResponse }
  | { status: 'not_found' }
  | { status: 'error' };

const fetchLocality = cache(async (slug: string): Promise<LocalityFetchResult> => {
  try {
    const res = await fetch(`${API_BASE}/api/v1/localities/${encodeURIComponent(slug)}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 404) return { status: 'not_found' };
    if (!res.ok) return { status: 'error' };
    return { status: 'ok', data: (await res.json()) as LocalityPageResponse };
  } catch {
    return { status: 'error' };
  }
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locality: string }>;
}): Promise<Metadata> {
  const { locality } = await params;
  const result = await fetchLocality(locality);
  if (result.status !== 'ok') {
    return { title: 'Indore Locality Guide | KamraLelo' };
  }
  const data = result.data;

  return {
    title: `Verified Rooms & Flats in ${data.name}, ${data.city} | KamraLelo`,
    description:
      data.totalListings > 0
        ? `Browse ${data.totalListings} verified rooms & flats in ${data.name}. Median rent ${formatInrFromPaise(data.medianRentPaise)}/mo. Instant visit dispatch & transparent pricing.`
        : `Explore verified private rooms & flats in ${data.name}, ${data.city}. Zero broker spam, live freshness checks, and instant visit dispatch.`,
  };
}

export default async function LocalitySeoPage({
  params,
}: {
  params: Promise<{ locality: string }>;
}) {
  const { locality } = await params;
  const result = await fetchLocality(locality);
  if (result.status === 'not_found') notFound();
  if (result.status === 'error') {
    return (
      <div className="min-h-screen bg-[#f6f7fb] px-4 py-16">
        <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="font-display text-xl font-bold text-slate-900">
            Temporarily unable to load locality guide
          </h1>
          <p className="mt-2 text-xs text-slate-600">
            Our Indore listings service is waking up. Please refresh in a few seconds or browse the live map.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link href={`/rooms-in/${encodeURIComponent(locality)}`} className={buttonClasses({ size: 'sm', variant: 'primary' })}>
              Retry
            </Link>
            <Link href="/explore" className={buttonClasses({ size: 'sm', variant: 'secondary' })}>
              Explore Map
            </Link>
          </div>
        </div>
      </div>
    );
  }
  const data = result.data;

  // Compute BHK median bar chart data from live listings
  const bhkBuckets = new Map<string, number[]>();
  for (const item of data.listings) {
    const label = item.bhkType === 'private_room' ? 'Private Room' : item.bhkType.toUpperCase();
    const arr = bhkBuckets.get(label) ?? [];
    arr.push(item.rentMonthlyPaise);
    bhkBuckets.set(label, arr);
  }
  const bhkMedians = Array.from(bhkBuckets.entries()).map(([label, rents]) => {
    const sorted = [...rents].sort((a, b) => a - b);
    return { label, median: sorted[Math.floor(sorted.length / 2)] ?? 0, count: rents.length };
  });
  const maxMedian = Math.max(1, ...bhkMedians.map((b) => b.median));

  // Indore 5-Axis Livability Scorecard (seedable from verified tenant reviews in Phase 2)
  const scoresBySlug: Record<string, Array<[string, number]>> = {
    'vijay-nagar': [['Safety', 4.5], ['Water', 4.1], ['Power', 4.4], ['Traffic', 3.4], ['Transit', 4.3]],
    bhawarkua: [['Safety', 4.1], ['Water', 3.8], ['Power', 4.1], ['Traffic', 3.1], ['Transit', 4.2]],
    palasia: [['Safety', 4.5], ['Water', 4.2], ['Power', 4.4], ['Traffic', 3.3], ['Transit', 4.6]],
    'saket-nagar': [['Safety', 4.7], ['Water', 4.3], ['Power', 4.5], ['Traffic', 3.9], ['Transit', 4.1]],
    'scheme-54': [['Safety', 4.6], ['Water', 4.2], ['Power', 4.4], ['Traffic', 3.7], ['Transit', 4.2]],
    'scheme-78': [['Safety', 4.5], ['Water', 4.0], ['Power', 4.3], ['Traffic', 3.8], ['Transit', 3.9]],
    'super-corridor': [['Safety', 4.3], ['Water', 3.9], ['Power', 4.3], ['Traffic', 4.4], ['Transit', 4.0]],
    'sudama-nagar': [['Safety', 4.3], ['Water', 4.0], ['Power', 4.2], ['Traffic', 3.7], ['Transit', 3.8]],
  };
  const scorecard = scoresBySlug[data.slug] ?? null;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/explore"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" />
              Explore Map
            </Link>
          </div>
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-700 text-white">
              <Home className="h-4 w-4" />
            </div>
            <span className="font-display text-sm font-bold text-slate-900">KamraLelo</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-col justify-between gap-4 rounded-3xl bg-gradient-to-br from-indigo-800 to-emerald-600 p-6 text-white sm:flex-row sm:items-center sm:p-8">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-0.5 text-xs font-medium">
              <MapPin className="h-3.5 w-3.5" />
              {data.city}, {data.state}
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Verified Rooms &amp; Flats in {data.name}
            </h1>
            <p className="text-sm text-indigo-50/90">
              Live freshness-checked homes with true monthly cost breakdowns and instant visits.
            </p>
          </div>
          <Link
            href={`/saved?alertLocality=${encodeURIComponent(data.name)}`}
            className={buttonClasses({ variant: 'accent', size: 'md' })}
          >
            <Bell className="h-4 w-4" />
            WhatsApp Alert for {data.name}
          </Link>
        </div>

        {/* Locality Market Stats */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Verified Homes', value: data.totalListings },
            { label: 'Median Rent', value: data.medianRentPaise > 0 ? formatInrFromPaise(data.medianRentPaise) : '—' },
            {
              label: 'Private Rooms From',
              value: data.minPrivateRoomPaise ? formatInrFromPaise(data.minPrivateRoomPaise) : '—',
            },
            {
              label: 'Flats From',
              value: data.minFlatPaise ? formatInrFromPaise(data.minFlatPaise) : '—',
            },
          ].map((stat) => (
            <Card key={stat.label} className="p-4">
              <div className="text-xs font-medium text-slate-500">{stat.label}</div>
              <div className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                {stat.value}
              </div>
            </Card>
          ))}
        </div>

        {/* 5-Axis Locality Scorecard + BHK Median Bar Chart (MagicBricks P1 Pack) */}
        <div className="grid gap-5 md:grid-cols-2">
          <Card className="space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-900">
                {data.name} 5-Axis Livability Scorecard
              </h2>
              <Badge tone="warning">Editorial Pilot Estimate</Badge>
            </div>
            <p className="text-[11px] text-slate-600">
              Preliminary neighbourhood estimates by the KamraLelo Indore team — not yet based on
              verified tenant reviews.
            </p>
            <div className="space-y-2.5 text-xs">
              {!scorecard ? (
                <p className="rounded-xl bg-slate-50 p-3 text-slate-600">
                  Editorial livability scores for {data.name} are not published yet.
                </p>
              ) : (
                scorecard.map(([axis, val]) => (
                  <div key={axis} className="space-y-1">
                    <div className="flex justify-between font-medium text-slate-700">
                      <span>{axis}</span>
                      <span className="font-bold text-[#1e1b4b] tabular-nums">{val.toFixed(1)} / 5</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full ${val >= 4.0 ? 'bg-[#312e81]' : val >= 3.3 ? 'bg-amber-500' : 'bg-orange-500'}`}
                        style={{ width: `${(val / 5) * 100}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card className="space-y-3 p-5">
            <h2 className="font-display text-base font-bold text-slate-900">
              Median Rent by Home Type
            </h2>
            <div className="space-y-2.5 text-xs">
              {bhkMedians.length === 0 ? (
                <p className="rounded-xl bg-slate-50 p-3 text-slate-500">
                  Live BHK medians appear here as soon as verified listings go live in {data.name}.
                </p>
              ) : (
                bhkMedians.map((b) => (
                  <div key={b.label} className="space-y-1">
                    <div className="flex justify-between font-medium text-slate-700 tabular-nums">
                      <span>{b.label} ({b.count})</span>
                      <span className="font-bold text-slate-900">{formatInrFromPaise(b.median)}/mo</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-indigo-700 to-emerald-500"
                        style={{ width: `${Math.max(12, Math.round((b.median / maxMedian) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
            <Link href="/tools/rent-estimator" className="inline-block pt-1 text-xs font-semibold text-indigo-800 hover:underline">
              Check if a rent quote is fair →
            </Link>
          </Card>
        </div>

        {/* Listings Grid */}
        {data.listings.length === 0 ? (
          <Card className="p-8 text-center">
            <p className="text-sm font-semibold text-slate-800">No verified listings in {data.name} yet</p>
            <p className="mt-1 text-xs text-slate-500">Be the first owner to post in {data.name}, Indore.</p>
            <Link href="/landlord/new" className={buttonClasses({ size: 'sm', variant: 'primary', className: 'mt-4' })}>
              List Property →
            </Link>
          </Card>
        ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.listings.map((item) => (
            <Link key={item.id} href={`/listings/${item.slug}`}>
              <Card className="flex h-full flex-col justify-between gap-3 p-4 transition hover:border-indigo-300 hover:shadow-md">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <Badge tone={item.verificationTier === 'unverified' ? 'neutral' : 'verified'}>
                      {item.verificationTier !== 'unverified' && <ShieldCheck className="h-3 w-3" />}
                      {item.bhkType.replaceAll('_', ' ').toUpperCase()}
                    </Badge>
                    {item.instantVisitReady && (
                      <Badge tone="live">
                        <Zap className="h-3 w-3" />
                        Instant
                      </Badge>
                    )}
                  </div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    {item.title}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {item.propertyName} · {item.locality}
                  </p>
                </div>
                <div className="flex items-end justify-between border-t border-slate-100 pt-3 tabular-nums">
                  <div>
                    <div className="text-lg font-bold text-slate-900">
                      {formatInrFromPaise(item.rentMonthlyPaise)}
                      <span className="text-xs font-normal text-slate-500">/mo</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatInrFromPaise(item.rentMonthlyPaise + item.maintenancePaise)}/mo {item.electricityBasis === 'included_in_rent' ? '(incl. electricity)' : '+ electricity'}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-indigo-800">View →</span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
        )}

        {/* Sibling Localities (Internal SEO Links) */}
        <Card className="space-y-3 p-5">
          <h2 className="font-display text-sm font-bold text-slate-900">
            Explore Nearby Indore Localities
          </h2>
          <div className="flex flex-wrap gap-2">
            {data.siblingLocalities.map((sib) => (
              <Link
                key={sib.slug}
                href={`/rooms-in/${sib.slug}`}
                className="rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-900"
              >
                {sib.name} ({sib.count})
              </Link>
            ))}
          </div>
        </Card>
      </main>
    </div>
  );
}
