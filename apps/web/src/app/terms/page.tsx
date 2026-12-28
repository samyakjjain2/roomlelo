import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Home, ShieldCheck } from 'lucide-react';
import { Card } from '@roomrenter/ui';

export const metadata: Metadata = {
  title: 'Terms & Conditions (Landlords & Tenants) — RoomLelo',
  description:
    'Rules for landlords and tenants on RoomLelo Indore: anti-fraud protections, structured listing/visit/move-in workflow, fees, support, and dispute resolution.',
};

const TOC = [
  { id: 'role', label: '1. Platform Role & Scope' },
  { id: 'accounts', label: '2. Accounts & Eligibility' },
  { id: 'landlords', label: '3. Landlord Rules & Responsibilities' },
  { id: 'tenants', label: '4. Tenant Rules & Responsibilities' },
  { id: 'anti-fraud', label: '5. Anti-Fraud & Safety Protections' },
  { id: 'workflow', label: '6. Structured Listing, Visit & Move-In System' },
  { id: 'fees', label: '7. Fees, Deposits & Escrow Status' },
  { id: 'assistance', label: '8. Assistance, Reporting & Disputes' },
  { id: 'enforcement', label: '9. Account Enforcement & Termination' },
  { id: 'liability', label: '10. Disclaimers & Limitation of Liability' },
  { id: 'law', label: '11. Governing Law, Jurisdiction & Updates' },
];

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[#f6f7fb] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-8">
        <header className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 hover:text-slate-950"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to RoomLelo
          </Link>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#312e81] text-white">
              <Home className="h-4 w-4" />
            </div>
            <span className="font-display text-sm font-extrabold text-slate-950">RoomLelo</span>
          </div>
        </header>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#312e81]/25 bg-[#eef2ff] px-3 py-1 text-xs font-semibold text-[#1e1b4b]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Indore Pilot · Landlord &amp; Tenant Agreement
          </div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
            Terms &amp; Conditions
          </h1>
          <p className="text-sm text-slate-600">
            Last updated: December 2026 · Scope: Private Rooms &amp; Whole Flats (1RK / 1BHK / 2BHK /
            3BHK+) · Indore, Madhya Pradesh, India
          </p>
        </div>

        {/* Plain-Language Warning */}
        <Card className="border-amber-300 bg-amber-50 p-5 text-sm text-amber-950">
          <p className="font-bold">Core Golden Rule — Protect Yourself From Fraud</p>
          <p className="mt-1 text-xs leading-relaxed">
            Never transfer rent, booking tokens, visiting charges, or security deposits to any
            personal UPI handle, bank account, or QR code before physically inspecting the property
            and verifying the owner&apos;s authority. RoomLelo never asks for advance money via
            WhatsApp, Telegram, or personal phone calls.
          </p>
        </Card>

        {/* Quick Table of Contents */}
        <Card className="p-5">
          <h2 className="font-display text-sm font-bold uppercase tracking-wide text-slate-700">
            Contents
          </h2>
          <nav aria-label="Terms table of contents" className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2">
            {TOC.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className="font-medium text-[#1e1b4b] underline-offset-2 hover:underline"
              >
                {item.label}
              </a>
            ))}
          </nav>
        </Card>

        <article className="space-y-8 rounded-2xl border border-slate-900/[0.08] bg-white p-6 text-sm leading-6 text-slate-700 shadow-sm sm:p-8">
          <section id="role" className="scroll-mt-8 space-y-2.5">
            <h2 className="font-display text-lg font-bold text-slate-950">
              1. Platform Role &amp; Scope
            </h2>
            <p>
              RoomLelo operates as a technology marketplace connecting prospective tenants
              (&ldquo;Tenants&rdquo; or &ldquo;Seekers&rdquo;) with property owners and authorized
              representatives (&ldquo;Landlords&rdquo;) for private rooms and whole flats in Indore,
              Madhya Pradesh.
            </p>
            <p>
              RoomLelo does not own, manage, lease, or sub-lease listed properties and is not a
              party to the rental/leave-and-license agreement executed between a Landlord and a
              Tenant. By accessing or using RoomLelo, you agree to these Terms and our{' '}
              <Link href="/privacy" className="font-semibold text-[#1e1b4b] hover:underline">
                Privacy Policy (DPDP Act 2023)
              </Link>
              .
            </p>
          </section>

          <section id="accounts" className="scroll-mt-8 space-y-2.5">
            <h2 className="font-display text-lg font-bold text-slate-950">
              2. Accounts &amp; Eligibility
            </h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>You must be at least 18 years old and legally competent to contract under the Indian Contract Act, 1872.</li>
              <li>One account may be used in both Seeker and Landlord modes. You are responsible for all activity performed under your signed-in account.</li>
              <li>Account details (name, contact info, and any documents submitted later for verification) must be accurate and belong to you. Impersonation is strictly prohibited.</li>
              <li>Selling, renting, or sharing accounts to bypass moderation or spam users is prohibited.</li>
            </ul>
          </section>

          <section id="landlords" className="scroll-mt-8 space-y-2.5">
            <h2 className="font-display text-lg font-bold text-slate-950">
              3. Landlord Rules &amp; Responsibilities
            </h2>
            <p>By publishing a listing on RoomLelo, every Landlord represents and agrees that:</p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>Authority to Rent:</strong> You are the legal owner or explicitly authorized
                representative of the property and have the right to lease it (including compliance
                with society/RWA rules where applicable).
              </li>
              <li>
                <strong>True Total Cost Upfront:</strong> You must disclose accurate monthly rent,
                security deposit, maintenance charges, electricity billing basis (government meter,
                sub-meter rate, fixed, or included), lock-in period, and notice period. Hidden fees
                after a visit are prohibited.
              </li>
              <li>
                <strong>Authentic Media:</strong> Photos and walkthrough videos must depict the
                actual listed unit/room in its current condition. Reused stock photos, stolen photos
                from other sites, or misleading edits are grounds for immediate removal.
              </li>
              <li>
                <strong>Accurate Availability:</strong> You must keep listing status current —
                confirming availability regularly and promptly marking a unit as{' '}
                <em>Occupied</em> or <em>Paused</em> once rented or booked elsewhere.
              </li>
              <li>
                <strong>Fair &amp; Safe Conduct:</strong> You must clearly state tenant preferences
                and house rules upfront, treat visiting tenants respectfully, and follow applicable
                local laws (including tenant police verification and stamped rental agreements where
                required).
              </li>
              <li>
                <strong>Written Receipts &amp; Tax Compliance:</strong> You agree to provide valid
                rent receipts (and PAN when annual rent exceeds ₹1,00,000, as required under Indian
                income tax rules) and return refundable security deposits per the signed agreement,
                itemizing any legitimate deductions.
              </li>
            </ul>
          </section>

          <section id="tenants" className="scroll-mt-8 space-y-2.5">
            <h2 className="font-display text-lg font-bold text-slate-950">
              4. Tenant Rules &amp; Responsibilities
            </h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>Genuine Enquiries Only:</strong> Book visits only when you genuinely intend
                to view the property. Cancel or reschedule early if plans change so owners and Visit
                Captains are not inconvenienced.
              </li>
              <li>
                <strong>Inspect Before Paying:</strong> Verify the property condition, water/power
                supply, locks, appliances, neighborhood safety, and owner identity in person before
                signing or transferring any money.
              </li>
              <li>
                <strong>Respect Property &amp; Rules:</strong> During visits and after move-in,
                follow agreed house rules, society guidelines, and quiet hours; do not cause damage
                or conduct unlawful activities on the premises.
              </li>
              <li>
                <strong>Timely Payments &amp; Handover:</strong> Pay agreed rent, utilities, and
                maintenance on time via traceable methods (UPI/bank transfer). Give proper written
                notice before vacating and hand back keys/inventory cleanly.
              </li>
              <li>
                <strong>No Unauthorized Subletting:</strong> Do not sublet rooms/flats or publish
                someone else&apos;s property on RoomLelo without written owner permission.
              </li>
            </ul>
          </section>

          <section id="anti-fraud" className="scroll-mt-8 space-y-2.5">
            <h2 className="font-display text-lg font-bold text-slate-950">
              5. Anti-Fraud &amp; Safety Protections
            </h2>
            <p>To keep Indore rentals safe and spam-free, the following are strictly prohibited:</p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Requesting or paying &ldquo;gate pass,&rdquo; &ldquo;visit fee,&rdquo; &ldquo;token,&rdquo; or &ldquo;holding money&rdquo; before an in-person inspection.</li>
              <li>Bait-and-switch listings (advertising artificially low rent to attract leads and quoting a higher price later).</li>
              <li>Posting fake, duplicate, or watermarked broker images. RoomLelo currently performs exact-match SHA-256 duplicate photo checks and flags suspicious pricing for review.</li>
              <li>Bypassing pre-booking chat masking by sharing phone numbers (including spelled-out/Devanagari digits), emails, UPI handles, or WhatsApp/Telegram/Instagram links before an authorized booking step.</li>
              <li>Unlicensed broker spamming, harassment, threats, discrimination, or sharing another user&apos;s personal information publicly.</li>
            </ul>
          </section>

          <section id="workflow" className="scroll-mt-8 space-y-2.5">
            <h2 className="font-display text-lg font-bold text-slate-950">
              6. Structured Listing, Visit &amp; Move-In System
            </h2>
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>
                <strong>Submission &amp; Review:</strong> New listings are created as drafts or
                submitted for moderation review before appearing publicly. Approval confirms listing
                review only; a physical verification badge applies only when a field check is
                completed.
              </li>
              <li>
                <strong>Freshness Decay &amp; Auto-Pause:</strong> Active listings require periodic
                availability confirmation. Unconfirmed listings show a stale warning after 7 days
                and may auto-pause after 9 days to prevent wasted trips to already-rented homes.
              </li>
              <li>
                <strong>Protected Communication:</strong> Pre-booking chat automatically redacts
                direct contact details and UPI IDs until an authorized visit or booking step unlocks
                contact sharing.
              </li>
              <li>
                <strong>Guided Visits &amp; OTP Check-In:</strong> When Visit Captain or scheduled
                visits are active, attendance is verified using a short-lived check-in OTP and
                proximity check (within 100 m of the property).
              </li>
              <li>
                <strong>Agreement &amp; Handover:</strong> When online booking is enabled, move-in
                should be documented with a written agreement (e-Stamp / e-Sign where active), a
                condition checklist (photos/meter reading), and a move-in handover OTP.
              </li>
            </ol>
          </section>

          <section id="fees" className="scroll-mt-8 space-y-2.5">
            <h2 className="font-display text-lg font-bold text-slate-950">
              7. Fees, Deposits &amp; Escrow Status
            </h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Browsing listings, using free tools (Rent Estimator &amp; HRA Receipt Generator), and requesting standard visits are free.</li>
              <li>
                <strong>Booking Fee Disclosure:</strong> For completed bookings facilitated through
                RoomLelo&apos;s booking flow, a one-time service fee applies as disclosed upfront
                (<strong>35% of one month&apos;s rent for Private Rooms</strong>;{' '}
                <strong>50% of one month&apos;s rent for Whole Flats</strong>), plus applicable GST.
              </li>
              <li>
                <strong>Escrow &amp; e-Sign Rollout Status:</strong> During the Indore beta pilot,
                online escrow settlement and automated Aadhaar e-Sign / e-Stamping are{' '}
                <strong>coming soon</strong> and enabled only once regulated payment/e-Sign
                partners are live. Until then, no online escrow token is collected by RoomLelo.
              </li>
              <li>
                When Partner Escrow is active, disputed or unverified bookings can be frozen for
                review, and refunds/settlements follow the immutable double-entry ledger and payment
                partner timelines (typically 5–7 business days for bank/UPI refunds).
              </li>
            </ul>
          </section>

          <section id="assistance" className="scroll-mt-8 space-y-2.5">
            <h2 className="font-display text-lg font-bold text-slate-950">
              8. Assistance, Reporting &amp; Disputes
            </h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>Flagging Bad Listings:</strong> Any signed-in user can report stale,
                already-rented, fake, or scam listings directly from the listing page. Confirmed
                invalid listings are paused or removed.
              </li>
              <li>
                <strong>Documentation Help:</strong> RoomLelo provides free browser-based utilities
                (such as the{' '}
                <Link href="/tools/hra-receipt" className="font-semibold text-[#1e1b4b] hover:underline">
                  HRA Rent Receipt Generator
                </Link>{' '}
                updated for the Income-tax Act, 2025 &amp; Form 124, and the{' '}
                <Link href="/tools/rent-estimator" className="font-semibold text-[#1e1b4b] hover:underline">
                  Fair Rent Estimator
                </Link>
                ). These tools are informational and do not constitute legal or tax advice.
              </li>
              <li>
                <strong>Dispute Assistance:</strong> For fraud reports, deposit disputes, or safety
                concerns arising from a RoomLelo listing or visit, contact our support &amp;
                grievance desk with your listing URL, chat/visit reference ID, and supporting proof.
                We aim to acknowledge within <strong>48 hours</strong> and share an outcome or
                action plan within <strong>15 business days</strong>.
              </li>
              <li>
                <strong>Note:</strong> RoomLelo can mediate platform-level actions (pausing listings,
                freezing active partner escrow payouts, banning bad actors, preserving logs for
                authorities) but cannot replace courts or police for off-platform cash disputes.
              </li>
            </ul>
          </section>

          <section id="enforcement" className="scroll-mt-8 space-y-2.5">
            <h2 className="font-display text-lg font-bold text-slate-950">
              9. Account Enforcement &amp; Termination
            </h2>
            <p>
              RoomLelo may warn, pause listings, restrict messaging/visits, or suspend/terminate
              accounts without prior notice if we reasonably detect fraud, misrepresentation,
              repeated no-shows, harassment, or violations of these Terms. Serious fraud or illegal
              activity may be reported to relevant law-enforcement authorities in accordance with
              Indian law.
            </p>
          </section>

          <section id="liability" className="scroll-mt-8 space-y-2.5">
            <h2 className="font-display text-lg font-bold text-slate-950">
              10. Disclaimers &amp; Limitation of Liability
            </h2>
            <p>
              While RoomLelo takes practical steps to reduce fraud and keep listings fresh, the
              platform cannot guarantee the uninterrupted availability, physical safety, title
              validity, or future conduct of independent Landlords or Tenants. Users should always
              conduct reasonable personal due diligence before signing a lease or transferring funds.
            </p>
            <p>
              To the maximum extent permitted by Indian law, RoomLelo&apos;s aggregate liability for
              any claim arising out of platform use is limited to the platform service fees (if any)
              paid by you to RoomLelo in the preceding 3 months for the specific booking in question.
            </p>
          </section>

          <section id="law" className="scroll-mt-8 space-y-2.5">
            <h2 className="font-display text-lg font-bold text-slate-950">
              11. Governing Law, Jurisdiction &amp; Updates
            </h2>
            <p>
              These Terms are governed by the laws of India. Subject to applicable consumer
              protection laws, disputes arising from the Indore pilot are subject to the exclusive
              jurisdiction of competent courts in <strong>Indore, Madhya Pradesh</strong>.
            </p>
            <p>
              We may update these Terms as RoomLelo introduces new features (such as Partner Escrow,
              e-Sign, or new cities). Material updates will be reflected by updating the &ldquo;Last
              updated&rdquo; date above. Continued use after updates constitutes acceptance.
            </p>
          </section>
        </article>

        {/* Contact & Legal Note */}
        <Card className="space-y-2 p-5 text-sm text-slate-700">
          <h2 className="font-display text-base font-bold text-slate-950">
            Support, Trust &amp; Safety &amp; Grievance Desk
          </h2>
          <p>
            Email:{' '}
            <a href="mailto:grievance@roomlelo.in" className="font-semibold text-[#1e1b4b] hover:underline">
              grievance@roomlelo.in
            </a>{' '}
            · Location: Indore, Madhya Pradesh, India
          </p>
          <p className="text-xs text-slate-600">
            Response SLA: Acknowledgement within 48 hours · Resolution target within 15 business
            days. See also our{' '}
            <Link href="/privacy" className="font-semibold text-[#1e1b4b] hover:underline">
              Privacy Policy (DPDP Act 2023)
            </Link>
            .
          </p>
          <p className="pt-1 text-[11px] text-slate-500">
            Note: These Terms are a practical marketplace draft for the Indore pilot. Have a
            qualified Indian advocate review them before large-scale commercial launch or activating
            online escrow collection.
          </p>
        </Card>
      </div>
    </div>
  );
}
