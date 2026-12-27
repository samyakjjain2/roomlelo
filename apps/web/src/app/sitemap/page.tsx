import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Home } from 'lucide-react';
import { Card } from '@roomrenter/ui';

export const metadata: Metadata = {
  title: 'Site Map | RoomLelo',
  description: 'Complete directory of RoomLelo pages, Indore localities, renter tools, and legal docs.',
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
    heading: 'Popular Indore Localities',
    links: [
      { href: '/rooms-in/vijay-nagar', label: 'Rooms & Flats in Vijay Nagar' },
      { href: '/rooms-in/old-palasia', label: 'Rooms & Flats in Old Palasia' },
      { href: '/rooms-in/new-palasia', label: 'Rooms & Flats in New Palasia' },
      { href: '/rooms-in/bhawarkua', label: 'Rooms & Flats in Bhawarkua' },
      { href: '/rooms-in/saket-nagar', label: 'Rooms & Flats in Saket Nagar' },
      { href: '/rooms-in/scheme-54', label: 'Rooms & Flats in Scheme 54' },
      { href: '/rooms-in/super-corridor', label: 'Rooms & Flats in Super Corridor' },
      { href: '/rooms-in/rau', label: 'Rooms & Flats in Rau' },
    ],
  },
  {
    heading: 'For Landlords & Tools',
    links: [
      { href: '/landlord', label: 'Landlord Portal' },
      { href: '/landlord/new', label: 'List a Room or Flat (60-Sec Wizard)' },
      { href: '/tools/rent-estimator', label: 'Indore Rent Estimator' },
      { href: '/tools/hra-receipt', label: 'Free HRA Rent Receipt Generator' },
    ],
  },
  {
    heading: 'Account & Policies',
    links: [
      { href: '/login', label: 'Sign In or Create Account' },
      { href: '/account', label: 'My Account & Privacy Preferences' },
      { href: '/privacy', label: 'Privacy Policy (DPDP Act 2023)' },
      { href: '/terms', label: 'Terms of Service' },
      { href: '/status', label: 'System Status' },
    ],
  },
];

export default function SitemapPage() {
  return (
    <div className="min-h-screen bg-[#f6f8f7] px-4 py-8 sm:px-6">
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
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#085f55] text-white">
              <Home className="h-4 w-4" />
            </div>
            <span className="font-display text-sm font-extrabold text-slate-950">RoomLelo</span>
          </div>
        </header>

        <div className="space-y-2">
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-slate-950">
            Site Map
          </h1>
          <p className="text-sm text-slate-700">
            Browse every page, Indore locality guide, landlord tool, and policy document on RoomLelo.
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
                      className="font-medium text-[#064c44] underline-offset-2 hover:underline"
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
