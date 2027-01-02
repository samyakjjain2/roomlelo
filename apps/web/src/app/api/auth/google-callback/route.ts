import { timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';

const JWT_SHAPE_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Receives Google Identity Services `ux_mode: 'redirect'` POST callbacks.
 * Avoids the mobile Chrome / Brave `/gsi/transform` popup hang completely.
 * Passes the verified ID token back to /login via URL fragment (`#`) so the token
 * is never sent in server logs or query strings, and /login clears it immediately.
 */
export async function GET(req: NextRequest) {
  return NextResponse.redirect(`${req.nextUrl.origin}/login`, 303);
}

export async function POST(req: NextRequest) {
  const origin = req.nextUrl.origin;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.redirect(`${origin}/login?google_error=invalid_response`, 303);
  }

  const csrfCookie = req.cookies.get('g_csrf_token')?.value ?? '';
  const csrfBody = String(form.get('g_csrf_token') ?? '');
  if (!csrfCookie || !csrfBody || !safeEqual(csrfCookie, csrfBody)) {
    return NextResponse.redirect(`${origin}/login?google_error=csrf_failed`, 303);
  }

  const credential = String(form.get('credential') ?? '').trim();
  if (!credential || credential.length > 8192 || !JWT_SHAPE_RE.test(credential)) {
    return NextResponse.redirect(`${origin}/login?google_error=missing_credential`, 303);
  }

  const target = `${origin}/login#google_credential=${encodeURIComponent(credential)}`;
  const res = NextResponse.redirect(target, 303);
  res.cookies.delete('g_csrf_token');
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('Referrer-Policy', 'no-referrer');
  return res;
}
