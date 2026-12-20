'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Home, RefreshCw, ShieldCheck } from 'lucide-react';
import type { HealthResponse } from '@roomrenter/contracts';
import { Badge, Button, Card } from '@roomrenter/ui';

const BUILD_STAGES = [
  { id: '0', label: 'Repo, Infra & Design System', status: 'done' },
  { id: '1', label: 'Auth (Phone OTP), Roles & Consent', status: 'done' },
  { id: '2', label: 'Landlord Wizard & Media Pipeline', status: 'done' },
  { id: '3', label: 'Search Engine & H3 Map Clusters', status: 'done' },
  { id: '4', label: 'Listing Detail & SEO Pages', status: 'done' },
  { id: '5', label: 'Visits & H3 Captain Dispatch', status: 'done' },
  { id: '6', label: 'Masked Chat & Virtual Calls', status: 'done' },
  { id: '7', label: 'Escrow, e-Sign & Double-Entry Ledger', status: 'done' },
  { id: '8', label: 'Trust Engine, Sweep & Admin Console', status: 'done' },
  { id: '9', label: 'Security Headers, Tests & CI/CD', status: 'done' },
];

export default function StatusPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function probeApi() {
    setLoading(true);
    setHealthError(null);
    const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
    try {
      const res = await fetch(`${baseUrl}/api/v1/health`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setHealth((await res.json()) as HealthResponse);
    } catch (err) {
      setHealth(null);
      setHealthError(err instanceof Error ? err.message : 'API unreachable');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void probeApi();
  }, []);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
              <ArrowLeft className="h-4 w-4" />
              Home
            </Link>
            <span className="text-slate-300">|</span>
            <span className="flex items-center gap-1.5 font-display text-sm font-bold text-slate-900">
              <Home className="h-4 w-4 text-teal-600" />
              System Status
            </span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => void probeApi()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Probe API
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h1 className="font-display text-lg font-bold text-slate-900">API &amp; Dependency Health</h1>
              <p className="text-xs text-slate-500">Probes PostgreSQL, Redis, and Typesense via <code>GET /api/v1/health</code></p>
            </div>
            <Badge tone={health?.status === 'ok' ? 'verified' : health?.status === 'degraded' ? 'warning' : 'neutral'}>
              {health ? health.status.toUpperCase() : 'OFFLINE'}
            </Badge>
          </div>
          {healthError && (
            <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {healthError}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            {(['postgres', 'redis', 'typesense'] as const).map((dep) => {
              const info = health?.dependencies[dep];
              return (
                <div key={dep} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold capitalize text-slate-800">{dep}</span>
                    <Badge tone={info?.status === 'ok' ? 'verified' : info?.status === 'down' ? 'danger' : 'neutral'}>
                      {info?.status ?? 'pending'}
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
                    {info?.latencyMs !== undefined ? `Latency: ${info.latencyMs}ms` : info?.detail ?? '—'}
                  </p>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-teal-600" />
            <h2 className="font-display text-base font-bold text-slate-900">All 10 Engineering Stages (0 → 9)</h2>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {BUILD_STAGES.map((s) => (
              <div key={s.id} className="flex items-center gap-2.5 rounded-xl border border-teal-200 bg-teal-50/50 px-3.5 py-2.5 text-xs font-medium text-slate-900">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-600" />
                Stage {s.id} — {s.label}
              </div>
            ))}
          </div>
        </Card>
      </main>
    </div>
  );
}
