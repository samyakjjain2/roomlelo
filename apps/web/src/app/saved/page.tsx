'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Bell,
  Heart,
  Home,
  MapPin,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';
import type { BhkType, ListingSummary, SearchAlert } from '@roomrenter/contracts';
import { formatInrFromPaise, INDORE_LOCALITIES, normalizeLocalityHubName } from '@roomrenter/geo-utils';
import { Badge, Button, buttonClasses, Card, Chip } from '@roomrenter/ui';
import { useAuth } from '../../lib/auth-context';

function SavedContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, ready, apiFetch } = useAuth();

  const [savedItems, setSavedItems] = useState<ListingSummary[]>([]);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [alerts, setAlerts] = useState<SearchAlert[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // Alert creation form (pre-filled when coming from SEO/Listing pages!)
  const [label, setLabel] = useState(
    searchParams.get('label') ?? '',
  );
  const [labelDirty, setLabelDirty] = useState(Boolean(searchParams.get('label')));
  const [locality, setLocality] = useState(() => {
    const raw = searchParams.get('alertLocality');
    if (!raw) return 'Vijay Nagar';
    const norm = normalizeLocalityHubName(raw);
    return INDORE_LOCALITIES.some((l) => l.name === norm) ? norm : 'Vijay Nagar';
  });
  const [maxRent, setMaxRent] = useState(25000);
  const [selectedBhk, setSelectedBhk] = useState<BhkType[]>(['1bhk', 'private_room']);
  const [instantOnly, setInstantOnly] = useState(false);
  const [notifyWhatsapp, setNotifyWhatsapp] = useState(true);

  const loadAll = useCallback(async () => {
    try {
      const [savedRes, alertsRes] = await Promise.all([
        apiFetch('/api/v1/saved'),
        apiFetch('/api/v1/alerts'),
      ]);
      if (savedRes.ok) setSavedItems((await savedRes.json()) as ListingSummary[]);
      if (alertsRes.ok) setAlerts((await alertsRes.json()) as SearchAlert[]);
    } catch {
      setToast('Network error loading saved homes and alerts.');
    }
  }, [apiFetch]);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace('/login?next=/saved');
      return;
    }
    void loadAll();
  }, [loadAll, ready, router, user]);

  async function handleUnsave(listingId: string) {
    try {
      const res = await apiFetch(`/api/v1/saved/${listingId}/toggle`, { method: 'POST' });
      if (res.ok) {
        setSavedItems((prev) => prev.filter((x) => x.id !== listingId));
        setCompareIds((prev) => prev.filter((x) => x !== listingId));
        setToast('Removed from shortlist.');
      } else {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        setToast(b.message ?? 'Could not remove from shortlist.');
      }
    } catch {
      setToast('Network error updating shortlist.');
    }
  }

  function toggleCompare(listingId: string) {
    setCompareIds((prev) => {
      if (prev.includes(listingId)) return prev.filter((x) => x !== listingId);
      if (prev.length >= 3) {
        setToast('You can compare up to 3 homes side-by-side.');
        return prev;
      }
      return [...prev, listingId];
    });
  }

  const compareItems = savedItems.filter((x) => compareIds.includes(x.id));
  const minMonthly = compareItems.length
    ? Math.min(...compareItems.map((x) => x.rentMonthlyPaise + x.maintenancePaise))
    : 0;
  const minDeposit = compareItems.length
    ? Math.min(...compareItems.map((x) => x.depositPaise))
    : 0;

  async function handleCreateAlert(e: React.FormEvent) {
    e.preventDefault();
    if (selectedBhk.length === 0) {
      setToast('Select at least one home type for your alert.');
      return;
    }
    const effectiveLabel =
      (labelDirty ? label.trim() : '') ||
      `New ${selectedBhk.map((b) => (b === 'private_room' ? 'Room' : b.toUpperCase())).join('/')} in ${locality}`;
    try {
      const res = await apiFetch('/api/v1/alerts', {
        method: 'POST',
        body: JSON.stringify({
          label: effectiveLabel,
          locality,
          bhkTypes: selectedBhk,
          maxRentPaise: maxRent * 100,
          instantVisitOnly: instantOnly,
          notifyWhatsapp,
        }),
      });
      if (res.ok) {
        const created = (await res.json()) as SearchAlert;
        setAlerts((prev) => [created, ...prev]);
        setLabel('');
        setLabelDirty(false);
        setToast(`Alert "${created.label}" activated!`);
      } else {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        setToast(b.message ?? 'Could not create alert.');
      }
    } catch {
      setToast('Network error creating alert.');
    }
  }

  async function handleDeleteAlert(id: string) {
    try {
      const res = await apiFetch(`/api/v1/alerts/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setAlerts((prev) => prev.filter((a) => a.id !== id));
      } else {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        setToast(b.message ?? 'Could not delete alert.');
      }
    } catch {
      setToast('Network error deleting alert.');
    }
  }

  if (!ready || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading shortlist &amp; alerts...
      </div>
    );
  }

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
            <span className="text-slate-300">|</span>
            <span className="font-display text-sm font-bold text-slate-900">
              Saved &amp; Alerts
            </span>
          </div>
          <Link href="/" aria-label="KamraLelo Home" className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-700 text-white">
              <Home className="h-4 w-4" />
            </div>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 pb-24 pt-8 sm:px-6 md:py-8">
        {toast && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs font-medium text-indigo-950">
            {toast}
          </div>
        )}

        {/* Side-by-Side Compare Matrix (MagicBricks P1 Pack) */}
        {compareItems.length >= 2 && (
          <Card className="space-y-3 overflow-x-auto border-indigo-200 p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900">
                Side-by-Side Comparison ({compareItems.length} Homes)
              </h2>
              <Button size="sm" variant="ghost" onClick={() => setCompareIds([])}>
                Clear Compare
              </Button>
            </div>
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Metric</th>
                  {compareItems.map((c) => (
                    <th key={c.id} className="py-2 px-3 font-bold text-slate-900">
                      {c.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                <tr>
                  <td className="py-2 pr-3 font-medium text-slate-500">True Monthly Cost</td>
                  {compareItems.map((c) => {
                    const tot = c.rentMonthlyPaise + c.maintenancePaise;
                    return (
                      <td key={c.id} className={`py-2 px-3 font-bold ${tot === minMonthly ? 'text-emerald-700' : 'text-slate-900'}`}>
                        {formatInrFromPaise(tot)}/mo {tot === minMonthly && '★ Lowest'}
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-medium text-slate-500">Deposit</td>
                  {compareItems.map((c) => (
                    <td key={c.id} className={`py-2 px-3 ${c.depositPaise === minDeposit ? 'font-bold text-emerald-700' : 'text-slate-700'}`}>
                      {formatInrFromPaise(c.depositPaise)} ({(c.depositPaise / Math.max(1, c.rentMonthlyPaise)).toFixed(1)} mo)
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-medium text-slate-500">Type / Area</td>
                  {compareItems.map((c) => (
                    <td key={c.id} className="py-2 px-3 capitalize text-slate-700">
                      {c.bhkType.replace('_', ' ')} · {c.carpetAreaSqft ?? '—'} sq.ft
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-medium text-slate-500">Furnishing</td>
                  {compareItems.map((c) => (
                    <td key={c.id} className="py-2 px-3 capitalize text-slate-700">
                      {c.furnishing.replace('_', ' ')}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-medium text-slate-500">Building</td>
                  {compareItems.map((c) => (
                    <td key={c.id} className="py-2 px-3 text-slate-700">
                      {c.hasLift ? 'Lift' : 'No lift'} · {c.isGated ? 'Gated' : 'Open'} · {c.petsAllowed ? 'Pets OK' : 'No pets'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-medium text-slate-500">Freshness / Instant</td>
                  {compareItems.map((c) => (
                    <td key={c.id} className="py-2 px-3 text-slate-700">
                      {c.freshnessScore}% · {c.instantVisitReady ? '⚡ Ready' : 'Scheduled'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </Card>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Saved Shortlist */}
          <section className="space-y-4 lg:col-span-2">
            <div className="flex items-center justify-between">
              <h1 className="flex items-center gap-2 font-display text-xl font-bold text-slate-900">
                <Heart className="h-5 w-5 text-red-500" />
                Saved Shortlist ({savedItems.length})
              </h1>
            </div>

            {savedItems.length === 0 ? (
              <Card className="p-8 text-center">
                <p className="text-sm font-semibold text-slate-800">No saved homes yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  Open any listing page and click Save to build your visit shortlist.
                </p>
                <Link href="/explore" className={buttonClasses({ size: 'sm', variant: 'primary', className: 'mt-4' })}>
                  Explore Rooms &amp; Flats
                </Link>
              </Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {savedItems.map((item) => (
                  <Card key={item.id} className="flex flex-col justify-between gap-3 p-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Badge tone="verified">
                          {item.bhkType.replace('_', ' ').toUpperCase()}
                        </Badge>
                        {item.instantVisitReady && (
                          <Badge tone="live">
                            <Zap className="h-3 w-3" />
                            Instant
                          </Badge>
                        )}
                      </div>
                      <Link
                        href={`/listings/${item.slug}`}
                        className="block font-display text-sm font-bold text-slate-900 hover:text-indigo-800"
                      >
                        {item.title}
                      </Link>
                      <p className="flex items-center gap-1 text-xs text-slate-500">
                        <MapPin className="h-3 w-3" />
                        {item.locality}
                      </p>
                    </div>
                    <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
                      <span className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatInrFromPaise(item.rentMonthlyPaise)}/mo
                      </span>
                      <div className="flex gap-1.5">
                        <Button
                          size="sm"
                          variant={compareIds.includes(item.id) ? 'primary' : 'ghost'}
                          onClick={() => toggleCompare(item.id)}
                        >
                          {compareIds.includes(item.id) ? '✓ Compare' : '+ Compare'}
                        </Button>
                        <Link href={`/listings/${item.slug}`} className={buttonClasses({ size: 'sm', variant: 'secondary' })}>
                          View
                        </Link>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleUnsave(item.id)}
                          aria-label="Remove from shortlist"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-500" />
                        </Button>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>

          {/* Create & Manage Alerts */}
          <section className="space-y-4">
            <Card className="space-y-4 p-5">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-indigo-700" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  New-Listing Alert
                </h2>
              </div>
              <form onSubmit={handleCreateAlert} className="space-y-3 text-xs">
                <div>
                  <label htmlFor="alert-name" className="mb-1 block font-semibold text-slate-700">Alert Name</label>
                  <input
                    id="alert-name"
                    value={label}
                    onChange={(e) => {
                      setLabel(e.target.value);
                      setLabelDirty(e.target.value.trim().length > 0);
                    }}
                    placeholder={`e.g. New homes in ${locality}`}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#312e81]"
                  />
                </div>
                <div>
                  <label htmlFor="alert-locality" className="mb-1 block font-semibold text-slate-700">Locality</label>
                  <select
                    id="alert-locality"
                    value={locality}
                    onChange={(e) => setLocality(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {INDORE_LOCALITIES.map((loc) => (
                      <option key={loc.slug} value={loc.name}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="alert-max-rent" className="mb-1 block font-semibold text-slate-700">
                    Max Rent: {formatInrFromPaise(maxRent * 100)}
                  </label>
                  <input
                    id="alert-max-rent"
                    type="range"
                    min={3000}
                    max={60000}
                    step={1000}
                    value={maxRent}
                    onChange={(e) => setMaxRent(Number(e.target.value))}
                    className="w-full accent-indigo-800"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(['private_room', '1rk', '1bhk', '2bhk', '3bhk'] as const).map((t) => {
                    const active = selectedBhk.includes(t);
                    return (
                      <Chip
                        key={t}
                        active={active}
                        onClick={() =>
                          setSelectedBhk((prev) =>
                            active ? prev.filter((x) => x !== t) : [...prev, t],
                          )
                        }
                      >
                        {t === 'private_room' ? 'Room' : t.toUpperCase()}
                      </Chip>
                    );
                  })}
                </div>
                <label className="flex items-center gap-2 text-slate-700">
                  <input type="checkbox" checked={instantOnly} onChange={(e) => setInstantOnly(e.target.checked)} className="accent-indigo-700" />
                  Instant Visit Ready only
                </label>
                <label className="flex items-center gap-2 text-slate-700">
                  <input type="checkbox" checked={notifyWhatsapp} onChange={(e) => setNotifyWhatsapp(e.target.checked)} className="accent-indigo-700" />
                  Notify instantly on WhatsApp
                </label>
                <Button type="submit" size="sm" variant="primary" className="w-full">
                  <Plus className="h-4 w-4" />
                  Create Alert
                </Button>
              </form>
            </Card>

            {alerts.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-500">
                  Active Alerts ({alerts.length})
                </div>
                {alerts.map((a) => (
                  <Card key={a.id} className="flex items-start justify-between gap-2 p-3.5 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">{a.label}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                        {a.locality ?? 'Any'} · max{' '}
                        {a.maxRentPaise ? formatInrFromPaise(a.maxRentPaise) : 'Any'}
                        {a.notifyWhatsapp ? ' · WhatsApp' : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteAlert(a.id)}
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      aria-label="Delete alert"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </Card>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

export default function SavedPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading...
        </div>
      }
    >
      <SavedContent />
    </Suspense>
  );
}
