'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell, Calendar, Check, Flag, Heart, Lock, MessageSquare, Share2, UserCheck, X, Zap } from 'lucide-react';
import type { ChatThreadSummary, OfferSummary, VisitMode, VisitSummary } from '@roomrenter/contracts';
import { Button, Card } from '@roomrenter/ui';
import { useAuth } from '../lib/auth-context';
import { trackEvent } from '../lib/analytics';

const ESCROW_LIVE = process.env.NEXT_PUBLIC_ESCROW_ENABLED === 'true';

export function ListingActions({
  listingId,
  instantVisitReady,
  locality,
  title,
}: {
  listingId: string;
  instantVisitReady: boolean;
  locality: string;
  title: string;
}) {
  const router = useRouter();
  const { user, apiFetch } = useAuth();
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [modalMsg, setModalMsg] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [mode, setMode] = useState<VisitMode>(instantVisitReady ? 'instant_captain' : 'scheduled_owner');
  const [scheduledSlot, setScheduledSlot] = useState('');
  const [saving, setSaving] = useState(false);
  const [startingChat, setStartingChat] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const trackedViewRef = useRef<string | null>(null);

  useEffect(() => {
    if (trackedViewRef.current === listingId) return;
    trackedViewRef.current = listingId;
    trackEvent('listing_view', { userId: user?.id, listingId, locality });
  }, [listingId, locality, user?.id]);

  useEffect(() => {
    if (!user) {
      setSaved(false);
      return;
    }
    let active = true;
    void (async () => {
      try {
        const res = await apiFetch('/api/v1/saved/ids');
        if (res.ok && active) {
          const body = (await res.json()) as { ids: string[] };
          if (active) setSaved(body.ids.includes(listingId));
        }
      } catch {
        // ignore transient shortlist hydration error
      }
    })();
    return () => {
      active = false;
    };
  }, [apiFetch, listingId, user]);

  const loginWithNext = () => {
    const next = typeof window !== 'undefined' ? window.location.pathname : '/';
    router.push(`/login?next=${encodeURIComponent(next)}`);
  };

  useEffect(() => {
    const onOpenModal = () => {
      if (!user) {
        loginWithNext();
        return;
      }
      setModalMsg(null);
      setModalOpen(true);
    };
    window.addEventListener('roomlelo:open-visit-modal', onOpenModal);
    return () => window.removeEventListener('roomlelo:open-visit-modal', onOpenModal);
  }, [router, user]);

  useEffect(() => {
    if (!modalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [modalOpen]);

  async function handleSave() {
    if (!user) {
      setMsg('Sign in to save homes to your shortlist.');
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      const res = await apiFetch(`/api/v1/saved/${listingId}/toggle`, { method: 'POST' });
      if (res.ok) {
        const body = (await res.json()) as { saved: boolean };
        setSaved(body.saved);
        setMsg(body.saved ? 'Saved to your shortlist!' : 'Removed from shortlist.');
        if (body.saved) trackEvent('shortlist_toggle', { userId: user.id, listingId, locality });
      } else {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        setMsg(b.message ?? 'Could not update shortlist.');
      }
    } catch {
      setMsg('Network error updating shortlist.');
    } finally {
      setSaving(false);
    }
  }

  async function handleShare() {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      trackEvent('whatsapp_share', { userId: user?.id, listingId, locality, properties: { channel: 'copy' } });
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setMsg(url);
    }
  }

  function handleWhatsAppShare() {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const text = `Check this verified home on KamraLelo (${locality}): ${title} — ${url}`;
    trackEvent('whatsapp_share', { userId: user?.id, listingId, locality, properties: { channel: 'whatsapp' } });
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  }

  async function handleBookVisit() {
    if (!user) {
      loginWithNext();
      return;
    }
    setSubmitting(true);
    setMsg(null);
    setModalMsg(null);
    try {
      const res = await apiFetch('/api/v1/visits', {
        method: 'POST',
        body: JSON.stringify({
          listingId,
          mode,
          ...(scheduledSlot ? { scheduledStart: new Date(scheduledSlot).toISOString() } : {}),
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(err.message ?? 'Could not request visit');
      }
      const visit = (await res.json()) as VisitSummary;
      trackEvent('visit_requested', { userId: user.id, listingId, locality, properties: { mode } });
      setModalOpen(false);
      router.push(`/visits/${visit.id}`);
    } catch (err) {
      const text = err instanceof Error ? err.message : 'Failed to request visit';
      setModalMsg(text);
      setMsg(text);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStartChat() {
    if (!user) {
      router.push('/login');
      return;
    }
    if (startingChat) return;
    setStartingChat(true);
    try {
      const res = await apiFetch('/api/v1/chats', {
        method: 'POST',
        body: JSON.stringify({ listingId }),
      });
      if (res.ok) {
        const thread = (await res.json()) as ChatThreadSummary;
        router.push(`/inbox?thread=${thread.id}`);
      } else {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        setMsg(b.message ?? 'Could not start chat.');
      }
    } catch {
      setMsg('Network error starting chat.');
    } finally {
      setStartingChat(false);
    }
  }

  async function handleReserveEscrow() {
    if (!user) {
      router.push('/login');
      return;
    }
    setSubmitting(true);
    setMsg(null);
    try {
      const res = await apiFetch('/api/v1/offers', {
        method: 'POST',
        body: JSON.stringify({ listingId, tokenPaise: 500000 }),
      });
      const json = (await res.json()) as OfferSummary & { message?: string };
      if (!res.ok) throw new Error(json.message ?? 'Could not reserve listing');
      router.push(`/vault/${json.id}`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Reservation failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickReport() {
    if (!user) {
      router.push('/login');
      return;
    }
    if (
      typeof window !== 'undefined' &&
      !window.confirm('Report this listing as already rented / stale for Trust & Safety review?')
    ) {
      return;
    }
    try {
      const res = await apiFetch('/api/v1/reports', {
        method: 'POST',
        body: JSON.stringify({
          listingId,
          reason: 'already_rented',
          details: 'Flagged by seeker from listing page.',
        }),
      });
      if (res.ok) {
        setMsg('Reported to Trust & Safety team for review.');
      } else {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        setMsg(b.message ?? 'Could not submit report.');
      }
    } catch {
      setMsg('Network error submitting report.');
    }
  }

  return (
    <div className="space-y-2.5">
      <Button
        size="lg"
        variant={instantVisitReady ? 'primary' : 'secondary'}
        className="w-full"
        onClick={() => {
          if (!user) {
            loginWithNext();
            return;
          }
          setModalMsg(null);
          setModalOpen(true);
        }}
      >
        {instantVisitReady ? <Zap className="h-4 w-4 text-amber-300" /> : <Calendar className="h-4 w-4" />}
        {instantVisitReady ? 'Visit Now (Instant)' : 'Schedule Visit'}
      </Button>

      <div className="grid grid-cols-3 gap-2">
        <Button size="md" variant="secondary" disabled={saving} onClick={() => void handleSave()}>
          <Heart className={`h-4 w-4 ${saved ? 'fill-red-500 text-red-500' : 'text-slate-600'}`} />
          {saved ? 'Saved' : 'Save'}
        </Button>
        <Button size="md" variant="secondary" onClick={() => void handleShare()}>
          {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Share2 className="h-4 w-4 text-slate-600" />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
        <Button size="md" variant="secondary" onClick={handleWhatsAppShare}>
          <MessageSquare className="h-4 w-4 text-emerald-600" />
          WA
        </Button>
      </div>

      {ESCROW_LIVE ? (
        <Button size="md" variant="accent" className="w-full" disabled={submitting} onClick={() => void handleReserveEscrow()}>
          <Lock className="h-4 w-4" />
          Reserve with ₹5,000 Escrow Token
        </Button>
      ) : (
        <div className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-700">
          <Lock className="h-3.5 w-3.5 text-slate-600" />
          Online Escrow Booking — Coming Soon
        </div>
      )}

      <Button size="md" variant="secondary" className="w-full" disabled={startingChat} onClick={() => void handleStartChat()}>
        <MessageSquare className="h-4 w-4 text-indigo-700" />
        {startingChat ? 'Opening Chat...' : 'Chat & Safe Call (Masked)'}
      </Button>

      {msg && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-[11px] font-medium text-indigo-950">
          {msg}{' '}
          {!user && (
            <Link href="/login" className="underline">
              Sign in →
            </Link>
          )}
        </div>
      )}

      <Link
        href={`/saved?alertLocality=${encodeURIComponent(locality)}&label=${encodeURIComponent(`Similar to ${title.slice(0, 28)}`)}`}
        className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-[11px] font-medium text-slate-600 hover:border-indigo-400 hover:text-indigo-800"
      >
        <Bell className="h-3.5 w-3.5" />
        Alert me for similar homes in {locality}
      </Link>

      <button
        type="button"
        onClick={() => void handleQuickReport()}
        className="flex w-full items-center justify-center gap-1 text-[11px] font-medium text-slate-600 hover:text-red-700"
      >
        <Flag className="h-3 w-3" />
        Report stale or fake listing
      </button>

      {/* Visit Booking Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Book Property Visit"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[1px]"
          onClick={() => setModalOpen(false)}
        >
          <Card className="w-full max-w-md space-y-4 p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">Book Property Visit</h3>
                <p className="text-xs text-slate-500">Pick how you want to tour {title}</p>
              </div>
              <button type="button" aria-label="Close modal" onClick={() => setModalOpen(false)} className="rounded-lg p-1 text-slate-600 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              {[
                {
                  key: 'instant_captain' as VisitMode,
                  title: 'Instant Visit Captain (Uber-style)',
                  desc: 'Nearest verified Captain dispatched live after owner confirms (~10-20m ETA)',
                  icon: Zap,
                },
                {
                  key: 'scheduled_captain' as VisitMode,
                  title: 'Scheduled Guided Visit',
                  desc: 'Pick a time slot with a verified KamraLelo Captain escort',
                  icon: Calendar,
                },
                {
                  key: 'scheduled_owner' as VisitMode,
                  title: 'Direct Owner Visit',
                  desc: 'Meet the landlord directly at the scheduled slot',
                  icon: UserCheck,
                },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = mode === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setMode(opt.key)}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                      active
                        ? 'border-indigo-700 bg-indigo-50/70 ring-2 ring-indigo-600/20'
                        : 'border-slate-200 bg-white hover:border-indigo-300'
                    }`}
                  >
                    <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-indigo-800' : 'text-slate-400'}`} />
                    <div>
                      <div className="font-semibold text-slate-900">{opt.title}</div>
                      <div className="text-[11px] text-slate-500">{opt.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {mode !== 'instant_captain' && (
              <div>
                <label htmlFor="visit-preferred-slot" className="mb-1 block text-xs font-semibold text-slate-700">Preferred Slot</label>
                <input
                  id="visit-preferred-slot"
                  type="datetime-local"
                  min={(() => {
                    const now = new Date();
                    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
                    return local.toISOString().slice(0, 16);
                  })()}
                  value={scheduledSlot}
                  onChange={(e) => setScheduledSlot(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#312e81]"
                />
              </div>
            )}

            {modalMsg && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-900">
                {modalMsg}
              </div>
            )}

            <Button size="lg" variant="primary" className="w-full" disabled={submitting} onClick={() => void handleBookVisit()}>
              {submitting ? 'Requesting Visit...' : 'Confirm & Track Live'}
            </Button>
          </Card>
        </div>
      )}
    </div>
  );
}
