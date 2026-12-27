'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Home, Lock, Mail, Phone } from 'lucide-react';
import { Button, Card } from '@roomrenter/ui';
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
  const { user, sendOtp, verifyOtp, sendEmailOtp, verifyEmailOtp, loginWithGoogle } = useAuth();

  const googleBtnRef = useRef<HTMLDivElement | null>(null);
  const consentsRef = useRef({ core: true, marketing: false });
  const [googleBusy, setGoogleBusy] = useState(false);

  const [method, setMethod] = useState<'email' | 'phone'>('email');
  const [step, setStep] = useState<'input' | 'otp'>('input');
  const [email, setEmail] = useState('');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [fullName, setFullName] = useState('');
  const [otp, setOtp] = useState('');
  const [devHint, setDevHint] = useState<string | null>(null);
  const [coreConsent, setCoreConsent] = useState(true);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const safeNext = (() => {
    if (typeof window === 'undefined') return '/account';
    const raw = new URLSearchParams(window.location.search).get('next') ?? '';
    return raw.startsWith('/') && !raw.startsWith('//') ? raw : '/account';
  })();

  useEffect(() => {
    if (user) router.replace(safeNext);
  }, [router, safeNext, user]);

  useEffect(() => {
    consentsRef.current = { core: coreConsent, marketing: marketingConsent };
  }, [coreConsent, marketingConsent]);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || step !== 'input' || user) return;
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
            setError('Please accept the core service & privacy notice to continue.');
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
        width: Math.min(368, Math.max(260, googleBtnRef.current.clientWidth || 352)),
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
      document.head.appendChild(script);
      return () => {
        cancelled = true;
        script.removeEventListener('load', renderGoogleButton);
      };
    }

    return () => {
      cancelled = true;
    };
  }, [loginWithGoogle, step, user]);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  const phoneE164 = `+91${phoneDigits.replace(/\D/g, '').slice(-10)}`;
  const normalizedEmail = email.trim().toLowerCase();

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!coreConsent) {
      setError('Please accept the core service & privacy notice to continue.');
      return;
    }
    if (method === 'email') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        setError('Enter a valid email address.');
        return;
      }
      setBusy(true);
      try {
        const res = await sendEmailOtp(normalizedEmail);
        setDevHint(res.devHint ?? null);
        setCountdown(res.resendAfterSec);
        setStep('otp');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to send email OTP');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (phoneDigits.replace(/\D/g, '').length !== 10) {
      setError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    setBusy(true);
    try {
      const res = await sendOtp(phoneE164);
      setDevHint(res.devHint ?? null);
      setCountdown(res.resendAfterSec);
      setStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send OTP');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^[0-9]{6}$/.test(otp.trim())) {
      setError('Enter the 6-digit OTP.');
      return;
    }
    const consents = [
      { purpose: 'core_service' as const, policyVersion: 'v1.0', granted: coreConsent },
      { purpose: 'marketing_comms' as const, policyVersion: 'v1.0', granted: marketingConsent },
    ];
    setBusy(true);
    try {
      if (method === 'email') {
        await verifyEmailOtp({
          email: normalizedEmail,
          otp: otp.trim(),
          ...(fullName.trim().length >= 2 ? { fullName: fullName.trim() } : {}),
          consents,
        });
      } else {
        await verifyOtp({
          phoneE164,
          otp: otp.trim(),
          ...(fullName.trim().length >= 2 ? { fullName: fullName.trim() } : {}),
          consents,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid OTP');
    } finally {
      setBusy(false);
    }
  }

  async function handleResend() {
    setError(null);
    setBusy(true);
    try {
      const res =
        method === 'email'
          ? await sendEmailOtp(normalizedEmail)
          : await sendOtp(phoneE164);
      setDevHint(res.devHint ?? null);
      setCountdown(res.resendAfterSec);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend OTP');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rl-hero-surface min-h-screen px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-[420px] space-y-5">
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

        <Card className="rounded-[24px] p-6 shadow-[0_4px_12px_rgba(14,23,38,0.05),0_24px_54px_-22px_rgba(8,95,85,0.2)] sm:p-8">
          <div className="mb-6 text-center">
            <h1 className="font-display text-[26px] font-bold leading-tight tracking-tight text-slate-950">
              {step === 'input' ? 'Sign in to RoomLelo' : 'Verify 6-digit OTP'}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              {step === 'input' ? (
                <>
                  Find rooms or list your property.
                  <br />
                  One free account for both.
                </>
              ) : (
                `Code sent to ${method === 'email' ? normalizedEmail : phoneE164}`
              )}
            </p>
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900">
              {error}
            </div>
          )}

          {step === 'input' ? (
            <>
              <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMethod('email');
                    setError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
                    method === 'email'
                      ? 'bg-white text-[#064c44] shadow-sm'
                      : 'text-slate-700 hover:text-slate-950'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  Email OTP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMethod('phone');
                    setError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
                    method === 'phone'
                      ? 'bg-white text-[#064c44] shadow-sm'
                      : 'text-slate-700 hover:text-slate-950'
                  }`}
                >
                  <Phone className="h-3.5 w-3.5" />
                  Phone OTP
                </button>
              </div>

              <form onSubmit={handleSendOtp} className="space-y-3.5">
                {method === 'email' ? (
                  <div>
                    <label htmlFor="login-email" className="mb-1 block text-xs font-semibold text-slate-800">
                      Email
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      autoComplete="email"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-500 focus:border-[#085f55] focus:ring-2 focus:ring-[#085f55]/20"
                    />
                  </div>
                ) : (
                  <div>
                    <label htmlFor="login-phone" className="mb-1 block text-xs font-semibold text-slate-800">
                      Mobile number
                    </label>
                    <div className="flex items-center overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:border-[#085f55] focus-within:ring-2 focus-within:ring-[#085f55]/20">
                      <span className="border-r border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-700">
                        +91
                      </span>
                      <input
                        id="login-phone"
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={phoneDigits}
                        onChange={(e) => setPhoneDigits(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        placeholder="10-digit mobile"
                        className="w-full px-3 py-2.5 text-sm font-medium tracking-wide text-slate-900 placeholder:text-slate-500 tabular-nums focus-visible:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="login-fullname" className="mb-1 block text-xs font-semibold text-slate-800">
                    Full name <span className="font-normal text-slate-600">(optional)</span>
                  </label>
                  <input
                    id="login-fullname"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Aarav Patel"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-[#085f55] focus:ring-2 focus:ring-[#085f55]/20"
                  />
                </div>

                {/* Clean minimal DPDP consent lines */}
                <div className="space-y-2 pt-0.5 text-xs leading-snug text-slate-700">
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
                    <span>
                      Send me new listing alerts &amp; price drops (optional).
                    </span>
                  </label>
                </div>

                <Button type="submit" size="lg" className="mt-1 w-full rounded-full" disabled={busy}>
                  {busy ? 'Sending OTP...' : 'Send OTP'}
                </Button>
              </form>

              {GOOGLE_CLIENT_ID && (
                <div className="mt-5 space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="h-px flex-1 bg-slate-200" />
                    <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold uppercase tracking-widest text-slate-600">
                      OR
                    </span>
                    <div className="h-px flex-1 bg-slate-200" />
                  </div>

                  <div className="flex min-h-[44px] flex-col items-center justify-center">
                    <div
                      ref={googleBtnRef}
                      className={`flex w-full justify-center ${googleBusy ? 'pointer-events-none opacity-60' : ''}`}
                    />
                    {googleBusy && (
                      <p className="mt-2 text-xs font-medium text-[#064c44]">
                        Signing you in with Google...
                      </p>
                    )}
                  </div>
                </div>
              )}

              <p className="mt-5 text-center text-[11px] text-slate-600">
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
            </>
          ) : (
            <form onSubmit={handleVerify} className="space-y-4">
              {devHint && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                  Dev Mode: {devHint}
                </div>
              )}

              <div>
                <label htmlFor="login-otp" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  6-Digit OTP
                </label>
                <div className="flex items-center overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:border-[#085f55] focus-within:ring-2 focus-within:ring-[#085f55]/20">
                  <span className="border-r border-slate-200 bg-slate-50 px-3 py-2.5">
                    <Lock className="h-4 w-4 text-slate-600" />
                  </span>
                  <input
                    id="login-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    autoFocus
                    className="w-full px-3.5 py-2.5 text-center font-mono text-lg font-bold tracking-[0.4em] text-slate-900 tabular-nums focus-visible:outline-none"
                  />
                </div>
              </div>

              <Button type="submit" size="lg" className="w-full" disabled={busy}>
                {busy ? 'Verifying...' : 'Verify & Continue'}
              </Button>

              <div className="flex items-center justify-between text-xs text-slate-500">
                <button
                  type="button"
                  onClick={() => {
                    setStep('input');
                    setOtp('');
                    setError(null);
                  }}
                  className="font-medium text-slate-700 hover:underline"
                >
                  Change {method === 'email' ? 'email' : 'number'}
                </button>
                <button
                  type="button"
                  disabled={countdown > 0 || busy}
                  onClick={() => void handleResend()}
                  className="font-medium text-teal-700 disabled:text-slate-400"
                >
                  {countdown > 0 ? `Resend in ${countdown}s` : 'Resend OTP'}
                </button>
              </div>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
