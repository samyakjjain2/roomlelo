'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ExternalLink, RefreshCw } from 'lucide-react';
import { Card } from '@roomrenter/ui';
import { BrandMark } from '../../components/brand-logo';
import { useAuth } from '../../lib/auth-context';

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? '';
const GOOGLE_REDIRECT_MODE = process.env.NEXT_PUBLIC_GOOGLE_REDIRECT_MODE === 'true';

interface GoogleIdentityApi {
  accounts?: {
    id?: {
      initialize: (config: {
        client_id: string;
        callback: (response: { credential?: string }) => void;
        auto_select?: boolean;
        ux_mode?: 'popup' | 'redirect';
        login_uri?: string;
        context?: 'signin' | 'signup' | 'use';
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

function detectInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /\b(Instagram|FBAN|FBAV|FB_IAB|Line|Twitter|Snapchat|MicroMessenger|WebView)\b|;\s*wv\)/i.test(
    ua,
  );
}

export default function LoginPage() {
  const router = useRouter();
  const { user, loginWithGoogle } = useAuth();

  const googleBtnRef = useRef<HTMLDivElement | null>(null);
  const consentsRef = useRef({ core: true, marketing: false });
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleLoaded, setGoogleLoaded] = useState(false);
  const [googleStalled, setGoogleStalled] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [coreConsent, setCoreConsent] = useState(true);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [safeNext, setSafeNext] = useState('/account');

  useEffect(() => {
    setIsInAppBrowser(detectInAppBrowser());
    const params = new URLSearchParams(window.location.search);
    const rawNext = params.get('next') ?? '';
    if (rawNext.startsWith('/') && !rawNext.startsWith('//') && !rawNext.startsWith('/\\')) {
      setSafeNext(rawNext);
      try {
        window.sessionStorage.setItem('rl_post_login_next', rawNext);
      } catch {
        // ignore storage errors
      }
    } else {
      try {
        const storedNext = window.sessionStorage.getItem('rl_post_login_next') ?? '';
        if (storedNext.startsWith('/') && !storedNext.startsWith('//') && !storedNext.startsWith('/\\')) {
          setSafeNext(storedNext);
        }
      } catch {
        // ignore storage errors
      }
    }

    const googleErr = params.get('google_error');
    if (googleErr) {
      setError('Google sign-in could not be completed. Please try again.');
      const cleanErrPath =
        rawNext.startsWith('/') && !rawNext.startsWith('//') && !rawNext.startsWith('/\\')
          ? `/login?next=${encodeURIComponent(rawNext)}`
          : '/login';
      window.history.replaceState(null, '', cleanErrPath);
      return;
    }

    // Complete popup-free mobile redirect sign-in from URL hash fragment and clear it only once started
    const hash = window.location.hash;
    if (hash.startsWith('#google_credential=')) {
      let credential = '';
      try {
        credential = decodeURIComponent(hash.slice('#google_credential='.length));
      } catch {
        credential = '';
      }
      // Preserve saved consent choices captured before navigating away to Google
      let redirectCore = consentsRef.current.core;
      let redirectMarketing = consentsRef.current.marketing;
      try {
        const savedConsentRaw = window.sessionStorage.getItem('rl_pending_consents');
        if (savedConsentRaw) {
          const parsed = JSON.parse(savedConsentRaw) as { core?: unknown; marketing?: unknown };
          if (typeof parsed.core === 'boolean') redirectCore = parsed.core;
          if (typeof parsed.marketing === 'boolean') redirectMarketing = parsed.marketing;
          window.sessionStorage.removeItem('rl_pending_consents');
        }
      } catch {
        // ignore storage errors
      }
      const nextUrl = params.get('next');
      const cleanPath =
        nextUrl && nextUrl.startsWith('/') && !nextUrl.startsWith('//') && !nextUrl.startsWith('/\\')
          ? `/login?next=${encodeURIComponent(nextUrl)}`
          : '/login';
      if (credential) {
        if (!redirectCore) {
          window.history.replaceState(null, '', cleanPath);
          setCoreConsent(false);
          setMarketingConsent(redirectMarketing);
          setError('Please accept the essential account & DPDP Policy box to continue.');
          return;
        }
        window.history.replaceState(null, '', cleanPath);
        setCoreConsent(redirectCore);
        setMarketingConsent(redirectMarketing);
        setError(null);
        setGoogleBusy(true);
        void loginWithGoogle(credential, [
          { purpose: 'core_service', policyVersion: 'v1.0', granted: redirectCore },
          {
            purpose: 'marketing_comms',
            policyVersion: 'v1.0',
            granted: redirectMarketing,
          },
        ])
          .catch((err) => {
            setError(err instanceof Error ? err.message : 'Google sign-in failed.');
          })
          .finally(() => {
            setGoogleBusy(false);
          });
      } else {
        window.history.replaceState(null, '', cleanPath);
      }
    }
  }, [loginWithGoogle]);

  useEffect(() => {
    if (user) {
      let target = safeNext;
      if (typeof window !== 'undefined') {
        const rawNext = new URLSearchParams(window.location.search).get('next') ?? '';
        if (rawNext.startsWith('/') && !rawNext.startsWith('//') && !rawNext.startsWith('/\\')) {
          target = rawNext;
        } else {
          try {
            const stored = window.sessionStorage.getItem('rl_post_login_next') ?? '';
            if (stored.startsWith('/') && !stored.startsWith('//') && !stored.startsWith('/\\')) {
              target = stored;
            }
          } catch {
            // ignore
          }
        }
      }
      try {
        window.sessionStorage.removeItem('rl_post_login_next');
      } catch {
        // ignore
      }
      router.replace(target);
    }
  }, [router, safeNext, user]);

  useEffect(() => {
    consentsRef.current = { core: coreConsent, marketing: marketingConsent };
    // Persist consent state so Google same-tab redirect mode enforces user's exact choices on return
    try {
      window.sessionStorage.setItem(
        'rl_pending_consents',
        JSON.stringify({ core: coreConsent, marketing: marketingConsent }),
      );
    } catch {
      // ignore storage errors
    }
  }, [coreConsent, marketingConsent]);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || user) return;
    let cancelled = false;
    let pollTimer: number | undefined;
    let stallTimer: number | undefined;

    const renderGoogleButton = (): boolean => {
      if (cancelled || !googleBtnRef.current) return false;
      const gsi = (window as unknown as { google?: GoogleIdentityApi }).google;
      if (!gsi?.accounts?.id) return false;

      gsi.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        ...(GOOGLE_REDIRECT_MODE
          ? {
              ux_mode: 'redirect' as const,
              login_uri: `${window.location.origin}/api/auth/google-callback`,
            }
          : { ux_mode: 'popup' as const }),
        context: 'signin',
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

      const containerWidth = googleBtnRef.current.clientWidth || 280;
      const buttonWidth = Math.min(356, Math.max(200, containerWidth));

      googleBtnRef.current.innerHTML = '';
      gsi.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        shape: 'pill',
        text: 'continue_with',
        width: buttonWidth,
        logo_alignment: 'left',
      });
      setGoogleLoaded(true);
      setGoogleStalled(false);
      if (pollTimer) {
        window.clearInterval(pollTimer);
        pollTimer = undefined;
      }
      if (stallTimer) window.clearTimeout(stallTimer);
      return true;
    };

    const startPolling = () => {
      let tries = 0;
      pollTimer = window.setInterval(() => {
        tries += 1;
        if (renderGoogleButton() || tries >= 25) {
          if (pollTimer) window.clearInterval(pollTimer);
        }
      }, 250);
    };

    stallTimer = window.setTimeout(() => {
      if (!cancelled && !(window as unknown as { google?: GoogleIdentityApi }).google?.accounts?.id) {
        setGoogleStalled(true);
      }
    }, 6500);

    const onScriptError = () => {
      if (!cancelled) {
        const failed = document.querySelector<HTMLScriptElement>(
          'script[src="https://accounts.google.com/gsi/client"]',
        );
        if (failed) failed.dataset.loadFailed = 'true';
        setGoogleStalled(true);
        setError('Could not load Google Sign-In. Please disable ad blockers or check your connection.');
      }
    };

    if (!renderGoogleButton()) {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[src="https://accounts.google.com/gsi/client"]',
      );
      if (existingScript?.dataset.loadFailed === 'true') {
        existingScript.remove();
      } else if (existingScript) {
        existingScript.addEventListener('load', renderGoogleButton);
        existingScript.addEventListener('error', onScriptError);
        // Handle race condition where script finished loading before listeners attached
        startPolling();
        return () => {
          cancelled = true;
          if (pollTimer) window.clearInterval(pollTimer);
          if (stallTimer) window.clearTimeout(stallTimer);
          existingScript.removeEventListener('load', renderGoogleButton);
          existingScript.removeEventListener('error', onScriptError);
        };
      }

      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.addEventListener('load', renderGoogleButton);
      script.addEventListener('error', onScriptError);
      document.head.appendChild(script);
      startPolling();
      return () => {
        cancelled = true;
        if (pollTimer) window.clearInterval(pollTimer);
        if (stallTimer) window.clearTimeout(stallTimer);
        script.removeEventListener('load', renderGoogleButton);
        script.removeEventListener('error', onScriptError);
      };
    }

    return () => {
      cancelled = true;
      if (pollTimer) window.clearInterval(pollTimer);
      if (stallTimer) window.clearTimeout(stallTimer);
    };
  }, [loginWithGoogle, user]);

  return (
    <div className="rl-hero-surface flex min-h-screen flex-col justify-center px-3 py-8 sm:px-4 sm:py-10">
      <div className="mx-auto w-full max-w-[420px] space-y-5">
        <div className="flex items-center justify-between px-1">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 transition hover:text-slate-950"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </Link>
          <div className="flex items-center gap-2">
            <BrandMark className="h-8 w-8 shrink-0 rounded-xl shadow-sm" />
            <span className="font-display text-base font-extrabold tracking-[-0.025em] text-slate-950">
              KamraLelo
            </span>
          </div>
        </div>

        <Card className="rounded-[24px] p-5 shadow-[0_4px_12px_rgba(14,23,38,0.05),0_24px_54px_-22px_rgba(49,46,129,0.2)] sm:p-9">
          <div className="mb-6 text-center sm:mb-7">
            <h1 className="font-display text-[24px] font-bold leading-tight tracking-tight text-slate-950 sm:text-[26px]">
              Sign in to KamraLelo
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Find rooms or list your property.
              <br />
              One free account for both.
            </p>
          </div>

          {isInAppBrowser && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
              <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <p>
                Google blocks sign-in inside in-app browsers. Tap the menu (⋮ / Share) and choose{' '}
                <strong>Open in Chrome</strong> or <strong>Safari</strong>.
              </p>
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900">
              {error}
            </div>
          )}

          {GOOGLE_CLIENT_ID ? (
            <div className="space-y-5">
              <div className="flex min-h-[46px] flex-col items-center justify-center overflow-hidden">
                <div
                  ref={googleBtnRef}
                  className={`flex w-full justify-center ${googleBusy ? 'pointer-events-none opacity-60' : ''}`}
                />
                {!googleLoaded && !googleStalled && (
                  <p className="text-xs text-slate-500">Loading Google Sign-In...</p>
                )}
                {googleStalled && !googleLoaded && (
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Tap to reload Sign-In
                  </button>
                )}
                {googleBusy && (
                  <p className="mt-2.5 text-xs font-semibold text-[#1e1b4b]">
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
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-[#312e81]"
                  />
                  <span>
                    I agree to essential account &amp; visit processing (
                    <Link href="/privacy" className="font-semibold text-[#1e1b4b] hover:underline">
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
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-[#312e81]"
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
            <Link href="/terms" className="font-semibold text-[#1e1b4b] hover:underline">
              Terms
            </Link>{' '}
            &amp;{' '}
            <Link href="/privacy" className="font-semibold text-[#1e1b4b] hover:underline">
              Privacy Policy
            </Link>
            .
          </p>
        </Card>
      </div>
    </div>
  );
}
