'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Home, RefreshCw } from 'lucide-react';
import type { HealthResponse } from '@roomrenter/contracts';
import { Badge, Button, Card } from '@roomrenter/ui';

export default function StatusPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkedOnce, setCheckedOnce] = useState(false);

  async function probeApi() {
    setLoading(true);
    setHealthError(null);
    const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
    try {
      const res = await fetch(`${baseUrl}/api/v1/health`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setHealth((await res.json()) as HealthResponse);
    } catch (err) {
      setHealth(null);
      setHealthError(err instanceof Error ? err.message : 'API unreachable');
    } finally {
      setLoading(false);
      setCheckedOnce(true);
    }
  }

  useEffect(() => {
    void probeApi();
  }, []);

  const overallLabel = health
    ? health.status.toUpperCase()
    : checkedOnce
      ? 'UNREACHABLE'
      : 'CHECKING...';

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-950">
              <ArrowLeft className="h-4 w-4" />
              Home
            </Link>
            <span className="text-slate-300">|</span>
            <span className="flex items-center gap-1.5 font-display text-sm font-bold text-slate-900">
              <Home className="h-4 w-4 text-[#085f55]" />
              System Status
            </span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => void probeApi()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Status
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h1 className="font-display text-lg font-bold text-slate-900">RoomLelo Service Status</h1>
              <p className="text-xs text-slate-600">
                Live health check for core API and database services.
              </p>
            </div>
            <Badge
              tone={
                health?.status === 'ok'
                  ? 'verified'
                  : health?.status === 'degraded'
                    ? 'warning'
                    : checkedOnce
                      ? 'danger'
                      : 'neutral'
              }
            >
              {overallLabel}
            </Badge>
          </div>
          {healthError && (
            <div className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
              Could not reach the API right now ({healthError}). Free-tier instances may take ~30 seconds to wake up.
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            {(['postgres', 'redis', 'typesense'] as const).map((dep) => {
              const info = health?.dependencies[dep];
              const isOptional = dep === 'redis' || dep === 'typesense';
              const statusText = info
                ? info.status === 'ok'
                  ? 'operational'
                  : isOptional
                    ? 'not enabled'
                    : 'down'
                : checkedOnce
                  ? 'unavailable'
                  : 'checking';
              return (
                <div key={dep} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold capitalize text-slate-800">{dep}</span>
                    <Badge
                      tone={
                        info?.status === 'ok'
                          ? 'verified'
                          : isOptional
                            ? 'neutral'
                            : checkedOnce
                              ? 'danger'
                              : 'neutral'
                      }
                    >
                      {statusText}
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
                    {info?.latencyMs !== undefined
                      ? `Latency: ${info.latencyMs}ms`
                      : info?.status === 'down' && isOptional
                        ? 'Optional in pilot (using PostgreSQL fallback)'
                        : checkedOnce
                          ? info?.detail ?? '—'
                          : 'Running health check...'}
                  </p>
                </div>
              );
            })}
          </div>
        </Card>
      </main>
    </div>
  );
}
