import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  Car,
  CheckCircle2,
  Clock,
  Home,
  MapPin,
  ShieldCheck,
  Train,
  Zap,
} from 'lucide-react';
import type { ListingSummary, SearchListingsResponse } from '@roomrenter/contracts';
import { formatInrFromPaise, haversineMeters } from '@roomrenter/geo-utils';
import { Badge, Card } from '@roomrenter/ui';
import { ListingActions } from '../../../components/listing-actions';
import { TrackListingView } from '../../../components/recently-viewed-strip';

const API_BASE =
  process.env.API_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  'http://localhost:4000';

const COMMUTE_HUBS = [
  { name: 'Vijay Nagar Square', lat: 22.7533, lng: 75.8937 },
  { name: 'Crystal IT Park', lat: 22.6869, lng: 75.8679 },
  { name: 'Super Corridor (TCS / Infosys)', lat: 22.7568, lng: 75.7924 },
  { name: 'Indore Junction Railway Stn', lat: 22.7180, lng: 75.8686 },
  { name: 'Rajwada', lat: 22.7186, lng: 75.8548 },
];

async function fetchListing(slug: string): Promise<ListingSummary | null> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/listings/${encodeURIComponent(slug)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as ListingSummary;
  } catch {
    return null;
  }
}

async function fetchSimilar(locality: string, excludeId: string): Promise<ListingSummary[]> {
  try {
    const hub = locality.split(' ')[0] ?? locality;
    const res = await fetch(
      `${API_BASE}/api/v1/search/listings?q=${encodeURIComponent(hub)}&limit=4`,
      { cache: 'no-store' },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as SearchListingsResponse;
    return data.items.filter((i) => i.id !== excludeId).slice(0, 3);
  } catch {
    return [];
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const item = await fetchListing(slug);
  if (!item) return { title: 'Listing Not Found | RoomLelo' };

  const rentStr = formatInrFromPaise(item.rentMonthlyPaise);
  return {
    title: `${item.title} — ${rentStr}/mo in ${item.locality} | RoomLelo`,
    description: `Verified ${item.bhkType.replace('_', ' ')} at ${item.propertyName}, ${item.locality}, ${item.city}. Rent ${rentStr}/mo, deposit ${formatInrFromPaise(item.depositPaise)}. Zero hidden charges.`,
    openGraph: {
      title: `${item.title} · ${rentStr}/mo`,
      description: `${item.propertyName}, ${item.locality} — Field-verified on RoomLelo`,
      type: 'website',
    },
  };
}

function localitySlug(locality: string): string {
  const lower = locality.trim().toLowerCase();
  if (lower.includes('palasia')) return 'palasia';
  return lower.replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

export default async function ListingDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const item = await fetchListing(slug);
  if (!item) notFound();

  const similar = await fetchSimilar(item.locality, item.id);
  const trueMonthlyPaise = item.rentMonthlyPaise + item.maintenancePaise;
  const offlineBrokerPaise = item.rentMonthlyPaise;
  const platformFeePaise = item.isPrivateRoom
    ? Math.round(item.rentMonthlyPaise * 0.35)
    : Math.round(item.rentMonthlyPaise * 0.5);
  const totalSavingsPaise = Math.max(0, offlineBrokerPaise - platformFeePaise);

  const nearbyHubs = COMMUTE_HUBS.map((hub) => {
    const meters = haversineMeters({ lat: item.lat, lng: item.lng }, { lat: hub.lat, lng: hub.lng });
    const km = (meters / 1000).toFixed(1);
    const estMins = Math.max(4, Math.round((meters / 1000) * 3.5));
    return { ...hub, meters, km, estMins };
  }).sort((a, b) => a.meters - b.meters);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Apartment',
    name: item.title,
    description: item.description ?? item.title,
    address: {
      '@type': 'PostalAddress',
      streetAddress: item.propertyName,
      addressLocality: item.locality,
      addressRegion: item.state,
      postalCode: item.pincode,
      addressCountry: 'IN',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: item.lat,
      longitude: item.lng,
    },
    offers: {
      '@type': 'Offer',
      price: item.rentMonthlyPaise / 100,
      priceCurrency: 'INR',
      availability:
        item.status === 'active_verified'
          ? 'https://schema.org/InStock'
          : 'https://schema.org/LimitedAvailability',
    },
  };

  const isSafePublicImage = (url?: string) =>
    Boolean(url) &&
    !(
      process.env.NODE_ENV === 'production' &&
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(url!)
    );
  const heroPhotoUrl = isSafePublicImage(item.media[0]?.url) ? item.media[0]!.url : null;
  const electricityLabel =
    item.electricityBasis === 'included_in_rent'
      ? 'electricity included'
      : '+ electricity';
  const verificationBadgeLabel =
    item.status === 'active_verified' ? 'Owner Listing Approved' : 'Pending Review';
  const applianceEntries = Object.entries(item.appliances ?? {}).filter(([, v]) => v);
  const tenantPrefList = Array.isArray(item.tenantPref)
    ? item.tenantPref
    : typeof item.tenantPref === 'string'
      ? (item.tenantPref as string)
          .replace(/^\{|\}$/g, '')
          .split(',')
          .map((s) => s.replace(/^"|"$/g, '').trim())
          .filter(Boolean)
      : ['any'];

  return (
    <div className="min-h-screen bg-slate-50">
      <TrackListingView
        id={item.id}
        slug={item.slug}
        title={item.title}
        locality={item.locality}
        bhkType={item.bhkType}
        rentMonthlyPaise={item.rentMonthlyPaise}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />

      {/* Top Nav */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/explore"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Map
            </Link>
            <span className="text-slate-300">|</span>
            <Link
              href={`/rooms-in/${localitySlug(item.locality)}`}
              className="text-xs font-medium text-teal-700 hover:underline"
            >
              More in {item.locality.split(' ')[0]}
            </Link>
          </div>
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-600 text-white">
              <Home className="h-4 w-4" />
            </div>
            <span className="hidden font-display text-sm font-bold text-slate-900 sm:inline">
              RoomLelo
            </span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Hero Media */}
        <div className="relative overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-slate-900 via-slate-800 to-teal-900">
          {heroPhotoUrl ? (
            <img
              src={heroPhotoUrl}
              alt={item.title}
              className="h-72 w-full object-cover sm:h-96"
            />
          ) : (
            <div className="flex h-64 flex-col items-center justify-center gap-2 px-4 text-center text-white/85 sm:h-80">
              <Home className="h-12 w-12 text-teal-300" />
              <span className="text-sm font-semibold uppercase tracking-widest">
                {item.bhkType.replace('_', ' ')} · {item.furnishing.replace('_', ' ')}
              </span>
              <span className="text-xs text-slate-200">
                Photos pending cloud upload for this listing
              </span>
            </div>
          )}
          <div className="absolute left-4 top-4 flex flex-wrap gap-2">
            <Badge tone="verified">
              <ShieldCheck className="h-3.5 w-3.5" />
              {verificationBadgeLabel}
            </Badge>
            {item.instantVisitReady && (
              <Badge tone="live">
                <Zap className="h-3.5 w-3.5" />
                Instant Visit Ready
              </Badge>
            )}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Left 2 Columns: Specs & Trust */}
          <div className="space-y-6 lg:col-span-2">
            <Card className="space-y-4 p-6">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-700">
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    Freshness {item.freshnessScore}%
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    <Clock className="h-3.5 w-3.5" />
                    Owner SLA {item.ownerSlaPct}%
                  </span>
                </div>
                <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  {item.title}
                </h1>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
                  <MapPin className="h-4 w-4 text-teal-600" />
                  {item.propertyName}, {item.locality}, {item.city} — {item.pincode}
                </p>
              </div>

              {item.description && (
                <p className="text-sm leading-relaxed text-slate-600">{item.description}</p>
              )}

              {/* Quick Spec Tiles */}
              <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4">
                {[
                  { label: 'Type', value: item.bhkType.replace('_', ' ').toUpperCase() },
                  { label: 'Furnishing', value: item.furnishing.replace('_', ' ') },
                  { label: 'Area', value: item.carpetAreaSqft ? `${item.carpetAreaSqft} sq.ft` : '—' },
                  { label: 'Bathrooms', value: `${item.bathroomsCount}${item.bathroomType ? ` (${item.bathroomType})` : ''}` },
                ].map((spec) => (
                  <div key={spec.label} className="rounded-xl bg-slate-50 p-3">
                    <div className="text-[11px] font-medium text-slate-500">{spec.label}</div>
                    <div className="mt-0.5 text-xs font-bold capitalize text-slate-900">
                      {spec.value}
                    </div>
                  </div>
                ))}
              </div>

              {/* Appliances & Building Features */}
              <div className="space-y-2 border-t border-slate-100 pt-4">
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Included Appliances &amp; Building Features
                </h2>
                <div className="flex flex-wrap gap-2 text-xs">
                  {applianceEntries.map(([name]) => (
                    <span
                      key={name}
                      className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 font-medium capitalize text-teal-800"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {name.replace('_', ' ')}
                    </span>
                  ))}
                  {item.hasLift && (
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-medium text-slate-700">
                      Lift
                    </span>
                  )}
                  {item.isGated && (
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-medium text-slate-700">
                      Gated Security
                    </span>
                  )}
                  {(item.parking2w > 0 || item.parking4w > 0) && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-medium text-slate-700">
                      <Car className="h-3.5 w-3.5" />
                      {item.parking2w}x 2W{item.parking4w > 0 ? ` · ${item.parking4w}x 4W` : ''}
                    </span>
                  )}
                </div>
              </div>

              {/* House Rules */}
              <div className="grid gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-slate-500">Preferred Tenants: </span>
                  <span className="font-semibold capitalize text-slate-900">
                    {(tenantPrefList.length > 0 ? tenantPrefList : ['any'])
                      .map((t) => String(t).replace('_', ' '))
                      .join(', ')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Lock-in / Notice: </span>
                  <span className="font-semibold text-slate-900">
                    {item.lockInMonths} mo / {item.noticeDays} days
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Pets: </span>
                  <span className="font-semibold text-slate-900">
                    {item.petsAllowed ? 'Allowed' : 'Not Allowed'}
                  </span>
                </div>
              </div>
            </Card>

            {/* Commute Hubs (Live Haversine Calculation) */}
            <Card className="space-y-3 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Train className="h-4 w-4 text-teal-600" />
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Nearby Tech Parks &amp; Transit
                  </h2>
                </div>
                <span className="text-[11px] text-slate-500">
                  Straight-line distance est. (excludes traffic)
                </span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {nearbyHubs.map((hub) => (
                  <div
                    key={hub.name}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-medium text-slate-800">{hub.name}</span>
                    <span className="font-semibold text-teal-700 tabular-nums">
                      {hub.km} km · ~{hub.estMins} min
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Right Sticky True Monthly Cost Card */}
          <div id="listing-actions-card" className="scroll-mt-20 space-y-4">
            <Card className="sticky top-24 space-y-4 p-5">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  True Monthly Cost
                </div>
                <div className="mt-1 flex flex-wrap items-baseline gap-1.5 tabular-nums">
                  <span className="font-display text-3xl font-bold text-slate-900">
                    {formatInrFromPaise(trueMonthlyPaise)}
                  </span>
                  <span className="text-xs font-medium text-slate-700">
                    / month {electricityLabel}
                  </span>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs tabular-nums">
                <div className="flex justify-between text-slate-600">
                  <span>Base Rent</span>
                  <span>{formatInrFromPaise(item.rentMonthlyPaise)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Maintenance</span>
                  <span>{formatInrFromPaise(item.maintenancePaise)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Electricity</span>
                  <span className="capitalize">{item.electricityBasis.replace('_', ' ')}</span>
                </div>
                <div className="border-t border-slate-200 pt-2">
                  <div className="flex justify-between text-slate-700">
                    <span>Refundable Deposit</span>
                    <span className="font-semibold">{formatInrFromPaise(item.depositPaise)}</span>
                  </div>
                  <div className="mt-1 flex justify-between text-slate-700">
                    <span>RoomLelo One-time Fee</span>
                    <span className="font-semibold">{formatInrFromPaise(platformFeePaise)}</span>
                  </div>
                </div>
                <div className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800">
                  Save {formatInrFromPaise(totalSavingsPaise)} vs typical 1-month offline broker
                </div>
              </div>

              <ListingActions
                listingId={item.id}
                instantVisitReady={item.instantVisitReady}
                locality={item.locality}
                title={item.title}
              />

              <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-950">
                <strong>Safety Note:</strong> Never transfer advance token money or visiting fees
                before physically inspecting the property. Online escrow booking is coming soon in beta.
              </div>
            </Card>
          </div>
        </div>

        {/* Similar Listings */}
        {similar.length > 0 && (
          <section className="space-y-3 pt-2">
            <h2 className="font-display text-lg font-bold text-slate-900">
              More Verified Homes Nearby
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {similar.map((s) => (
                <Link key={s.id} href={`/listings/${s.slug}`}>
                  <Card className="h-full space-y-2 p-4 transition hover:border-teal-300 hover:shadow-md">
                    <div className="flex items-center justify-between">
                      <Badge tone="verified">{s.bhkType.replace('_', ' ').toUpperCase()}</Badge>
                      <span className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatInrFromPaise(s.rentMonthlyPaise)}/mo
                      </span>
                    </div>
                    <h3 className="font-display text-sm font-bold text-slate-900">{s.title}</h3>
                    <p className="text-xs text-slate-500">{s.locality}</p>
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Sticky Mobile Action Bar (sits cleanly above MobileBottomNav) */}
      <div className="fixed bottom-16 inset-x-0 z-30 border-t border-slate-900/10 bg-white/95 px-4 py-2.5 shadow-[0_-8px_24px_-12px_rgba(14,23,38,0.16)] backdrop-blur-md lg:hidden md:bottom-0">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="min-w-0 tabular-nums">
            <div className="truncate font-display text-base font-extrabold text-slate-950">
              {formatInrFromPaise(trueMonthlyPaise)}
              <span className="text-[11px] font-medium text-slate-600"> / mo</span>
            </div>
            <div className="truncate text-[10px] font-medium text-slate-600">{electricityLabel}</div>
          </div>
          <a
            href="#listing-actions-card"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#085f55] px-4 py-2.5 text-xs font-bold text-white shadow-sm"
          >
            {item.instantVisitReady ? 'Visit / Chat' : 'Schedule / Chat'}
          </a>
        </div>
      </div>
    </div>
  );
}
