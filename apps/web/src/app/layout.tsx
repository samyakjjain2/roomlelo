import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthProvider } from '../lib/auth-context';
import './globals.css';

export const metadata: Metadata = {
  title: 'RoomRenter — Verified Rooms & Flats, On Demand',
  description:
    'Find field-verified private rooms and flats with instant visit dispatch, true monthly cost transparency, and escrow-protected booking.',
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
      <body className="font-sans antialiased min-h-screen flex flex-col bg-slate-50 text-slate-900">
        <AuthProvider>
          <div className="flex-1">{children}</div>
          <footer className="border-t border-slate-200 bg-white/80 py-5 px-4 text-xs text-slate-500">
            <div className="mx-auto max-w-7xl flex flex-col sm:flex-row items-center justify-between gap-2">
              <p>© 2026 RoomRenter · Verified Rooms &amp; Flats · Indore, MP</p>
              <div className="flex items-center gap-4">
                <Link href="/privacy" className="hover:text-teal-700">Privacy &amp; DPDP</Link>
                <Link href="/terms" className="hover:text-teal-700">Terms</Link>
                <Link href="/status" className="hover:text-teal-700">System Status</Link>
              </div>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}
