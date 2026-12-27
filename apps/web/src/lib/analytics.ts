'use client';

export type FunnelEventName =
  | 'map_view'
  | 'listing_view'
  | 'shortlist_toggle'
  | 'visit_requested'
  | 'visit_completed'
  | 'offer_created'
  | 'deal_closed'
  | 'whatsapp_share';

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY ?? '';
const POSTHOG_HOST = (
  process.env.NEXT_PUBLIC_POSTHOG_HOST ?? 'https://us.i.posthog.com'
).replace(/\/+$/, '');

const SESSION_KEY = 'rl_anon_session_v1';

function getSessionId(): string {
  if (typeof window === 'undefined') return 'ssr';
  try {
    let existing = window.sessionStorage.getItem(SESSION_KEY);
    if (!existing) {
      const rand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().slice(0, 12)
          : Math.random().toString(36).slice(2, 10);
      existing = `s_${rand}_${Date.now().toString(36)}`;
      window.sessionStorage.setItem(SESSION_KEY, existing);
    }
    return existing;
  } catch {
    return 'anon';
  }
}

export function trackEvent(
  eventName: FunnelEventName,
  meta?: {
    userId?: string | null;
    listingId?: string | null;
    locality?: string | null;
    properties?: Record<string, unknown>;
  },
): void {
  if (typeof window === 'undefined') return;
  try {
    if (window.localStorage.getItem('rl_analytics_opt_out') === '1') return;
  } catch {
    // ignore storage errors
  }
  const sessionId = getSessionId();

  // 1. Always persist to RoomLelo Neon PostgreSQL analytics_events
  void fetch(`${API_BASE}/api/v1/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    keepalive: true,
    body: JSON.stringify({
      eventName,
      sessionId,
      listingId: meta?.listingId ?? undefined,
      locality: meta?.locality ?? undefined,
      properties: meta?.properties ?? {},
    }),
  }).catch(() => undefined);

  // 2. Also forward to PostHog when NEXT_PUBLIC_POSTHOG_KEY is configured
  if (POSTHOG_KEY) {
    void fetch(`${POSTHOG_HOST}/capture/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        api_key: POSTHOG_KEY,
        event: eventName,
        distinct_id: meta?.userId || sessionId,
        properties: {
          listing_id: meta?.listingId ?? null,
          locality: meta?.locality ?? null,
          city: 'Indore',
          ...(meta?.properties ?? {}),
        },
      }),
    }).catch(() => undefined);
  }
}
