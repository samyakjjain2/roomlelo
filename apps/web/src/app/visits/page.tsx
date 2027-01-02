'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Calendar, MapPin, Navigation, Zap } from 'lucide-react';
import type { VisitSummary } from '@roomrenter/contracts';
import { formatInrFromPaise } from '@roomrenter/geo-utils';
import { Badge, buttonClasses, Card } from '@roomrenter/ui';
import { BrandMark } from '../../components/brand-logo';
import { useAuth } from '../../lib/auth-context';

function statusTone(s: VisitSummary['status']): 'verified' | 'live' | 'warning' | 'neutral' | 'danger' {
  if (s === 'completed' || s === 'checked_in') return 'verified';
  if (s === 'en_route' || s === 'captain_dispatched') return 'live';
  if (s === 'requested' || s === 'owner_confirmed') return 'warning';
  if (s.startsWith('cancelled') || s === 'timeout_unavailable') return 'danger';
  return 'neutral';
}

export default function MyVisitsPage() {
  const router = useRouter();
  const { user, ready, apiFetch } = useAuth();
  const [visits, setVisits] = useState<VisitSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/visits/mine');
      if (res.ok) setVisits((await res.json()) as VisitSummary[]);
      else setError(`Could not load visits (${res.status}).`);
    } catch {
      setError('Could not reach the KamraLelo API. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    void load();
  }, [load, ready, router, user]);

  if (!ready || !user) return null;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/explore" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
              <ArrowLeft className="h-4 w-4" />
              Explore Map
            </Link>
            <span className="text-slate-300">|</span>
            <span className="font-display text-sm font-bold text-slate-900">My Visits</span>
          </div>
          <Link href="/" aria-label="KamraLelo Home" className="shrink-0">
            <BrandMark className="h-8 w-8 rounded-lg" />
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 pb-24 pt-6 sm:px-6 sm:py-8">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-xl font-bold text-slate-900 sm:text-2xl">
            Property Visits ({visits.length})
          </h1>
          <Link
            href="/explore"
            className={buttonClasses({ size: 'sm', variant: 'primary', className: 'shrink-0 whitespace-nowrap' })}
          >
            Book New Visit
          </Link>
        </div>

        {error && (
          <Card className="border-red-200 bg-red-50 p-4 text-xs font-medium text-red-900">
            {error}
          </Card>
        )}

        {loading ? (
          <Card className="p-8 text-center text-sm text-slate-600">
            Loading your scheduled visits...
          </Card>
        ) : visits.length === 0 ? (
          <Card className="p-8 text-center">
            <Calendar className="mx-auto mb-2 h-8 w-8 text-slate-300" />
            <p className="text-sm font-semibold text-slate-800">No visits booked yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Open any room or flat listing and tap Book Visit to schedule a tour with the owner.
            </p>
            <Link href="/explore" className={buttonClasses({ size: 'sm', variant: 'primary', className: 'mt-4' })}>
              Browse Verified Homes
            </Link>
          </Card>
        ) : (
          <div className="space-y-3">
            {visits.map((v) => (
              <Link key={v.id} href={`/visits/${v.id}`} className="block">
                <Card className="flex flex-col justify-between gap-3 p-4 transition hover:border-indigo-300 hover:shadow-md sm:flex-row sm:items-center">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={statusTone(v.status)}>{v.status.replaceAll('_', ' ')}</Badge>
                      {v.mode === 'instant_captain' && (
                        <Badge tone="live"><Zap className="h-3 w-3" />Instant Captain</Badge>
                      )}
                      {v.entryOtp && v.status !== 'completed' && (
                        <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                          OTP: {v.entryOtp}
                        </span>
                      )}
                    </div>
                    <h2 className="font-display text-base font-bold text-slate-900">{v.listingTitle}</h2>
                    <p className="flex items-center gap-1 text-xs text-slate-500">
                      <MapPin className="h-3.5 w-3.5" />
                      {v.propertyName} · {v.locality} · {formatInrFromPaise(v.rentMonthlyPaise)}/mo
                    </p>
                  </div>
                  <span className={buttonClasses({ size: 'sm', variant: 'secondary' })}>
                    <Navigation className="h-3.5 w-3.5" />
                    Track Live →
                  </span>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
