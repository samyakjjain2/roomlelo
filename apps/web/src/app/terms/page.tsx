import Link from 'next/link';

export const metadata = {
  title: 'Terms of Service — RoomRenter',
  description: 'Marketplace, listing verification, visit safety, and escrow terms for RoomRenter Indore.',
};

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 space-y-8">
      <div className="space-y-2">
        <Link href="/" className="text-sm font-semibold text-teal-700 hover:underline">
          ← Back to RoomRenter
        </Link>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
          Terms of Service
        </h1>
        <p className="text-sm text-slate-500">
          Last updated: December 2026 · Scope: Private Rooms &amp; Whole Flats (Indore Pilot)
        </p>
      </div>

      <section className="space-y-3 text-sm leading-6 text-slate-700">
        <h2 className="text-lg font-bold text-slate-900">1. Platform Role</h2>
        <p>
          RoomRenter operates as a technology marketplace connecting prospective tenants with
          property owners and independent Visit Captains. RoomRenter does not own, manage, or
          sub-lease listed properties.
        </p>
      </section>

      <section className="space-y-3 text-sm leading-6 text-slate-700">
        <h2 className="text-lg font-bold text-slate-900">2. Authentic Listings &amp; Zero-Broker-Spam Policy</h2>
        <p>
          Owners and partners must disclose true monthly rent, security deposit, maintenance,
          electricity billing basis, and house rules accurately. Bait-and-switch pricing, reused
          stock photos, or already-rented listings are subject to automatic pausing and removal.
        </p>
      </section>

      <section className="space-y-3 text-sm leading-6 text-slate-700">
        <h2 className="text-lg font-bold text-slate-900">3. Visits &amp; Token Deposit Shield</h2>
        <p>
          Never transfer advance deposits or visiting fees to personal UPI handles before
          physically inspecting a property. During beta rollout, online escrow settlement and
          automated e-Stamping are enabled only through regulated payment aggregator partners.
        </p>
      </section>

      <section className="space-y-3 text-sm leading-6 text-slate-700">
        <h2 className="text-lg font-bold text-slate-900">4. Jurisdiction</h2>
        <p>
          These terms are governed by the laws of India. Any disputes relating to the Indore pilot
          are subject to the jurisdiction of competent courts in Indore, Madhya Pradesh.
        </p>
      </section>
    </main>
  );
}
