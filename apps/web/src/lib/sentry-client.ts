'use client';

const PUBLIC_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim() ?? '';

function parseClientDsn(raw: string): { envelopeUrl: string; publicKey: string } | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const publicKey = url.username?.trim();
    const parts = url.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
    const projectId = parts.pop();
    if (!publicKey || !projectId || !/^\d+$/.test(projectId)) return null;
    const prefix = parts.length > 0 ? `/${parts.join('/')}` : '';
    return {
      envelopeUrl: `${url.protocol}//${url.host}${prefix}/api/${projectId}/envelope/`,
      publicKey,
    };
  } catch {
    return null;
  }
}

function makeEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replaceAll('-', '');
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 18)}`.padEnd(32, '0').slice(0, 32);
}

/**
 * Lightweight zero-dependency browser Sentry reporter for React error boundaries.
 * Silent no-op when NEXT_PUBLIC_SENTRY_DSN is not configured.
 */
export function reportClientError(
  error: Error & { digest?: string },
  context: { boundary?: string } = {},
): void {
  if (typeof window === 'undefined') return;
  const parsed = parseClientDsn(PUBLIC_DSN);
  if (!parsed) return;

  const safeUrl = (() => {
    try {
      const u = new URL(window.location.href);
      // Never transmit OAuth/ID token fragments (e.g. #google_credential=...) or query tokens to Sentry
      u.hash = '';
      for (const key of ['token', 'credential', 'code', 'state']) {
        if (u.searchParams.has(key)) u.searchParams.set(key, '[REDACTED]');
      }
      return u.toString();
    } catch {
      return window.location.pathname || '/';
    }
  })();

  const errObj = error as unknown as { name?: unknown; message?: unknown; stack?: unknown; digest?: unknown };
  const errName = typeof errObj?.name === 'string' && errObj.name ? errObj.name : 'Error';
  const errMessage =
    typeof errObj?.message === 'string' && errObj.message
      ? errObj.message
      : typeof error === 'string' && error
        ? error
        : 'Unhandled client error';
  const errStack = typeof errObj?.stack === 'string' ? errObj.stack : '';
  const errDigest = typeof errObj?.digest === 'string' ? errObj.digest : undefined;

  const eventId = makeEventId();
  const event = {
    event_id: eventId,
    timestamp: new Date().toISOString(),
    platform: 'javascript',
    level: 'error',
    environment: process.env.NODE_ENV ?? 'production',
    tags: {
      service: 'roomlelo-web',
      ...(context.boundary ? { boundary: context.boundary } : {}),
      ...(errDigest ? { digest: errDigest } : {}),
    },
    request: {
      url: safeUrl,
    },
    exception: {
      values: [
        {
          type: errName,
          value: errMessage.slice(0, 1000),
          stacktrace: errStack
            ? {
                frames: errStack
                  .split('\n')
                  .slice(1, 15)
                  .reverse()
                  .map((line) => ({ filename: line.trim().slice(0, 300) })),
              }
            : undefined,
        },
      ],
    },
  };

  const envelope = [
    JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString() }),
    JSON.stringify({ type: 'event' }),
    JSON.stringify(event),
  ].join('\n');

  void fetch(`${parsed.envelopeUrl}?sentry_key=${encodeURIComponent(parsed.publicKey)}&sentry_version=7`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-sentry-envelope' },
    body: envelope,
    keepalive: true,
  }).catch(() => undefined);
}
