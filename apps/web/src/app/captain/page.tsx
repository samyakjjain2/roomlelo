'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Bike,
  CheckCircle2,
  MapPin,
  Navigation,
  RefreshCw,
  Star,
  Wallet,
  Zap,
} from 'lucide-react';
import type { CaptainProfile, DispatchAssignment, VisitSummary } from '@roomrenter/contracts';
import { formatInrFromPaise } from '@roomrenter/geo-utils';
import { Badge, Button, Card } from '@roomrenter/ui';
import { useAuth } from '../../lib/auth-context';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

interface CaptainDash {
  profile: CaptainProfile;
  offeredDispatches: Array<{ dispatch: DispatchAssignment; visit: VisitSummary }>;
  activeJobs: VisitSummary[];
}

export default function CaptainAppPage() {
  const router = useRouter();
  const { user, ready, apiFetch } = useAuth();
  const [dash, setDash] = useState<CaptainDash | null>(null);
  const [roleDenied, setRoleDenied] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [devHelpersEnabled, setDevHelpersEnabled] = useState(false);
  const [otpByVisit, setOtpByVisit] = useState<Record<string, string>>({});
  const [ratingByVisit, setRatingByVisit] = useState<Record<string, number>>({});
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadDash = useCallback(async () => {
    try {
      const res = await apiFetch('/api/v1/captains/me');
      if (res.status === 403) {
        setRoleDenied(true);
        return;
      }
      if (res.ok) {
        setRoleDenied(false);
        setLoadError(null);
        setDash((await res.json()) as CaptainDash);
      } else {
        setLoadError(`Could not load Captain dashboard (${res.status}).`);
      }
    } catch {
      setLoadError('Network error loading Captain dashboard.');
    }
  }, [apiFetch]);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    if (roleDenied) return;
    void fetch(`${API_BASE}/api/v1/health`)
      .then((r) => (r.ok ? r.json() : null))
      .then((h: { devHelpersEnabled?: boolean } | null) => {
        if (h?.devHelpersEnabled) setDevHelpersEnabled(true);
      })
      .catch(() => undefined);
    void loadDash();
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        void loadDash();
      }
    }, 5000);
    const onVisible = () => {
      if (!document.hidden) void loadDash();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loadDash, ready, roleDenied, router, user]);

  async function toggleDuty() {
    if (!dash) return;
    setBusy(true);
    const goingOnline = !dash.profile.isOnline;
    const sendDuty = async (coords?: { lat: number; lng: number }) => {
      try {
        const res = await apiFetch('/api/v1/captains/duty', {
          method: 'POST',
          body: JSON.stringify({
            isOnline: goingOnline,
            ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
          }),
        });
        if (res.ok) {
          setToast(goingOnline ? 'You are ONLINE — ready for H3 dispatches!' : 'You are now Off Duty.');
          await loadDash();
        } else {
          const b = (await res.json().catch(() => ({}))) as { message?: string };
          setToast(b.message ?? 'Could not update duty status.');
        }
      } catch {
        setToast('Network error updating duty status.');
      } finally {
        setBusy(false);
      }
    };
    if (goingOnline && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => void sendDuty({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => void sendDuty(),
        { enableHighAccuracy: true, timeout: 6000, maximumAge: 15000 },
      );
      return;
    }
    await sendDuty();
  }

  async function respond(dispatchId: string, accept: boolean) {
    setBusy(true);
    try {
      const res = await apiFetch(`/api/v1/dispatches/${dispatchId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ accept }),
      });
      if (res.ok) {
        setToast(accept ? 'Dispatch accepted! Navigate to property.' : 'Skipped — cascaded to next nearby Captain.');
        await loadDash();
      } else {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        setToast(b.message ?? 'Could not respond to dispatch.');
      }
    } catch {
      setToast('Network error responding to dispatch.');
    } finally {
      setBusy(false);
    }
  }

  async function postAction(path: string, body: object | undefined, okMsg: string) {
    setBusy(true);
    setToast(null);
    try {
      const res = await apiFetch(path, {
        method: 'POST',
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const json = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) throw new Error(json.message ?? 'Action failed');
      setToast(okMsg);
      await loadDash();
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  if (roleDenied) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 px-6 text-center text-slate-200">
        <Bike className="h-10 w-10 text-amber-400" />
        <h1 className="font-display text-xl font-bold text-white">Verified Captain Access Only</h1>
        <p className="max-w-md text-sm text-slate-400">
          Your account is not onboarded as a background-verified KamraLelo Visit Captain yet. Ask an admin to grant the <code className="font-mono text-amber-300">captain</code> role.
        </p>
        <Link href="/explore" className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300">
          Back to Explore
        </Link>
      </div>
    );
  }

  if (loadError && !dash) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-950 px-6 text-center text-slate-200">
        <p className="text-sm text-amber-300">{loadError}</p>
        <Button size="sm" variant="accent" onClick={() => void loadDash()}>Retry</Button>
      </div>
    );
  }

  if (!ready || !user || !dash) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-300">
        Loading Captain App...
      </div>
    );
  }

  const p = dash.profile;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-24 md:pb-12">
      {/* High-contrast outdoor header */}
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-900/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center gap-1 text-sm text-slate-300 hover:text-white">
              <ArrowLeft className="h-4 w-4" />
              Exit
            </Link>
            <div className="flex items-center gap-2 font-display text-sm font-bold text-white">
              <Bike className="h-5 w-5 text-amber-400" />
              Visit Captain
            </div>
          </div>
          <Button
            size="sm"
            variant={p.isOnline ? 'accent' : 'secondary'}
            disabled={busy}
            onClick={() => void toggleDuty()}
          >
            {p.isOnline ? 'ONLINE' : 'GO ONLINE'}
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 py-6">
        {toast && (
          <div className="rounded-xl border border-amber-400/40 bg-amber-400/15 px-4 py-3 text-xs font-medium text-amber-200">
            {toast}
          </div>
        )}

        {/* Earnings & Stats */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Wallet className="h-3.5 w-3.5 text-amber-400" />
              Earnings Today
            </div>
            <div className="mt-1 font-display text-2xl font-bold text-amber-400 tabular-nums">
              {formatInrFromPaise(p.earningsTodayPaise)}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <div className="text-xs text-slate-400">Completed Visits</div>
            <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
              {p.completedVisits}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <div className="text-xs text-slate-400">Captain Rating</div>
            <div className="mt-1 flex items-center gap-1 font-display text-2xl font-bold text-emerald-400 tabular-nums">
              <Star className="h-5 w-5 fill-emerald-400" />
              {p.rating.toFixed(1)}
            </div>
          </div>
        </div>

        {/* Incoming Dispatch Offers */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-white">
              Incoming Dispatch Pings ({dash.offeredDispatches.length})
            </h2>
            <button
              type="button"
              onClick={() => void loadDash()}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>

          {dash.offeredDispatches.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-6 text-center text-xs text-slate-400">
              No pending offers right now. Stay online in cell <code className="font-mono text-indigo-400">{p.h3Res9}</code>.
            </div>
          ) : (
            dash.offeredDispatches.map(({ dispatch, visit }) => (
              <div
                key={dispatch.id}
                className="space-y-3 rounded-2xl border-2 border-amber-400 bg-slate-900 p-5 shadow-lg"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge tone="live">
                    <Zap className="h-3 w-3" />
                    NEW DISPATCH · {dispatch.distanceMeters}m · ETA {dispatch.etaMinutes}m
                  </Badge>
                  <span className="font-display text-lg font-bold text-amber-400 tabular-nums">
                    +{formatInrFromPaise(dispatch.offeredFeePaise)} fee
                  </span>
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-white">{visit.listingTitle}</h3>
                  <p className="flex items-center gap-1 text-xs text-slate-400">
                    <MapPin className="h-3.5 w-3.5" />
                    {visit.propertyName} · {visit.locality}
                  </p>
                  <p className="mt-1 text-[11px] text-emerald-400">
                    Closing Bonus if Seeker books: +{formatInrFromPaise(dispatch.closeBonusPaise)}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="secondary" disabled={busy} onClick={() => void respond(dispatch.id, false)}>
                    Skip
                  </Button>
                  <Button variant="accent" disabled={busy} onClick={() => void respond(dispatch.id, true)}>
                    Accept Job
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Active Jobs */}
        <div className="space-y-3">
          <h2 className="font-display text-base font-bold text-white">
            Active Jobs ({dash.activeJobs.length})
          </h2>
          {dash.activeJobs.map((job) => (
            <Card key={job.id} className="space-y-3 border-slate-800 bg-slate-900 p-5 text-slate-100">
              <div className="flex items-center justify-between">
                <Badge tone="verified">{job.status.replace('_', ' ')}</Badge>
                <Link href={`/visits/${job.id}`} className="text-xs font-semibold text-indigo-400 hover:underline">
                  Live Tracker →
                </Link>
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-white">{job.listingTitle}</h3>
                <p className="text-xs text-slate-400">
                  {job.propertyName}, {job.locality} · Seeker: {job.seekerName}
                </p>
              </div>

              {job.status === 'captain_dispatched' && (
                <Button
                  variant="accent"
                  className="w-full"
                  disabled={busy}
                  onClick={() => void postAction(`/api/v1/visits/${job.id}/start-route`, undefined, 'Trip started — Seeker sees you En Route!')}
                >
                  <Navigation className="h-4 w-4" />
                  Start Navigation
                </Button>
              )}

              {(job.status === 'captain_dispatched' || job.status === 'en_route') && (
                <div className="space-y-2 border-t border-slate-800 pt-3">
                  {devHelpersEnabled && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        void postAction(
                          `/api/v1/visits/${job.id}/simulate-step?arrive=true`,
                          undefined,
                          'Arrived inside 100m geofence! Enter Seeker OTP to check in.',
                        )
                      }
                    >
                      Simulate Arrival at Door (&lt;100m)
                    </Button>
                  )}
                  <div className="flex gap-2">
                    <input
                      aria-label="4-digit visit entry OTP"
                      value={otpByVisit[job.id] ?? ''}
                      onChange={(e) =>
                        setOtpByVisit((prev) => ({
                          ...prev,
                          [job.id]: e.target.value.replace(/\D/g, '').slice(0, 4),
                        }))
                      }
                      placeholder="4-digit OTP"
                      className="w-36 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-center font-mono text-sm font-bold text-white focus:border-amber-400"
                    />
                    <Button
                      variant="primary"
                      className="flex-1"
                      disabled={busy}
                      onClick={() => {
                        const otp = (otpByVisit[job.id] ?? '').trim();
                        if (!/^\d{4}$/.test(otp)) {
                          setToast('Enter the 4-digit Seeker entry OTP.');
                          return;
                        }
                        const submit = (lat: number, lng: number) =>
                          void postAction(
                            `/api/v1/visits/${job.id}/checkin`,
                            { otp, lat, lng },
                            'Checked in! OTP & 100m geofence passed.',
                          );
                        if (!devHelpersEnabled && typeof navigator !== 'undefined' && navigator.geolocation) {
                          navigator.geolocation.getCurrentPosition(
                            (pos) => submit(pos.coords.latitude, pos.coords.longitude),
                            () => setToast('Location permission is required to verify the 100m property geofence.'),
                            { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 },
                          );
                          return;
                        }
                        submit(job.assignedCaptain?.lat ?? p.lat, job.assignedCaptain?.lng ?? p.lng);
                      }}
                    >
                      Verify OTP &amp; Check In
                    </Button>
                  </div>
                </div>
              )}

              {job.status === 'checked_in' && (
                <div className="space-y-2 border-t border-slate-800 pt-3">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>Listing Photo Accuracy:</span>
                    <select
                      aria-label="Listing photo accuracy rating"
                      value={ratingByVisit[job.id] ?? 5}
                      onChange={(e) =>
                        setRatingByVisit((prev) => ({
                          ...prev,
                          [job.id]: Number(e.target.value),
                        }))
                      }
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-semibold text-white"
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>
                          {n} ★
                        </option>
                      ))}
                    </select>
                  </div>
                  <Button
                    variant="primary"
                    className="w-full"
                    disabled={busy}
                    onClick={() =>
                      void postAction(
                        `/api/v1/visits/${job.id}/complete`,
                        { accuracyRating: ratingByVisit[job.id] ?? 5 },
                        `Job complete! ₹${job.mode === 'instant_captain' ? 150 : 120} credited to your wallet.`,
                      )
                    }
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Complete Visit &amp; Collect Fee
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      </main>
    </div>
  );
}
