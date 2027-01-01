import type { Metadata } from 'next';
export const metadata: Metadata = {
  title: 'Escrow Vault & Rental Agreements | KamraLelo',
  description: 'Manage Deposit Shield tokens, rental agreements, e-Sign status, and payment receipts.',
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
