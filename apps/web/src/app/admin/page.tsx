'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Flag,
  Map,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {
  AdminOverviewResponse,
  FreshnessSweepResult,
} from '@roomrenter/contracts';
import { formatInrFromPaise } from '@roomrenter/geo-utils';
import { Badge, Button, buttonClasses, Card, Chip } from '@roomrenter/ui';
import { useAuth } from '../../lib/auth-context';

type Tab = 'queue' | 'reports' | 'disputes' | 'heatmap' | 'funnel' | 'audit';

interface FunnelResponse {
  windowDays: number;
  totalEvents: number;
  stages: Array<{
    event: string;
    label: string;
    count: number;
    conversionFromPrevPct: number | null;
  }>;
  whatsappShares: number;
  topLocalities: Array<{ locality: string; count: number }>;
}

interface IntegrationsStatus {
  neonDb: boolean;
  cloudflareR2: boolean;
  googleAuth?: boolean;
  emailOtp?: boolean;
  msg91Sms: boolean;
  razorpay: boolean;
  leegality: boolean;
  exotel: boolean;
  posthog: boolean;
}

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://kamralelo.vercel.app').replace(/\/+$/, '');
const WHATSAPP_BETA_BLURB = `Finding a clean room or flat in Indore without random broker spam?
Check KamraLelo (Indore Beta) — rooms & flats in Vijay Nagar, Palasia & Bhawarkua with transparent rent/deposit breakdown:
${SITE_URL}/explore`;

