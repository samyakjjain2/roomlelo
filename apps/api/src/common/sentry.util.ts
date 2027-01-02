import { randomUUID } from 'node:crypto';

export interface ParsedSentryDsn {
  envelopeUrl: string;
  publicKey: string;
}

export function parseSentryDsn(raw?: string | null): ParsedSentryDsn | null {
  const value = raw?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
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

export function buildSentryEventPayload(
  error: unknown,
  context: {
    requestId?: string;
    method?: string;
    url?: string;
    service?: string;
    environment?: string;
    digest?: string;
  } = {},
): Record<string, unknown> {
  const eventId = randomUUID().replaceAll('-', '');
  const errObj = error instanceof Error ? error : new Error(String(error));
  const message = errObj.message || 'Unhandled error';

  const safeUrl = context.url ? context.url.split('?')[0] : undefined;
  return {
    event_id: eventId,
    timestamp: new Date().toISOString(),
    platform: 'node',
    level: 'error',
    environment: context.environment ?? process.env.NODE_ENV ?? 'development',
    tags: {
      service: context.service ?? 'roomlelo-api',
      ...(context.requestId ? { requestId: context.requestId } : {}),
      ...(context.digest ? { digest: context.digest } : {}),
    },
    ...(context.method || safeUrl
      ? {
          request: {
            ...(context.method ? { method: context.method } : {}),
            ...(safeUrl ? { url: safeUrl } : {}),
          },
        }
      : {}),
    exception: {
      values: [
        {
          type: errObj.name || 'Error',
          value: message.slice(0, 1000),
          stacktrace: errObj.stack
            ? {
                frames: errObj.stack
                  .split('\n')
                  .slice(1, 20)
                  .reverse()
                  .map((line) => ({ filename: line.trim().slice(0, 300) })),
              }
            : undefined,
        },
      ],
    },
  };
}

/**
 * Zero-dependency Sentry Envelope API v7 reporter.
 * Safe no-op whenever SENTRY_DSN is unset or invalid; never throws or blocks API responses.
 */
export async function reportApiError(
  error: unknown,
  context: {
    requestId?: string;
    method?: string;
    url?: string;
    tags?: Record<string, string>;
  } = {},
): Promise<boolean> {
  const parsed = parseSentryDsn(process.env.SENTRY_DSN);
  if (!parsed) return false;

  const event = buildSentryEventPayload(error, {
    requestId: context.requestId,
    method: context.method,
    url: context.url,
    service: 'roomlelo-api',
  });
  if (context.tags) {
    event.tags = { ...(event.tags as Record<string, string>), ...context.tags };
  }

  const envelope = [
    JSON.stringify({ event_id: event.event_id, sent_at: new Date().toISOString() }),
    JSON.stringify({ type: 'event' }),
    JSON.stringify(event),
  ].join('\n');

  try {
    const res = await fetch(parsed.envelopeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${parsed.publicKey}, sentry_client=roomlelo-api/0.1`,
      },
      body: envelope,
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
