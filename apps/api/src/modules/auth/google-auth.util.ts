export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  fullName: string;
  picture: string | null;
}

export function isGoogleAuthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim());
}

/**
 * Verifies a Google Identity Services ID token with Google's official tokeninfo endpoint
 * (zero external npm dependencies). Strictly enforces audience, issuer, expiry, and
 * email_verified so forged or cross-app tokens can never sign in.
 */
export async function verifyGoogleIdToken(
  idToken: string,
  expectedClientId: string,
): Promise<VerifiedGoogleIdentity> {
  const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
  const res = await fetch(url, {
    method: 'GET',
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    throw new Error('Google rejected this credential token.');
  }

  const data = (await res.json()) as {
    sub?: string;
    aud?: string;
    iss?: string;
    exp?: string;
    email?: string;
    email_verified?: string | boolean;
    name?: string;
    picture?: string;
  };

  if (data.aud !== expectedClientId) {
    throw new Error('Google token audience mismatch.');
  }
  if (data.iss !== 'https://accounts.google.com' && data.iss !== 'accounts.google.com') {
    throw new Error('Invalid Google token issuer.');
  }
  const expSec = Number(data.exp ?? '0');
  if (!Number.isFinite(expSec) || expSec <= Math.floor(Date.now() / 1000)) {
    throw new Error('Google token has expired.');
  }
  const isVerified = data.email_verified === true || data.email_verified === 'true';
  if (!isVerified || !data.email || !data.sub) {
    throw new Error('Google account email is not verified.');
  }

  const email = data.email.trim().toLowerCase();
  const fullName = (data.name?.trim() || email.split('@')[0] || 'KamraLelo User').slice(0, 120);

  return {
    sub: data.sub,
    email,
    fullName: fullName.length >= 2 ? fullName : 'KamraLelo User',
    picture: data.picture ?? null,
  };
}
