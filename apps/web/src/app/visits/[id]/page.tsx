'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Bike,
  CheckCircle2,
  Home,
  MapPin,
  ShieldCheck,
  Star,
  UserCheck,
  Zap,
} from 'lucide-react';
import type { VisitSummary } from '@roomrenter/contracts';
import { formatInrFromPaise } from '@roomrenter/geo-utils';
import { Badge, Button, Card } from '@roomrenter/ui';
import { useAuth } from '../../../lib/auth-context';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

const CAPTAIN_STEPS: Array<{ key: VisitSummary['status']; label: string }> = [
  { key: 'requested', label: 'Requested' },
  { key: 'owner_confirmed', label: 'Owner Confirmed' },
  { key: 'captain_dispatched', label: 'Captain Assigned' },
  { key: 'en_route', label: 'En Route' },
  { key: 'checked_in', label: 'Checked In' },
  { key: 'completed', label: 'Completed' },
];

const OWNER_STEPS: Array<{ key: VisitSummary['status']; label: string }> = [
  { key: 'requested', label: 'Requested' },
  { key: 'owner_confirmed', label: 'Owner Confirmed' },
  { key: 'checked_in', label: 'Checked In' },
  { key: 'completed', label: 'Completed' },
];

function stepIndex(status: VisitSummary['status'], isOwnerVisit: boolean): number {
  if (
    status === 'cancelled_seeker' ||
    status === 'cancelled_owner' ||
    status === 'timeout_unavailable'
  ) {
    return -1;
  }
  const steps = isOwnerVisit ? OWNER_STEPS : CAPTAIN_STEPS;
  const idx = steps.findIndex((s) => s.key === status);
  return idx >= 0 ? idx : 0;
}

