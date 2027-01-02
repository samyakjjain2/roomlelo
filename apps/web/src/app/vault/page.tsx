'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Home, Lock, ShieldCheck } from 'lucide-react';
import type { OfferSummary } from '@roomrenter/contracts';
import { formatInrFromPaise } from '@roomrenter/geo-utils';
import { Badge, buttonClasses, Card } from '@roomrenter/ui';
import { useAuth } from '../../lib/auth-context';

function offerTone(status: OfferSummary['status']): 'verified' | 'live' | 'warning' | 'neutral' | 'danger' {
  if (status === 'settled' || status === 'move_in_verified') return 'verified';
  if (status === 'token_paid_escrow' || status === 'kyc_and_esign') return 'live';
  if (status === 'accepted_awaiting_token') return 'warning';
  if (status === 'disputed' || status === 'refunded') return 'danger';
  return 'neutral';
}

const ESCROW_LIVE = process.env.NEXT_PUBLIC_ESCROW_ENABLED === 'true';

export default function VaultHubPage() {
  const router = useRouter();
  const { user, ready, apiFetch } = useAuth();
  const [offers, setOffers] = useState<OfferSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/offers/mine');
      if (res.ok) setOffers((await res.json()) as OfferSummary[]);
      else setError(`Could not load bookings (${res.status}).`);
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
    <div className="min-h-screen bg-slate-50 pb-24 md:pb-12">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/explore" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
              <ArrowLeft className="h-4 w-4" />
              Explore
            </Link>
            <span className="text-slate-300">|</span>
            <span className="flex items-center gap-1.5 font-display text-sm font-bold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-indigo-700" />
              Move-In Vault &amp; Escrow
            </span>
          </div>
          <Link
            href="/"
            aria-label="KamraLelo Home"
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#312e81] text-white"
          >
            <Home className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-8 sm:px-6">
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Bookings &amp; Escrow Vault ({offers.length})
        </h1>

        {error && (
          <Card className="border-red-200 bg-red-50 p-4 text-xs font-medium text-red-900">
            {error}
          </Card>
        )}

        {loading ? (
          <Card className="p-8 text-center text-sm text-slate-600">
            Loading your bookings...
          </Card>
        ) : offers.length === 0 ? (
          <Card className="p-8 text-center">
            <Lock className="mx-auto mb-2 h-8 w-8 text-slate-300" />
            <p className="text-sm font-semibold text-slate-800">No reserved bookings yet</p>
            <p className="mt-1 text-xs text-slate-500">
              {ESCROW_LIVE
                ? 'Open any room or flat listing and click Reserve with Escrow Token (₹5,000) to lock it safely.'
                : 'Online escrow token booking is coming soon during beta rollout. Book a visit first!'}
            </p>
            <Link href="/explore" className={buttonClasses({ size: 'sm', variant: 'primary', className: 'mt-4' })}>
              Explore Rooms &amp; Flats
            </Link>
          </Card>
        ) : (
          <div className="space-y-3">
            {offers.map((o) => (
              <Link key={o.id} href={`/vault/${o.id}`} className="block">
                <Card className="flex flex-col justify-between gap-3 p-4 transition hover:border-indigo-300 hover:shadow-md sm:flex-row sm:items-center">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={offerTone(o.status)}>{o.status.replaceAll('_', ' ')}</Badge>
                      {o.invoice && <Badge tone="verified">{o.invoice.invoiceNumber}</Badge>}
                    </div>
                    <h2 className="font-display text-base font-bold text-slate-900">{o.listingTitle}</h2>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {o.propertyName} · {o.locality} · Token {formatInrFromPaise(o.tokenPaise)} · Rent {formatInrFromPaise(o.agreedRentPaise)}/mo
                    </p>
                  </div>
                  <span className={buttonClasses({ size: 'sm', variant: 'secondary' })}>Open Vault →</span>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
