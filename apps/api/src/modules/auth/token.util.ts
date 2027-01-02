import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { UserRole } from '@roomrenter/contracts';

export interface AccessTokenPayload {
  sub: string;
  phone: string | null;
  email?: string | null;
  roles: UserRole[];
  activeRole: UserRole;
  iat: number;
  exp: number;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replaceAll('-', '+').replaceAll('_', '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + padding, 'base64');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function resolveOtpHmacSecret(configured?: string | null): string {
  const dedicated = (configured ?? process.env.OTP_HMAC_SECRET ?? '').trim();
  if (dedicated) return dedicated;
  return resolveJwtAccessSecret(process.env.JWT_ACCESS_SECRET);
}

/**
 * Computes a domain-separated HMAC-SHA256 digest for short OTP codes so database
 * leaks cannot be brute-forced offline without the server-side secret.
 */
export function hmacOtpHex(otp: string, context: string, secret?: string | null): string {
  const key = resolveOtpHmacSecret(secret);
  return createHmac('sha256', key).update(`otp:v1:${context}:${otp}`).digest('hex');
}

export function safeCompareHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a.toLowerCase(), 'utf8');
  const bufB = Buffer.from(b.toLowerCase(), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function safeCompareExact(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function generateOpaqueToken(bytes = 40): string {
  return base64UrlEncode(randomBytes(bytes));
}

const DEV_JWT_FALLBACK = 'dev_access_secret_replace_with_32_plus_chars';

export function resolveJwtAccessSecret(configured?: string | null): string {
  const value = (configured ?? process.env.JWT_ACCESS_SECRET ?? '').trim();
  if (value) return value;
  const env = (process.env.NODE_ENV ?? '').trim();
  if (env !== 'development' && env !== 'test' && env !== '') {
    throw new Error(
      'JWT_ACCESS_SECRET must be configured in production/staging (minimum 32 random characters).',
    );
  }
  return DEV_JWT_FALLBACK;
}

export function signAccessJwt(
  payload: Omit<AccessTokenPayload, 'iat' | 'exp'>,
  secret: string,
  expiresInSec = 900,
): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: AccessTokenPayload = {
    ...payload,
    iat: now,
    exp: now + expiresInSec,
  };
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadB64 = base64UrlEncode(JSON.stringify(fullPayload));
  const data = `${headerB64}.${payloadB64}`;
  const sig = createHmac('sha256', secret).update(data).digest();
  return `${data}.${base64UrlEncode(sig)}`;
}

export function verifyAccessJwt(token: string, secret: string): AccessTokenPayload | null {
  return verifySignedJwt(token, secret, ['JWT']);
}

/**
 * Issue a short-lived (45s) single-purpose SSE ticket so EventSource URLs
 * never leak full 15-minute REST bearer JWTs in browser history or proxy logs.
 */
export function signSseTicket(
  payload: Omit<AccessTokenPayload, 'iat' | 'exp'>,
  secret: string,
  expiresInSec = 45,
): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: AccessTokenPayload = {
    ...payload,
    iat: now,
    exp: now + expiresInSec,
  };
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'SSE' }));
  const payloadB64 = base64UrlEncode(JSON.stringify(fullPayload));
  const data = `${headerB64}.${payloadB64}`;
  const sig = createHmac('sha256', secret).update(data).digest();
  return `${data}.${base64UrlEncode(sig)}`;
}

export function verifySseToken(token: string, secret: string): AccessTokenPayload | null {
  return verifySignedJwt(token, secret, ['SSE']);
}

function verifySignedJwt(
  token: string,
  secret: string,
  allowedTypes: string[],
): AccessTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  const expectedSig = base64UrlEncode(
    createHmac('sha256', secret).update(`${headerB64}.${payloadB64}`).digest(),
  );
  if (!safeCompareExact(sigB64, expectedSig)) return null;

  try {
    const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
      alg?: unknown;
      typ?: unknown;
    };
    if (
      header.alg !== 'HS256' ||
      (header.typ !== undefined && (typeof header.typ !== 'string' || !allowedTypes.includes(header.typ)))
    ) {
      return null;
    }
    const parsed = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as Partial<AccessTokenPayload>;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      typeof parsed.sub !== 'string' ||
      !parsed.sub ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= nowSec ||
      (parsed.iat !== undefined &&
        (typeof parsed.iat !== 'number' || !Number.isFinite(parsed.iat) || parsed.iat > nowSec + 60)) ||
      !Array.isArray(parsed.roles) ||
      typeof parsed.activeRole !== 'string'
    ) {
      return null;
    }
    return parsed as AccessTokenPayload;
  } catch {
    return null;
  }
}