export default function LiveVisitTrackerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { user, ready, apiFetch } = useAuth();

  const [visit, setVisit] = useState<VisitSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);
  const [devHelpersEnabled, setDevHelpersEnabled] = useState(false);
  const [rating, setRating] = useState(5);
  const [otpInput, setOtpInput] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchVisit = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/v1/visits/${id}`);
      if (res.ok) {
        setLoadError(null);
        setVisit((await res.json()) as VisitSummary);
      } else {
        setLoadError(res.status === 403 ? 'You do not have access to this visit.' : 'Visit not found.');
      }
    } catch {
      setLoadError('Network error loading live visit tracker.');
    }
  }, [apiFetch, id]);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    void fetchVisit();
    void fetch(`${API_BASE}/api/v1/health`)
      .then((r) => (r.ok ? r.json() : null))
      .then((h: { devHelpersEnabled?: boolean } | null) => {
        if (h?.devHelpersEnabled) setDevHelpersEnabled(true);
      })
      .catch(() => undefined);

    let closed = false;
    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let failures = 0;

    const connectSse = async () => {
      if (closed) return;
      try {
        const tRes = await apiFetch('/api/v1/auth/sse-ticket', { method: 'POST' });
        if (!tRes.ok || closed) return;
        const { ticket } = (await tRes.json()) as { ticket: string };
        if (closed || !ticket) return;
        // Authenticated real-time SSE live stream via 45s single-purpose ticket!
        es = new EventSource(
          `${API_BASE}/api/v1/visits/${id}/stream?token=${encodeURIComponent(ticket)}`,
        );
        es.onopen = () => {
          failures = 0;
          setLiveConnected(true);
        };
        es.onmessage = (ev) => {
          try {
            const next = JSON.parse(ev.data) as VisitSummary;
            setVisit((prev) => ({
              ...next,
              entryOtp: next.entryOtp ?? prev?.entryOtp ?? null,
            }));
          } catch {
            // ignore malformed ping
          }
        };
        es.onerror = () => {
          setLiveConnected(false);
          es?.close();
          es = null;
          failures += 1;
          if (!closed && failures <= 5) {
            reconnectTimer = setTimeout(() => {
              void connectSse();
            }, Math.min(15000, failures * 3000));
          }
        };
      } catch {
        setLiveConnected(false);
      }
    };

    void connectSse();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      es?.close();
    };
  }, [apiFetch, fetchVisit, id, ready, router, user?.id]);

  async function runAction(path: string, body?: object, note?: string) {
    setBusy(true);
    setToast(null);
    try {
      const res = await apiFetch(path, {
        method: 'POST',
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const json = (await res.json().catch(() => ({}))) as VisitSummary & { message?: string };
      if (!res.ok) throw new Error(json.message ?? 'Action failed');
      setVisit((prev) => ({ ...json, entryOtp: json.entryOtp ?? prev?.entryOtp ?? null }));
      if (note) setToast(note);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  if (loadError && !visit) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 px-6 text-center">
        <p className="text-sm font-semibold text-slate-900">{loadError}</p>
        <Link href="/visits" className="text-xs font-semibold text-[#1e1b4b] hover:underline">
          ← Back to My Visits
        </Link>
      </div>
    );
  }

  if (!ready || !visit) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading live visit tracker...
      </div>
    );
  }

  const isOwnerVisit = visit.mode === 'scheduled_owner';
  const isSeeker = user?.id === visit.seekerId;
  const isLandlord = user?.id === visit.landlordId;
  const timelineSteps = isOwnerVisit ? OWNER_STEPS : CAPTAIN_STEPS;
  const currentIdx = stepIndex(visit.status, isOwnerVisit);
  const cap = visit.assignedCaptain;

  // Map projection centered between property & captain for dramatic live scooter animation
  const distM = cap?.distanceMeters ?? 0;
  const maxTrackM = 2500;
  const progressRatio = cap
    ? Math.max(0.08, Math.min(0.96, 1 - distM / maxTrackM))
    : 0.08;

  return (
    <div className="min-h-screen bg-slate-50 pb-24 md:pb-12">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/visits" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
              <ArrowLeft className="h-4 w-4" />
              My Visits
            </Link>
            <span className="text-slate-300">|</span>
            <span className="font-display text-sm font-bold text-slate-900">Live Visit Tracker</span>
          </div>
          <div className="flex items-center gap-2">
            {(isSeeker || isLandlord) && (
              <Badge tone={isLandlord ? 'live' : 'verified'}>
                {isLandlord ? 'Landlord (Owner)' : 'Renter (Visitor)'}
              </Badge>
            )}
            <Badge tone={liveConnected ? 'verified' : 'neutral'}>
              <span className={`h-2 w-2 rounded-full ${liveConnected ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
              {liveConnected ? 'Live Updates' : 'Connecting'}
            </Badge>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
        {toast && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-medium text-indigo-950">
            {toast}
          </div>
        )}

        {/* Uber-Style Live Route Visual */}
        <Card className="overflow-hidden">
          <div className="relative flex h-56 flex-col justify-between bg-[#e8ebf7] p-5 sm:h-64">
            <svg className="pointer-events-none absolute inset-0 h-full w-full">
              <defs>
                <pattern id="track-grid" width="36" height="36" patternUnits="userSpaceOnUse">
                  <path d="M 36 0 L 0 0 0 36" fill="none" stroke="#d5d9ec" strokeWidth="1" />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#track-grid)" />
              {/* Dashed route line */}
              <line
                x1="15%"
                y1="52%"
                x2="85%"
                y2="52%"
                stroke="#4338ca"
                strokeWidth="4"
                strokeDasharray="8 8"
                strokeLinecap="round"
              />
            </svg>

            {/* Top ETA Pill */}
            <div className="relative z-10 flex items-center justify-between">
              <Badge tone={visit.status === 'completed' ? 'verified' : 'live'}>
                <Zap className="h-3 w-3" />
                {visit.status.replace('_', ' ').toUpperCase()}
              </Badge>
              {cap && visit.status !== 'completed' && (
                <div className="rounded-full bg-slate-900 px-3.5 py-1 text-xs font-bold text-white shadow-md tabular-nums">
                  {cap.etaMinutes === 0 ? 'Arrived!' : `ETA ${cap.etaMinutes} min · ${cap.distanceMeters}m`}
                </div>
              )}
            </div>

            {/* Moving Captain / Owner Marker */}
            <div className="relative z-10 h-14 w-full">
              <div
                style={{ left: `${isOwnerVisit ? (currentIdx >= 1 ? 50 : 15) : (cap ? 15 + progressRatio * 70 : 15)}%` }}
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 transition-all duration-700 ease-out"
              >
                <div className="flex flex-col items-center">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-white bg-amber-400 text-slate-950 shadow-lg">
                    {isOwnerVisit ? <UserCheck className="h-5 w-5" /> : <Bike className="h-5 w-5" />}
                  </div>
                  <span className="mt-1 whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-800 shadow">
                    {isOwnerVisit
                      ? visit.status === 'requested'
                        ? 'Waiting for Owner'
                        : 'Direct Owner Visit'
                      : cap
                        ? cap.fullName.split(' ')[0]
                        : 'Finding Captain'}
                  </span>
                </div>
              </div>

              {/* Property Destination Pin */}
              <div style={{ left: '85%' }} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2">
                <div className="flex flex-col items-center">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-white bg-indigo-700 text-white shadow-lg">
                    <Home className="h-5 w-5" />
                  </div>
                  <span className="mt-1 whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-900 shadow">
                    {visit.propertyName}
                  </span>
                </div>
              </div>
            </div>

            <div className="relative z-10 flex items-center justify-between text-[11px] font-medium text-slate-600">
              <span className="flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-indigo-700" />
                {visit.locality}
              </span>
              <span className="tabular-nums">{formatInrFromPaise(visit.rentMonthlyPaise)}/mo</span>
            </div>
          </div>

          {/* Stepper */}
          <div className="border-t border-slate-200 bg-white px-5 py-4">
            <div className={`grid gap-2 ${isOwnerVisit ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3 sm:grid-cols-6'}`}>
              {timelineSteps.map((s, idx) => (
                <div key={s.key} className="text-center">
                  <div
                    className={`mx-auto mb-1 flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold ${idx <= currentIdx ? 'bg-indigo-700 text-white' : 'bg-slate-200 text-slate-500'
                      }`}
                  >
                    {idx < currentIdx ? '✓' : idx + 1}
                  </div>
                  <div className={`text-[10px] font-semibold ${idx <= currentIdx ? 'text-indigo-900' : 'text-slate-400'}`}>
                    {s.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Card>

        <div className="grid gap-5 md:grid-cols-2">
          {/* Left Card: Renter sees their Entry OTP; Landlord sees Visitor details */}
          {isSeeker ? (
            <Card className="space-y-3 p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                  <ShieldCheck className="h-4 w-4 text-indigo-700" />
                  Your 4-Digit Entry OTP
                </span>
                <Badge tone="verified">Renter (Visitor)</Badge>
              </div>
              <div className="rounded-2xl bg-slate-900 px-6 py-4 text-center">
                <div className="font-mono text-4xl font-extrabold tracking-[0.45em] text-amber-300 tabular-nums">
                  {visit.entryOtp ?? '••••'}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-300">
                  Share this OTP with {isOwnerVisit ? 'the Property Owner' : 'your Visit Captain'} ONLY when you meet at the property door.
                </p>
                {!visit.entryOtp &&
                  visit.status !== 'completed' &&
                  visit.status !== 'cancelled_seeker' &&
                  visit.status !== 'cancelled_owner' &&
                  visit.status !== 'timeout_unavailable' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          `/api/v1/visits/${visit.id}/regenerate-otp`,
                          undefined,
                          'Fresh 4-digit entry OTP generated.',
                        )
                      }
                      className="mt-3 rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-slate-900 hover:bg-amber-300 disabled:opacity-50"
                    >
                      Generate Fresh Entry OTP
                    </button>
                  )}
              </div>
              {visit.assignedCaptain && (
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                  <div>
                    <div className="font-bold text-slate-900">{visit.assignedCaptain.fullName}</div>
                    <div className="text-[11px] text-slate-500">Verified Visit Captain</div>
                  </div>
                  <Badge tone="live">
                    <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                    {visit.assignedCaptain.rating.toFixed(1)}
                  </Badge>
                </div>
              )}
            </Card>
          ) : (
            <Card className="space-y-3 p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                  <UserCheck className="h-4 w-4 text-indigo-700" />
                  Visit Parties
                </span>
                <Badge tone="live">
                  {isLandlord
                    ? 'Landlord (Owner)'
                    : user?.id === visit.assignedCaptain?.userId
                      ? 'Visit Captain'
                      : 'Admin'}
                </Badge>
              </div>
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Renter (Visitor)</span>
                  <span className="font-bold text-slate-900">{visit.seekerName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Property</span>
                  <span className="font-semibold text-slate-900">{visit.propertyName}</span>
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-600">
                {isLandlord
                  ? 'You are viewing this visit as the Property Owner (Landlord). The renter holds a private 4-digit Entry OTP on their phone—ask for it at the door and enter it on the right.'
                  : 'The renter holds a private 4-digit Entry OTP on their phone—verify it at the property door.'}
              </p>
            </Card>
          )}

          {/* Visit Action Controls (simulation shortcuts shown in dev/non-prod only) */}
          <Card className="space-y-3 p-5">
            <h2 className="font-display text-sm font-bold text-slate-900">
              {devHelpersEnabled
                ? 'Live Simulation Controls (Single-Tab Walkthrough)'
                : 'Visit Check-In & Actions'}
            </h2>
            {devHelpersEnabled && (
              <p className="text-[11px] text-slate-500">
                Walk through the entire Uber-style dispatch here — or open{' '}
                <Link href="/landlord" className="font-semibold text-indigo-800 underline">/landlord</Link> and{' '}
                <Link href="/captain" className="font-semibold text-indigo-800 underline">/captain</Link> in separate tabs!
              </p>
            )}

            {!devHelpersEnabled &&
              user?.id === visit.seekerId &&
              (visit.status === 'requested' || visit.status === 'owner_confirmed') && (
                <div className="space-y-3 text-xs text-slate-600">
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-indigo-950">
                    {visit.status === 'requested'
                      ? 'Waiting for the property owner to confirm your time slot. Once confirmed, meet at the property and share your 4-digit Entry OTP at the door.'
                      : 'Owner confirmed your visit! Meet at the property and share your 4-digit Entry OTP at the door to check in.'}
                  </div>
                  <Link
                    href="/inbox"
                    className="inline-flex items-center gap-1.5 font-semibold text-indigo-800 hover:underline"
                  >
                    Message safely in Inbox →
                  </Link>
                </div>
              )}

            {devHelpersEnabled && visit.status === 'requested' && (
              <Button
                className="w-full"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    `/api/v1/visits/${visit.id}/owner-confirm`,
                    { action: 'confirm' },
                    'Owner confirmed! H3 k-Ring engine dispatched nearest Captain.',
                  )
                }
              >
                1. Confirm as Landlord → Dispatch Captain
              </Button>
            )}

            {devHelpersEnabled && visit.status === 'owner_confirmed' && visit.activeDispatch && (
              <Button
                variant="accent"
                className="w-full"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    `/api/v1/dispatches/${visit.activeDispatch!.id}/respond`,
                    { accept: true },
                    'Captain accepted! Live tracking activated.',
                  )
                }
              >
                2. Accept Dispatch as {visit.activeDispatch.captainName}
              </Button>
            )}

            {(visit.status === 'captain_dispatched' ||
              visit.status === 'en_route' ||
              (visit.mode === 'scheduled_owner' && visit.status === 'owner_confirmed')) &&
              user?.id !== visit.seekerId && (
              <div className="space-y-2">
                {devHelpersEnabled && (user?.roles.includes('captain') || user?.roles.includes('admin')) ? (
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      className="flex-1"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          `/api/v1/visits/${visit.id}/simulate-step`,
                          undefined,
                          'Captain moved closer — ETA updated live!',
                        )
                      }
                    >
                      Move Closer
                    </Button>
                    <Button
                      variant="accent"
                      className="flex-1"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          `/api/v1/visits/${visit.id}/simulate-step?arrive=true`,
                          undefined,
                          'Captain arrived inside 100m geofence!',
                        )
                      }
                    >
                      Arrive at Door
                    </Button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-[11px] text-indigo-950">
                    {isOwnerVisit
                      ? 'Ask the visitor for their 4-digit Entry OTP when they arrive at the property door, then tap Verify OTP & Check In.'
                      : "Waiting for your assigned Visit Captain's live GPS updates. Check-in unlocks automatically within 100m."}
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <input
                    aria-label="4-digit visit entry OTP"
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder={visit.entryOtp ?? '4-digit OTP'}
                    className="w-32 rounded-xl border border-slate-300 px-3 py-2 text-center font-mono text-sm font-bold focus:border-[#312e81]"
                  />
                  <Button
                    variant="primary"
                    className="flex-1"
                    disabled={busy || (visit.mode !== 'scheduled_owner' && !cap)}
                    onClick={() => {
                      const otp = (otpInput || visit.entryOtp || '').trim();
                      if (!/^\d{4}$/.test(otp)) {
                        setToast('Enter the 4-digit Seeker entry OTP.');
                        return;
                      }
                      const submit = (lat: number, lng: number) =>
                        void runAction(
                          `/api/v1/visits/${visit.id}/checkin`,
                          { otp, lat, lng },
                          isOwnerVisit
                            ? 'Entry OTP verified! Checked in.'
                            : 'Geofence + OTP verified! Checked in.',
                        );
                      if (
                        !isOwnerVisit &&
                        !devHelpersEnabled &&
                        typeof navigator !== 'undefined' &&
                        navigator.geolocation
                      ) {
                        navigator.geolocation.getCurrentPosition(
                          (pos) => submit(pos.coords.latitude, pos.coords.longitude),
                          () => setToast('Location permission is required to verify the 100m property geofence.'),
                          { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 },
                        );
                        return;
                      }
                      submit(cap?.lat ?? visit.propertyLat, cap?.lng ?? visit.propertyLng);
                    }}
                  >
                    {isOwnerVisit ? 'Verify OTP & Check In' : 'Check In (100m + OTP)'}
                  </Button>
                </div>
              </div>
            )}

            {visit.status === 'checked_in' && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">
                  Rate property accuracy vs photos:
                </div>
                <div className="flex gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRating(n)}
                      className={`flex h-9 w-9 items-center justify-center rounded-lg border text-sm font-bold ${n <= rating
                        ? 'border-amber-400 bg-amber-100 text-amber-900'
                        : 'border-slate-200 bg-white text-slate-400'
                        }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <Button
                  className="w-full"
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      `/api/v1/visits/${visit.id}/complete`,
                      { accuracyRating: rating },
                      isOwnerVisit
                        ? 'Visit completed!'
                        : 'Visit completed! Captain fee credited.',
                    )
                  }
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {isOwnerVisit ? 'Complete Visit' : 'Complete Visit & Credit Captain'}
                </Button>
              </div>
            )}

            {visit.status === 'completed' && (
              <div className="space-y-3">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                  <strong>Visit Completed!</strong> Accuracy rated {visit.accuracyRating}/5.{' '}
                  {isOwnerVisit
                    ? 'Entry OTP verified with property owner.'
                    : `Check-in verified at ${visit.checkinDistanceMeters}m from property door.`}
                </div>
                <div className="flex flex-wrap gap-3 text-xs font-semibold">
                  <Link href="/inbox" className="text-indigo-800 hover:underline">
                    Message in Inbox →
                  </Link>
                  <Link
                    href={`/tools/rent-agreement?property=${encodeURIComponent(visit.propertyName)}&rent=${Math.round(visit.rentMonthlyPaise / 100)}`}
                    className="text-emerald-800 hover:underline"
                  >
                    Free 11-Month Rent Agreement →
                  </Link>
                  <Link href="/explore" className="text-slate-600 hover:text-slate-900 hover:underline">
                    Browse More Homes →
                  </Link>
                </div>
              </div>
            )}
          </Card>
        </div>
      </main>
    </div>
  );
}
