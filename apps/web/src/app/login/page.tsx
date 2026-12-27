'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Home } from 'lucide-react';
import { Card } from '@roomrenter/ui';
import { useAuth } from '../../lib/auth-context';

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? '';

interface GoogleIdentityApi {
  accounts?: {
    id?: {
      initialize: (config: {
        client_id: string;
        callback: (response: { credential?: string }) => void;
        auto_select?: boolean;
      }) => void;
      renderButton: (
        parent: HTMLElement,
        options: {
          theme?: 'outline' | 'filled_blue' | 'filled_black';
          size?: 'large' | 'medium' | 'small';
          type?: 'standard' | 'icon';
          shape?: 'rectangular' | 'pill' | 'circle' | 'square';
          text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
          width?: number;
          logo_alignment?: 'left' | 'center';
        },
      ) => void;
    };
  };
}

export default function LoginPage() {
  const router = useRouter();
  const { user, loginWithGoogle } = useAuth();

  const googleBtnRef = useRef<HTMLDivElement | null>(null);
  const consentsRef = useRef({ core: true, marketing: false });
  const [googleBusy, setGoogleBusy] = useState(false);
  const [coreConsent, setCoreConsent] = useState(true);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [safeNext, setSafeNext] = useState('/account');

  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get('next') ?? '';
    if (raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\')) {
      setSafeNext(raw);
    }
  }, []);

  useEffect(() => {
    if (user) router.replace(safeNext);
  }, [router, safeNext, user]);

  useEffect(() => {
    consentsRef.current = { core: coreConsent, marketing: marketingConsent };
  }, [coreConsent, marketingConsent]);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || user) return;
    let cancelled = false;

    const renderGoogleButton = () => {
      if (cancelled || !googleBtnRef.current) return;
      const gsi = (window as unknown as { google?: GoogleIdentityApi }).google;
      if (!gsi?.accounts?.id) return;

      gsi.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response) => {
          const credential = response?.credential;
          if (!credential) {
            setError('Google sign-in did not return a credential. Please try again.');
            return;
          }
          if (!consentsRef.current.core) {
            setError('Please accept the essential account & DPDP Policy box to continue.');
            return;
          }
          setError(null);
          setGoogleBusy(true);
          void loginWithGoogle(credential, [
            { purpose: 'core_service', policyVersion: 'v1.0', granted: consentsRef.current.core },
            {
              purpose: 'marketing_comms',
              policyVersion: 'v1.0',
              granted: consentsRef.current.marketing,
            },
          ])
            .catch((err) => {
              setError(err instanceof Error ? err.message : 'Google sign-in failed.');
            })
            .finally(() => {
              setGoogleBusy(false);
            });
        },
      });

      googleBtnRef.current.innerHTML = '';
      gsi.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        shape: 'pill',
        text: 'continue_with',
        width: Math.min(356, Math.max(260, googleBtnRef.current.clientWidth || 340)),
        logo_alignment: 'left',
      });
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    if ((window as unknown as { google?: GoogleIdentityApi }).google?.accounts?.id) {
      renderGoogleButton();
    } else if (existingScript) {
      existingScript.addEventListener('load', renderGoogleButton);
      return () => {
        cancelled = true;
        existingScript.removeEventListener('load', renderGoogleButton);
      };
    } else {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.addEventListener('load', renderGoogleButton);
      script.addEventListener('error', () => {
        if (!cancelled) {
          setError('Could not load Google Sign-In. Please disable ad blockers or check your connection.');
        }
      });
      document.head.appendChild(script);
      return () => {
        cancelled = true;
        script.removeEventListener('load', renderGoogleButton);
      };
    }

    return () => {
      cancelled = true;
    };
  }, [loginWithGoogle, user]);

  return (
    <div className="rl-hero-surface flex min-h-screen flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-[420px] space-y-5">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 transition hover:text-slate-950"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </Link>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#085f55] text-white shadow-sm">
              <Home className="h-4 w-4" />
            </div>
            <span className="font-display text-base font-extrabold tracking-[-0.025em] text-slate-950">
              RoomLelo
            </span>
          </div>
        </div>

        <Card className="rounded-[24px] p-7 shadow-[0_4px_12px_rgba(14,23,38,0.05),0_24px_54px_-22px_rgba(8,95,85,0.2)] sm:p-9">
          <div className="mb-7 text-center">
            <h1 className="font-display text-[26px] font-bold leading-tight tracking-tight text-slate-950">
              Sign in to RoomLelo
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Find rooms or list your property.
              <br />
              One free account for both.
            </p>
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900">
              {error}
            </div>
          )}

          {GOOGLE_CLIENT_ID ? (
            <div className="space-y-5">
              <div className="flex min-h-[44px] flex-col items-center justify-center">
                <div
                  ref={googleBtnRef}
                  className={`flex w-full justify-center ${googleBusy ? 'pointer-events-none opacity-60' : ''}`}
                />
                {googleBusy && (
                  <p className="mt-2.5 text-xs font-semibold text-[#064c44]">
                    Signing you in with Google...
                  </p>
                )}
              </div>

              <div className="space-y-2.5 border-t border-slate-100 pt-5 text-xs leading-snug text-slate-700">
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={coreConsent}
                    onChange={(e) => setCoreConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-[#085f55]"
                  />
                  <span>
                    I agree to essential account &amp; visit processing (
                    <Link href="/privacy" className="font-semibold text-[#064c44] hover:underline">
                      DPDP Policy
                    </Link>
                    ).
                  </span>
                </label>
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={marketingConsent}
                    onChange={(e) => setMarketingConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-[#085f55]"
                  />
                  <span>Send me new listing alerts &amp; price drops (optional).</span>
                </label>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-center text-xs font-medium text-amber-950">
              Google Sign-In is not configured on this environment yet.
            </div>
          )}

          <p className="mt-6 text-center text-[11px] text-slate-600">
            By continuing, you agree to our{' '}
            <Link href="/terms" className="font-semibold text-[#064c44] hover:underline">
              Terms
            </Link>{' '}
            &amp;{' '}
            <Link href="/privacy" className="font-semibold text-[#064c44] hover:underline">
              Privacy Policy
            </Link>
            .
          </p>
        </Card>
      </div>
    </div>
  );
}
