import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Home } from 'lucide-react';
import { INDORE_LOCALITIES } from '@roomrenter/geo-utils';
import { Card } from '@roomrenter/ui';

export const metadata: Metadata = {
  title: 'Site Map | KamraLelo',
  description: 'Complete directory of KamraLelo pages, Indore localities, renter tools, and legal docs.',
};

const SECTIONS = [
  {
    heading: 'Discover Homes',
    links: [
      { href: '/', label: 'Home' },
      { href: '/explore', label: 'Explore Indore Map' },
      { href: '/saved', label: 'Saved Homes & Alerts' },
      { href: '/visits', label: 'Scheduled Visits' },
      { href: '/inbox', label: 'Safe Chat Inbox' },
      { href: '/vault', label: 'Escrow Vault & Agreements' },
    ],
  },
  {
    heading: 'Indore Pilot Localities',
    links: INDORE_LOCALITIES.map((loc) => ({
      href: `/rooms-in/${loc.slug}`,
      label: `Rooms & Flats in ${loc.name}`,
    })),
  },
  {
    heading: 'For Landlords & Tools',
    links: [
      { href: '/landlord', label: 'Landlord Portal' },
      { href: '/landlord/new', label: 'List a Room or Flat (60-Sec Wizard)' },
      { href: '/tools/rent-estimator', label: 'Indore Rent Estimator' },
      { href: '/tools/hra-receipt', label: 'Free HRA Rent Receipt Generator' },
      { href: '/tools/rent-agreement', label: 'Free 11-Month Rent Agreement Generator' },
    ],
  },
  {
    heading: 'Account & Policies',
    links: [
      { href: '/login', label: 'Sign In or Create Account' },
      { href: '/account', label: 'My Account & Privacy Preferences' },
      { href: '/privacy', label: 'Privacy Policy (DPDP Act 2023)' },
      { href: '/terms', label: 'Terms of Service' },
    ],
  },
];

export default function SitemapPage() {
  return (
    <div className="min-h-screen bg-[#f6f7fb] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 hover:text-slate-950"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </Link>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#312e81] text-white">
              <Home className="h-4 w-4" />
            </div>
            <span className="font-display text-sm font-extrabold text-slate-950">KamraLelo</span>
          </div>
        </header>

        <div className="space-y-2">
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-slate-950">
            Site Map
          </h1>
          <p className="text-sm text-slate-700">
            Browse every page, Indore locality guide, landlord tool, and policy document on KamraLelo.
          </p>
        </div>

        <nav aria-label="Site map directory" className="grid gap-4 sm:grid-cols-2">
          {SECTIONS.map((section) => (
            <Card key={section.heading} className="p-5">
              <h2 className="font-display text-base font-bold text-slate-950">
                {section.heading}
              </h2>
              <ul className="mt-3 space-y-2 text-sm">
                {section.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="font-medium text-[#1e1b4b] underline-offset-2 hover:underline"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </nav>
      </div>
    </div>
  );
}
