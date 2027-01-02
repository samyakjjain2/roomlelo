import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { MobileBottomNav } from '../components/mobile-bottom-nav';
import { AuthProvider } from '../lib/auth-context';
import './globals.css';

export const viewport: Viewport = {
  themeColor: '#312e81',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://kamralelo.vercel.app')
  .trim()
  .replace(/\/+$/, '');

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'KamraLelo — Verified Rooms & Flats, On Demand',
  description:
    'Find private rooms and whole flats in Indore with transparent monthly cost breakdowns, availability checks, and masked pre-booking chat.',
  alternates: { canonical: '/' },
  openGraph: {
    title: 'KamraLelo — Verified Rooms & Flats in Indore',
    description:
      'Find private rooms and whole flats in Indore with transparent monthly cost breakdowns, availability checks, and masked pre-booking chat.',
    type: 'website',
    siteName: 'KamraLelo',
  },
  twitter: {
    card: 'summary',
    title: 'KamraLelo — Verified Rooms & Flats in Indore',
    description:
      'Find private rooms and whole flats in Indore with transparent monthly cost breakdowns.',
  },
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    title: 'KamraLelo',
    statusBarStyle: 'default',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans antialiased min-h-screen flex flex-col bg-[#f6f7fb] text-[#0e1726]">
        <AuthProvider>
          <div className="flex-1 pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">{children}</div>
          <footer className="hidden border-t border-slate-900/[0.08] bg-white px-4 py-7 text-xs text-slate-700 md:block">
            <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 sm:flex-row sm:px-2">
              <div className="flex flex-col items-center gap-1 sm:items-start">
                <p className="font-display text-sm font-bold tracking-[-0.02em] text-slate-950">
                  KamraLelo · Indore, MP
                </p>
                <p className="text-[11px] text-slate-600">
                  © 2026 KamraLelo · Verified Private Rooms &amp; Whole Flats · Zero Broker Spam
                </p>
              </div>
              <nav aria-label="Footer navigation" className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 font-medium text-slate-700">
                <Link href="/explore" className="hover:text-[#1e1b4b] hover:underline">Explore</Link>
                <Link href="/tools/rent-estimator" className="hover:text-[#1e1b4b] hover:underline">Rent Estimator</Link>
                <Link href="/tools/hra-receipt" className="hover:text-[#1e1b4b] hover:underline">HRA Receipts</Link>
                <Link href="/tools/rent-agreement" className="hover:text-[#1e1b4b] hover:underline">Rent Agreement</Link>
                <Link href="/landlord" className="hover:text-[#1e1b4b] hover:underline">Landlords</Link>
                <Link href="/sitemap" className="hover:text-[#1e1b4b] hover:underline">Site Map</Link>
                <Link href="/privacy" className="hover:text-[#1e1b4b] hover:underline">Privacy &amp; DPDP</Link>
                <Link href="/terms" className="hover:text-[#1e1b4b] hover:underline">Terms</Link>
              </nav>
            </div>
          </footer>
          <MobileBottomNav />
        </AuthProvider>
      </body>
    </html>
  );
}
