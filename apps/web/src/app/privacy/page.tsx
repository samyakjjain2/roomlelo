import Link from 'next/link';

export const metadata = {
  title: 'Privacy Policy & DPDP Notice — KamraLelo',
  description: 'Digital Personal Data Protection Act (DPDP 2023) privacy notice and Grievance Officer details for KamraLelo Indore.',
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 space-y-8">
      <div className="space-y-2">
        <Link href="/" className="text-sm font-semibold text-indigo-800 hover:underline">
          ← Back to KamraLelo
        </Link>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
          Privacy Policy &amp; DPDP Act 2023 Notice
        </h1>
        <p className="text-sm text-slate-500">
          Last updated: December 2026 · Launch city: Indore, Madhya Pradesh, India
        </p>
      </div>

      <section className="space-y-3 text-sm leading-6 text-slate-700">
        <h2 className="text-lg font-bold text-slate-900">1. What We Collect</h2>
        <p>
          We collect only the information needed to connect seekers, property owners, and verified
          Visit Captains for private rooms and whole flats: email address (via Google Sign-In or
          email login), full name, optional phone number, listing photos/location coordinates
          submitted by owners, visit timestamps, basic usage analytics, and DPDP consent records.
        </p>
        <p>
          Sign-in uses Google Identity Services when enabled, and optional product telemetry may be
          sent to our database and PostHog (opt out anytime via <code>localStorage</code> key{' '}
          <code>rl_analytics_opt_out=1</code>). Session tokens are stored in browser{' '}
          <code>localStorage</code> and an <code>HttpOnly</code> rotating refresh cookie.
        </p>
      </section>

      <section className="space-y-3 text-sm leading-6 text-slate-700">
        <h2 className="text-lg font-bold text-slate-900">2. Purpose &amp; Contact Masking</h2>
        <p>
          Pre-booking chat messages automatically redact phone numbers, emails, UPI handles, and
          external links to prevent broker spam and fraud. Verified contact details are shared only
          after an authorized visit or escrow booking step.
        </p>
      </section>

      <section className="space-y-3 text-sm leading-6 text-slate-700">
        <h2 className="text-lg font-bold text-slate-900">3. Storage &amp; Security</h2>
        <p>
          Core account, listing, consent, and audit records are stored in encrypted PostgreSQL
          infrastructure with TLS in transit. Login, visit check-in, and move-in OTP codes are
          hashed with domain-separated <strong>HMAC-SHA256</strong> using a server-side secret
          (<code>OTP_HMAC_SECRET</code>, falling back to <code>JWT_ACCESS_SECRET</code> if unset)
          and protected by expiry and attempt limits. Refresh tokens are hashed with SHA-256 and
          rotated on every refresh.
        </p>
        <p>
          Uploaded listing photos are currently checked for <strong>exact duplicates</strong> via
          SHA-256 file hashing. Resized, cropped, or screenshotted copies are not yet automatically
          caught by perceptual hashing; flagged duplicates are routed for manual moderation review.
        </p>
      </section>

      <section className="space-y-3 text-sm leading-6 text-slate-700">
        <h2 className="text-lg font-bold text-slate-900">4. Your DPDP Rights</h2>
        <p>
          Under the Digital Personal Data Protection Act, 2023, you may view or withdraw optional
          consents at any time from your{' '}
          <Link href="/account" className="text-indigo-800 font-semibold hover:underline">
            Account &amp; Consents
          </Link>{' '}
          page, or request correction/deletion of your account data.
        </p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1 text-sm text-slate-700">
        <h2 className="text-base font-bold text-slate-900">Grievance Officer (India)</h2>
        <p>Email: grievance@kamralelo.in</p>
        <p>Location: Indore, Madhya Pradesh, India</p>
        <p className="text-xs text-slate-500">
          We aim to acknowledge privacy grievances within 48 hours and resolve them within 15 business days.
        </p>
      </section>
    </main>
  );
}