export default function AdminConsolePage() {
  const router = useRouter();
  const { user, ready, apiFetch, logout } = useAuth();
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [funnel, setFunnel] = useState<FunnelResponse | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationsStatus | null>(null);
  const [tab, setTab] = useState<Tab>('queue');
  const [sweepResult, setSweepResult] = useState<FreshnessSweepResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isAdmin =
    user?.roles.includes('admin') || user?.roles.includes('trust_safety');

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch('/api/v1/admin/overview');
      if (res.status === 403) {
        setError('Admin or Trust & Safety role required. Add your email to ADMIN_EMAILS (or phone to ADMIN_PHONES) on Render and sign in again.');
        return;
      }
      if (res.ok) {
        setData((await res.json()) as AdminOverviewResponse);
      } else {
        setError('Could not load admin overview right now. Please retry.');
      }
      const [fRes, iRes] = await Promise.all([
        apiFetch('/api/v1/admin/funnel?days=30').catch(() => null),
        apiFetch('/api/v1/admin/integrations').catch(() => null),
      ]);
      if (fRes?.ok) {
        setFunnel((await fRes.json()) as FunnelResponse);
      }
      if (iRes?.ok) {
        setIntegrations((await iRes.json()) as IntegrationsStatus);
      }
    } catch {
      setError('Network error loading admin console. Please retry.');
    }
  }, [apiFetch]);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace('/login?next=/admin');
      return;
    }
    if (isAdmin) void load();
    else setError('Admin or Trust & Safety role required. Add your email to ADMIN_EMAILS (or phone to ADMIN_PHONES) on Render and sign in on /login.');
  }, [isAdmin, load, ready, router, user]);

  async function runAction(path: string, body?: object, note?: string) {
    setBusy(true);
    setToast(null);
    try {
      const res = await apiFetch(path, {
        method: 'POST',
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(b.message ?? 'Action failed');
      }
      if (note) setToast(note);
      await load();
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleFreshnessSweep() {
    setBusy(true);
    setToast(null);
    try {
      const res = await apiFetch('/api/v1/admin/freshness-sweep', { method: 'POST' });
      if (res.ok) {
        const result = (await res.json()) as FreshnessSweepResult;
        setSweepResult(result);
        setToast(
          `Freshness sweep done: checked ${result.checked}, decayed ${result.decayed}, warned ${result.warned}, auto-paused ${result.autoPaused}.`,
        );
        await load();
      } else {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        setToast(b.message ?? 'Freshness sweep failed.');
      }
    } catch {
      setToast('Network error running freshness sweep.');
    } finally {
      setBusy(false);
    }
  }

  if (!ready || !user) return null;

  return (
    <div className="min-h-screen bg-slate-50 pb-24 md:pb-12">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
              <ArrowLeft className="h-4 w-4" />
              Home
            </Link>
            <span className="text-slate-300">|</span>
            <span className="flex items-center gap-1.5 font-display text-sm font-bold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-indigo-700" />
              Admin &amp; Trust Console
            </span>
          </div>
          {isAdmin && (
            <Button size="sm" variant="accent" disabled={busy} onClick={() => void handleFreshnessSweep()}>
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
              Run Freshness Sweep
            </Button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        {error && (
          <Card className="space-y-3 border-amber-200 bg-amber-50 p-6 text-center">
            <ShieldAlert className="mx-auto h-8 w-8 text-amber-600" />
            <h1 className="font-display text-lg font-bold text-slate-900">Restricted Console</h1>
            <p className="text-sm text-amber-900">{error}</p>
            <Button
              variant="primary"
              onClick={() => {
                void logout().finally(() => router.push('/login?next=/admin'));
              }}
            >
              Sign Out &amp; Switch to Admin Account
            </Button>
          </Card>
        )}

        {toast && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs font-medium text-indigo-950">
            {toast}
          </div>
        )}

        {data && (
          <>
            {/* KPI Strip */}
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { label: 'Total', value: data.stats.totalListings, tone: 'text-slate-900' },
                { label: 'Active Verified', value: data.stats.activeVerified, tone: 'text-indigo-800' },
                { label: 'Pending Queue', value: data.stats.pendingQueue, tone: 'text-amber-600' },
                { label: 'Stale / Paused', value: data.stats.staleOrPaused, tone: 'text-orange-600' },
                { label: 'Open Reports', value: data.stats.openReports, tone: 'text-red-600' },
                { label: 'Escrow Disputes', value: data.stats.disputedEscrows, tone: 'text-red-700' },
              ].map((s) => (
                <Card key={s.label} className="p-4">
                  <div className="text-[11px] font-medium text-slate-500">{s.label}</div>
                  <div className={`mt-1 font-display text-2xl font-bold tabular-nums ${s.tone}`}>
                    {s.value}
                  </div>
                </Card>
              ))}
            </div>

            {sweepResult && (
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-900 px-4 py-2.5 text-xs text-white tabular-nums">
                <span className="font-semibold text-amber-300">Last Ghost-Listing Sweep</span>
                <span>Checked: {sweepResult.checked}</span>
                <span>Decayed: {sweepResult.decayed}</span>
                <span>Warned: {sweepResult.warned}</span>
                <span>Auto-Paused: {sweepResult.autoPaused}</span>
              </div>
            )}

            {/* Tabs */}
            <div className="flex flex-wrap gap-2">
              <Chip active={tab === 'queue'} onClick={() => setTab('queue')}>
                <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                Moderation Queue ({data.pendingListings.length})
              </Chip>
              <Chip active={tab === 'reports'} onClick={() => setTab('reports')}>
                <Flag className="mr-1 h-3.5 w-3.5" />
                Reports ({data.openReports.length})
              </Chip>
              <Chip active={tab === 'disputes'} onClick={() => setTab('disputes')}>
                <ShieldAlert className="mr-1 h-3.5 w-3.5" />
                Disputes ({data.disputedOffers.length})
              </Chip>
              <Chip active={tab === 'heatmap'} onClick={() => setTab('heatmap')}>
                <Map className="mr-1 h-3.5 w-3.5" />
                H3 Supply Heatmap
              </Chip>
              <Chip active={tab === 'funnel'} onClick={() => setTab('funnel')}>
                <Activity className="mr-1 h-3.5 w-3.5" />
                Beta Funnel ({funnel?.totalEvents ?? 0})
              </Chip>
              <Chip active={tab === 'audit'} onClick={() => setTab('audit')}>
                <ScrollText className="mr-1 h-3.5 w-3.5" />
                Audit Log ({data.auditLogs.length})
              </Chip>
            </div>

            {/* Tab 1: Moderation Queue */}
            {tab === 'queue' && (
              <div className="space-y-3">
                {data.pendingListings.length === 0 ? (
                  <Card className="p-6 text-center text-xs text-slate-500">Moderation queue is clear!</Card>
                ) : (
                  data.pendingListings.map((l) => (
                    <Card key={l.id} className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                      <div>
                        <div className="flex items-center gap-2">
                          <Badge tone="live">Pending Review</Badge>
                          <span className="font-mono text-[10px] text-slate-500">H3:{l.h3Res9}</span>
                        </div>
                        <h3 className="mt-1 font-display text-sm font-bold text-slate-900">{l.title}</h3>
                        <p className="text-xs text-slate-500">
                          {l.propertyName} · {l.locality} · {formatInrFromPaise(l.rentMonthlyPaise)}/mo
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={busy}
                          onClick={() => void runAction(`/api/v1/admin/listings/${l.id}/verify`, { action: 'approve' }, `Approved "${l.title}" as field_verified!`)}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void runAction(`/api/v1/admin/listings/${l.id}/verify`, { action: 'reject' }, `Rejected "${l.title}".`)}
                        >
                          Reject
                        </Button>
                      </div>
                    </Card>
                  ))
                )}
              </div>
            )}

            {/* Tab 2: Reports */}
            {tab === 'reports' && (
              <div className="space-y-3">
                {data.openReports.length === 0 ? (
                  <Card className="p-6 text-center text-xs text-slate-500">No open reports.</Card>
                ) : (
                  data.openReports.map((r) => (
                    <Card key={r.id} className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                      <div>
                        <div className="flex items-center gap-2">
                          <Badge tone="danger">{r.reason.replace('_', ' ')}</Badge>
                          <span className="text-xs font-semibold text-slate-900">{r.listingTitle}</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">{r.locality} · {r.details ?? 'No details provided'}</p>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="accent"
                          disabled={busy}
                          onClick={() => void runAction(`/api/v1/admin/reports/${r.id}/resolve`, { resolution: 'valid_pause' }, `Resolved & auto-paused "${r.listingTitle}".`)}
                        >
                          Valid → Auto-Pause
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void runAction(`/api/v1/admin/reports/${r.id}/resolve`, { resolution: 'dismiss' }, 'Report dismissed.')}
                        >
                          Dismiss
                        </Button>
                      </div>
                    </Card>
                  ))
                )}
              </div>
            )}

            {/* Tab 3: Escrow Disputes */}
            {tab === 'disputes' && (
              <div className="space-y-3">
                {data.disputedOffers.length === 0 ? (
                  <Card className="p-6 text-center text-xs text-slate-500">
                    No active escrow disputes. Freeze an offer in <code>/vault/[id]</code> to see it appear here.
                  </Card>
                ) : (
                  data.disputedOffers.map((o) => (
                    <Card key={o.id} className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                      <div>
                        <Badge tone="danger">Dispute Frozen</Badge>
                        <h3 className="mt-1 font-display text-sm font-bold text-slate-900">{o.listingTitle}</h3>
                        <p className="text-xs text-slate-500">
                          Token {formatInrFromPaise(o.tokenPaise)} · Reason: {o.disputeReason}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="accent"
                        disabled={busy}
                        onClick={() => void runAction(`/api/v1/admin/disputes/${o.id}/refund`, undefined, 'Refunded 100% Deposit Shield token & relisted!')}
                      >
                        Refund 100% &amp; Relist
                      </Button>
                    </Card>
                  ))
                )}
              </div>
            )}

            {/* Tab 4: H3 Supply Heatmap */}
            {tab === 'heatmap' && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.heatmap.map((cell) => {
                  const tone =
                    cell.supplySignal === 'healthy'
                      ? 'border-emerald-200 bg-emerald-50/60'
                      : cell.supplySignal === 'stale_risk'
                        ? 'border-amber-300 bg-amber-50/70'
                        : 'border-red-200 bg-red-50/50';
                  return (
                    <Card key={cell.locality} className={`space-y-2 p-4 ${tone}`}>
                      <div className="flex items-center justify-between">
                        <span className="font-display text-sm font-bold text-slate-900">{cell.locality}</span>
                        <Badge tone={cell.supplySignal === 'healthy' ? 'verified' : cell.supplySignal === 'stale_risk' ? 'warning' : 'danger'}>
                          {cell.supplySignal.replace('_', ' ')}
                        </Badge>
                      </div>
                      <div className="font-mono text-[10px] text-slate-500">H3-8: {cell.h3Res8}</div>
                      <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs tabular-nums">
                        <div className="rounded-lg bg-white/80 p-1.5">
                          <div className="font-bold text-slate-900">{cell.activeCount}</div>
                          <div className="text-[10px] text-slate-500">Active</div>
                        </div>
                        <div className="rounded-lg bg-white/80 p-1.5">
                          <div className="font-bold text-slate-900">{cell.avgFreshness}%</div>
                          <div className="text-[10px] text-slate-500">Freshness</div>
                        </div>
                        <div className="rounded-lg bg-white/80 p-1.5">
                          <div className="font-bold text-slate-900">{cell.instantReadyCount}</div>
                          <div className="text-[10px] text-slate-500">Instant</div>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}

            {/* Tab 5: Live Indore Beta Funnel & WhatsApp Share */}
            {tab === 'funnel' && (
              <div className="grid gap-4 lg:grid-cols-3">
                <Card className="p-4 lg:col-span-2 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      30-Day Conversion Funnel (Indore)
                    </h3>
                    <span className="text-[11px] font-medium text-slate-500">
                      WhatsApp Shares: <strong className="text-slate-900">{funnel?.whatsappShares ?? 0}</strong>
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {(funnel?.stages ?? []).map((stage) => {
                      const topCount = Math.max(1, funnel?.stages[0]?.count ?? 1);
                      const widthPct = Math.min(
                        100,
                        Math.max(stage.count > 0 ? 6 : 0, Math.round((stage.count / topCount) * 100)),
                      );
                      return (
                        <div key={stage.event} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-700">{stage.label}</span>
                            <span className="tabular-nums text-slate-600">
                              <strong className="text-slate-900">{stage.count}</strong>
                              {stage.conversionFromPrevPct !== null && (
                                <span className="ml-1.5 text-[10px] text-indigo-800">
                                  ({stage.conversionFromPrevPct}% of prev)
                                </span>
                              )}
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-indigo-700 transition-all"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>

                <div className="space-y-4">
                  <Card className="p-4 space-y-2.5">
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Top Localities by Demand
                    </h3>
                    {funnel && funnel.topLocalities.length > 0 ? (
                      <div className="space-y-1.5 text-xs">
                        {funnel.topLocalities.map((loc) => (
                          <div key={loc.locality} className="flex items-center justify-between">
                            <span className="text-slate-700">{loc.locality}</span>
                            <span className="font-bold tabular-nums text-slate-900">{loc.count}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">No events recorded yet. Open /explore to start tracking!</p>
                    )}
                  </Card>

                  <Card className="p-4 space-y-2.5">
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      WhatsApp Group Invite (Zero Ad Spend)
                    </h3>
                    <pre className="whitespace-pre-wrap rounded-xl bg-slate-50 p-2.5 text-[11px] text-slate-700 border border-slate-200">
                      {WHATSAPP_BETA_BLURB}
                    </pre>
                    <Button
                      size="sm"
                      variant="primary"
                      className="w-full"
                      onClick={async () => {
                        try {
                          if (!navigator.clipboard) throw new Error('Clipboard unavailable');
                          await navigator.clipboard.writeText(WHATSAPP_BETA_BLURB);
                          setToast('Copied Indore WhatsApp invite blurb!');
                        } catch {
                          setToast('Could not copy automatically — please copy the text above.');
                        }
                      }}
                    >
                      Copy WhatsApp Blurb
                    </Button>
                  </Card>

                  {integrations && (
                    <Card className="p-4 space-y-2">
                      <h3 className="font-display text-sm font-bold text-slate-900">
                        Live Integrations Status
                      </h3>
                      <div className="space-y-1.5 text-xs">
                        {([
                          ['Neon PostgreSQL', integrations.neonDb],
                          ['Cloudflare R2', integrations.cloudflareR2],
                          ['Google Sign-In', Boolean(integrations.googleAuth)],
                          ['Email OTP (Resend/Brevo)', Boolean(integrations.emailOtp)],
                          ['MSG91 SMS OTP', integrations.msg91Sms],
                          ['Razorpay Route', integrations.razorpay],
                          ['Leegality e-Sign', integrations.leegality],
                          ['Exotel Calling', integrations.exotel],
                        ] as const).map(([label, live]) => (
                          <div key={label} className="flex items-center justify-between">
                            <span className="text-slate-700">{label}</span>
                            <Badge tone={live ? 'verified' : 'neutral'}>
                              {live ? 'Live' : 'Mock'}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </Card>
                  )}
                </div>
              </div>
            )}

            {/* Tab 6: Immutable Audit Log */}
            {tab === 'audit' && (
              <Card className="overflow-x-auto p-4">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3 font-medium">Action</th>
                      <th className="py-2 pr-3 font-medium">Summary</th>
                      <th className="py-2 pr-3 font-medium">Actor</th>
                      <th className="py-2 font-medium">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.auditLogs.map((log) => (
                      <tr key={log.id} className="border-b border-slate-100 text-slate-700">
                        <td className="py-2 pr-3 font-mono text-[11px] font-semibold text-indigo-800">
                          <span className="inline-flex items-center gap-1">
                            <Activity className="h-3 w-3" />
                            {log.action}
                          </span>
                        </td>
                        <td className="py-2 pr-3">{log.summary}</td>
                        <td className="py-2 pr-3 font-mono text-[10px] text-slate-500">
                          {log.actorId.slice(0, 12)}
                        </td>
                        <td className="py-2 text-slate-500 tabular-nums">
                          {new Date(log.createdAt).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </>
        )}
      </main>
    </div>
  );
}
