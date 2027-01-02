'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Home,
  MapPin,
  MessageSquare,
  PauseCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { ListingSummary, VisitSummary } from '@roomrenter/contracts';
import { formatInrFromPaise } from '@roomrenter/geo-utils';
import { Badge, Button, buttonClasses, Card, Chip } from '@roomrenter/ui';
import { BrandMark } from '../../components/brand-logo';
import { useAuth } from '../../lib/auth-context';

interface MineResponse {
  stats: {
    total: number;
    activeVerified: number;
    staleCount: number;
    avgFreshnessScore: number;
  };
  items: ListingSummary[];
}

function relativeTime(iso: string | null): string {
  if (!iso) return 'Never confirmed';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'Unknown';
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function statusTone(status: ListingSummary['status']): 'verified' | 'live' | 'warning' | 'neutral' | 'danger' {
  if (status === 'active_verified') return 'verified';
  if (status === 'stale_warning') return 'warning';
  if (status === 'pending_verification') return 'live';
  if (status === 'auto_paused' || status === 'rejected') return 'danger';
  return 'neutral';
}

export default function LandlordDashboardPage() {
  const router = useRouter();
  const { user, ready, switchRole, apiFetch } = useAuth();

  const [data, setData] = useState<MineResponse | null>(null);
  const [incomingVisits, setIncomingVisits] = useState<VisitSummary[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [enablingRole, setEnablingRole] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const hasLandlordAccess =
    user?.roles.includes('landlord') ||
    user?.roles.includes('partner_broker') ||
    user?.roles.includes('admin') ||
    user?.roles.includes('trust_safety');

  const loadMine = useCallback(async () => {
    setLoading(true);
    try {
      const [res, vRes] = await Promise.all([
        apiFetch('/api/v1/listings/mine'),
        apiFetch('/api/v1/visits/landlord'),
      ]);
      if (res.ok) setData((await res.json()) as MineResponse);
      else setToast(`Could not load your listings (${res.status}). Tap Refresh to retry.`);
      if (vRes.ok) setIncomingVisits((await vRes.json()) as VisitSummary[]);
      else if (res.ok) setToast(`Could not load incoming visit requests (${vRes.status}).`);
    } catch {
      setToast('Could not reach KamraLelo API. Wait a moment and tap Refresh.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  async function handleVisitRespond(visitId: string, action: 'confirm' | 'decline' | 'mark_rented') {
    setBusyId(visitId);
    try {
      const res = await apiFetch(`/api/v1/visits/${visitId}/owner-confirm`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        setToast(
          action === 'confirm'
            ? 'Visit confirmed! H3 Captain dispatch triggered.'
            : `Visit updated: ${action}`,
        );
        await loadMine();
      } else {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        setToast(b.message ?? 'Could not update visit.');
      }
    } catch {
      setToast('Network error updating visit. Please try again.');
    } finally {
      setBusyId(null);
    }
  }

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    if (hasLandlordAccess) {
      void loadMine();
    }
  }, [hasLandlordAccess, loadMine, ready, router, user]);

  async function enableLandlord() {
    setEnablingRole(true);
    setToast(null);
    try {
      await switchRole('landlord', true);
      setToast('Landlord role enabled! You can now publish Rooms & Flats.');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Could not enable Landlord role.');
    } finally {
      setEnablingRole(false);
    }
  }

  async function handleConfirm(id: string) {
    setBusyId(id);
    setToast(null);
    try {
      const res = await apiFetch(`/api/v1/listings/${id}/confirm-availability`, {
        method: 'POST',
      });
      if (res.ok) {
        const updated = (await res.json()) as ListingSummary;
        setToast(
          updated.status === 'active_verified'
            ? 'Listing is now Active & live to seekers (freshness reset to 100%).'
            : `Freshness updated to 100%. Current status: "${updated.status.replace('_', ' ')}".`,
        );
        await loadMine();
      } else {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        setToast(b.message ?? 'Could not confirm availability.');
      }
    } catch {
      setToast('Network error confirming availability.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleApprove(id: string) {
    setBusyId(id);
    setToast(null);
    try {
      const res = await apiFetch(`/api/v1/listings/${id}/approve`, { method: 'POST' });
      if (res.ok) {
        setToast('Listing verified & live (dev fast-track approval).');
        await loadMine();
      } else {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        setToast(b.message ?? 'Could not approve listing.');
      }
    } catch {
      setToast('Network error approving listing.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleStatus(
    id: string,
    status: 'auto_paused' | 'occupied' | 'active_verified' | 'pending_verification',
  ) {
    setBusyId(id);
    setToast(null);
    try {
      const res = await apiFetch(`/api/v1/listings/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        setToast(`Listing status updated to "${status}".`);
        await loadMine();
      } else {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        setToast(b.message ?? 'Could not update listing status.');
      }
    } catch {
      setToast('Network error updating listing status.');
    } finally {
      setBusyId(null);
    }
  }

  if (!ready || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading landlord portal...
      </div>
    );
  }

  const filteredItems = (data?.items ?? []).filter((item) => {
    if (filter === 'active') return item.status === 'active_verified';
    if (filter === 'stale') return item.status === 'stale_warning' || item.status === 'auto_paused';
    if (filter === 'pending') return item.status === 'pending_verification';
    if (filter === 'occupied') return item.status === 'occupied';
    return true;
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link
              href="/"
              aria-label="Back to Home"
              className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Home</span>
            </Link>
            <span className="hidden text-slate-300 sm:inline">|</span>
            <div className="flex min-w-0 items-center gap-2">
              <BrandMark className="h-7 w-7 shrink-0 rounded-lg" />
              <span className="truncate font-display text-sm font-bold text-slate-900">
                Landlord<span className="hidden sm:inline"> Portal</span>
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/inbox"
              className={buttonClasses({ size: 'sm', variant: 'ghost', className: 'hidden sm:inline-flex' })}
            >
              <MessageSquare className="h-4 w-4" />
              Inbox
            </Link>
            <Link
              href="/account"
              className={buttonClasses({ size: 'sm', variant: 'ghost', className: 'hidden sm:inline-flex' })}
            >
              {user.fullName.split(' ')[0]}
            </Link>
            {hasLandlordAccess && (
              <Link
                href="/landlord/new"
                className={buttonClasses({ size: 'sm', variant: 'primary', className: 'shrink-0 whitespace-nowrap' })}
              >
                <Plus className="h-4 w-4" />
                <span className="sm:hidden">Add</span>
                <span className="hidden sm:inline">Add Room / Flat</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 pb-24 pt-6 sm:px-6 sm:py-8">
        {toast && (
          <div className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs font-medium text-indigo-950">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-indigo-700" />
              {toast}
            </span>
            <button type="button" onClick={() => setToast(null)} className="text-indigo-800 hover:underline">
              Dismiss
            </button>
          </div>
        )}

        {!hasLandlordAccess ? (
          <Card className="mx-auto max-w-lg space-y-4 p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700">
              <Sparkles className="h-6 w-6" />
            </div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Switch on Landlord Mode
            </h1>
            <p className="text-sm text-slate-500">
              Your account is currently Seeker-only. Enable the Landlord role to publish verified
              rooms &amp; flats in under 60 seconds.
            </p>
            <Button size="lg" disabled={enablingRole} onClick={() => void enableLandlord()}>
              {enablingRole ? 'Enabling Landlord Mode...' : 'Enable Landlord Role'}
            </Button>
          </Card>
        ) : (
          <>
            {/* Stats */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: 'Total Listings', value: data?.stats.total ?? 0, tone: 'text-slate-900' },
                { label: 'Active Verified', value: data?.stats.activeVerified ?? 0, tone: 'text-indigo-800' },
                { label: 'Needs Freshness Ping', value: data?.stats.staleCount ?? 0, tone: 'text-amber-600' },
                { label: 'Avg Freshness Score', value: `${data?.stats.avgFreshnessScore ?? 0}%`, tone: 'text-emerald-700' },
              ].map((s) => (
                <Card key={s.label} className="p-4">
                  <div className="text-xs font-medium text-slate-500">{s.label}</div>
                  <div className={`mt-1 font-display text-2xl font-bold tabular-nums ${s.tone}`}>
                    {s.value}
                  </div>
                </Card>
              ))}
            </div>

            {/* Incoming Visit Pings (Stage 5) */}
            {incomingVisits.length > 0 && (
              <Card className="space-y-3 border-amber-200 bg-amber-50/40 p-5">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Incoming Visit Pings ({incomingVisits.length})
                </h2>
                <div className="space-y-2.5">
                  {incomingVisits.map((v) => (
                    <div
                      key={v.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={v.status === 'requested' ? 'live' : 'verified'}>
                            {v.status.replace('_', ' ')}
                          </Badge>
                          <span className="text-xs font-semibold text-slate-900">
                            {v.seekerName} wants to visit {v.listingTitle}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {v.locality} · Mode: {v.mode.replace('_', ' ')}
                        </p>
                      </div>
                      {v.status === 'requested' ? (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={busyId === v.id}
                            onClick={() => void handleVisitRespond(v.id, 'confirm')}
                          >
                            Confirm Slot
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busyId === v.id}
                            onClick={() => void handleVisitRespond(v.id, 'mark_rented')}
                          >
                            Mark Rented
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busyId === v.id}
                            onClick={() => void handleVisitRespond(v.id, 'decline')}
                          >
                            Decline
                          </Button>
                        </div>
                      ) : (
                        <Link href={`/visits/${v.id}`} className={buttonClasses({ size: 'sm', variant: 'secondary' })}>
                          Track →
                        </Link>
                      )}
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* Filters */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {[
                  ['all', 'All'],
                  ['active', 'Active'],
                  ['stale', 'Needs Ping'],
                  ['pending', 'Pending'],
                  ['occupied', 'Occupied'],
                ].map(([key, label]) => (
                  <Chip key={key} active={filter === key} onClick={() => setFilter(key!)}>
                    {label}
                  </Chip>
                ))}
              </div>
              <Button size="sm" variant="secondary" onClick={() => void loadMine()} disabled={loading}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>

            {/* Listings */}
            {filteredItems.length === 0 ? (
              <Card className="p-8 text-center">
                <p className="text-sm font-semibold text-slate-900">No listings in this tab yet</p>
                <p className="mt-1 text-xs text-slate-600">
                  Add a private room or whole flat in Indore to start receiving verified visit requests.
                </p>
                <Link
                  href="/landlord/new"
                  className={buttonClasses({ size: 'sm', variant: 'primary', className: 'mt-4' })}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Room / Flat
                </Link>
              </Card>
            ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredItems.map((item) => {
                const thumb = item.media.find((m) => m.kind !== 'video_walkthrough')?.url;
                const freshnessColor =
                  item.freshnessScore >= 80
                    ? 'bg-emerald-500'
                    : item.freshnessScore >= 50
                      ? 'bg-amber-500'
                      : 'bg-red-500';
                return (
                  <Card key={item.id} className="overflow-hidden">
                    <div className="flex flex-col sm:flex-row">
                      <div className="relative h-36 w-full shrink-0 bg-gradient-to-br from-slate-800 via-slate-700 to-indigo-900 sm:h-auto sm:w-40">
                        {thumb && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(thumb) ? (
                          <img
                            src={thumb}
                            alt={item.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full flex-col items-center justify-center p-3 text-center text-white/80">
                            <Home className="mb-1 h-6 w-6" />
                            <span className="text-[11px] font-medium uppercase tracking-wide">
                              {item.bhkType.replace('_', ' ')}
                            </span>
                          </div>
                        )}
                        {item.instantVisitReady && (
                          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                            <Zap className="h-2.5 w-2.5" />
                            Instant
                          </span>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone={statusTone(item.status)}>
                              {item.status.replace('_', ' ')}
                            </Badge>
                            {item.verificationTier === 'field_verified' && (
                              <Badge tone="verified">
                                <ShieldCheck className="h-3 w-3" />
                                Verified
                              </Badge>
                            )}
                            {(() => {
                              const vCount = incomingVisits.filter((v) => v.listingId === item.id).length;
                              if (vCount === 0) return null;
                              return (
                                <Badge tone="neutral">
                                  {vCount} {vCount === 1 ? 'visit' : 'visits'}
                                </Badge>
                              );
                            })()}
                          </div>
                          <h3 className="font-display text-sm font-bold text-slate-900">
                            {item.title}
                          </h3>
                          <p className="flex items-center gap-1 text-xs text-slate-500">
                            <MapPin className="h-3 w-3" />
                            {item.propertyName} · {item.locality}
                          </p>
                          <div className="text-sm font-bold text-slate-900 tabular-nums">
                            {formatInrFromPaise(item.rentMonthlyPaise)}/mo
                            <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                              + {formatInrFromPaise(item.maintenancePaise)} maint · Deposit{' '}
                              {formatInrFromPaise(item.depositPaise)}
                            </span>
                          </div>
                        </div>

                        {/* Freshness Bar */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="flex items-center gap-1 text-slate-500">
                              <Clock className="h-3 w-3" />
                              Confirmed {relativeTime(item.lastConfirmedAt)}
                            </span>
                            <span className="font-semibold text-slate-700 tabular-nums">
                              Freshness {item.freshnessScore}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                            <div
                              className={`h-full rounded-full transition-all ${freshnessColor}`}
                              style={{ width: `${item.freshnessScore}%` }}
                            />
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="flex flex-wrap gap-2">
                          {item.status === 'draft' && (
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={busyId === item.id}
                              onClick={() => void handleStatus(item.id, 'pending_verification')}
                            >
                              Submit for Review
                            </Button>
                          )}
                          {(item.status === 'occupied' || item.status === 'auto_paused') && (
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={busyId === item.id}
                              onClick={() => void handleConfirm(item.id)}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Mark Available Again
                            </Button>
                          )}
                          {(item.status === 'active_verified' || item.status === 'stale_warning') && (
                            <Button
                              size="sm"
                              variant={item.status === 'stale_warning' ? 'accent' : 'primary'}
                              disabled={busyId === item.id}
                              onClick={() => void handleConfirm(item.id)}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Still Available
                            </Button>
                          )}
                          {item.status === 'pending_verification' &&
                            (user?.roles.includes('admin') || user?.roles.includes('trust_safety')) && (
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={busyId === item.id}
                                onClick={() => void handleApprove(item.id)}
                              >
                                Approve &amp; Publish
                              </Button>
                            )}
                          {item.status === 'active_verified' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busyId === item.id}
                              onClick={() => void handleStatus(item.id, 'auto_paused')}
                            >
                              <PauseCircle className="h-3.5 w-3.5" />
                              Pause
                            </Button>
                          )}
                          {(item.status === 'active_verified' || item.status === 'stale_warning') && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busyId === item.id}
                              onClick={() => void handleStatus(item.id, 'occupied')}
                            >
                              Mark Rented
                            </Button>
                          )}
                          <Link
                            href={`/listings/${item.slug}`}
                            className={buttonClasses({ size: 'sm', variant: 'ghost' })}
                          >
                            Preview
                          </Link>
                          <Link
                            href={`/tools/rent-agreement?property=${encodeURIComponent(item.propertyName)}&rent=${Math.round(item.rentMonthlyPaise / 100)}`}
                            className={buttonClasses({ size: 'sm', variant: 'ghost' })}
                          >
                            Agreement
                          </Link>
                        </div>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
