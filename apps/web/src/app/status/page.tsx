'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Home, RefreshCw } from 'lucide-react';
import type { HealthResponse } from '@roomrenter/contracts';
import { Badge, Button, Card } from '@roomrenter/ui';

export default function StatusPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkedOnce, setCheckedOnce] = useState(false);

  async function probeApi() {
    setLoading(true);
    setCheckedOnce(false);
    setHealthError(null);
    const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
    try {
      const res = await fetch(`${baseUrl}/api/v1/health`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(45000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setHealth((await res.json()) as HealthResponse);
    } catch {
      setHealth(null);
      setHealthError('Could not reach KamraLelo services right now. Please try again in a moment.');
    } finally {
      setLoading(false);
      setCheckedOnce(true);
    }
  }

  useEffect(() => {
    void probeApi();
  }, []);

  const isHealthy = health?.status === 'ok';
  const headline = isHealthy
    ? 'All services operational'
    : health
      ? 'Partial service disruption'
      : checkedOnce
        ? 'Services unreachable'
        : 'Checking service status...';

  const services = [
    {
      name: 'Listings & Search',
      desc: 'Browsing rooms, flats, and Indore localities',
      ok: isHealthy,
    },
    {
      name: 'Accounts & Visits',
      desc: 'Sign-in, saved homes, and visit requests',
      ok: health?.dependencies?.postgres?.status === 'ok',
    },
    {
      name: 'Safe Chat & Tools',
      desc: 'Pre-booking chat, Rent Estimator, and HRA receipts',
      ok: isHealthy,
    },
  ];

  return (
    <div className="min-h-screen bg-[#f6f7fb]">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-950">
              <ArrowLeft className="h-4 w-4" />
              Home
            </Link>
            <span className="text-slate-300">|</span>
            <span className="flex items-center gap-1.5 font-display text-sm font-bold text-slate-900">
              <Home className="h-4 w-4 text-[#312e81]" />
              Service Status
            </span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => void probeApi()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
        <Card className="space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h1 className="flex items-center gap-2 font-display text-xl font-bold text-slate-950">
                {isHealthy && <CheckCircle2 className="h-5 w-5 text-[#312e81]" />}
                {headline}
              </h1>
              <p className="text-xs text-slate-600">
                Live availability for KamraLelo Indore.
              </p>
            </div>
            <Badge
              tone={
                isHealthy
                  ? 'verified'
                  : health
                    ? 'warning'
                    : checkedOnce
                      ? 'danger'
                      : 'neutral'
              }
            >
              {isHealthy ? 'OPERATIONAL' : health ? 'DEGRADED' : checkedOnce ? 'OFFLINE' : 'CHECKING'}
            </Badge>
          </div>

          {healthError && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
              {healthError}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            {services.map((svc) => (
              <div key={svc.name} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">{svc.name}</span>
                  <Badge tone={svc.ok ? 'verified' : checkedOnce ? 'danger' : 'neutral'}>
                    {svc.ok ? 'Active' : checkedOnce ? 'Issue' : 'Checking'}
                  </Badge>
                </div>
                <p className="mt-1.5 text-xs text-slate-600">{svc.desc}</p>
              </div>
            ))}
          </div>
        </Card>
      </main>
    </div>
  );
}
