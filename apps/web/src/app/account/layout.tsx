import type { Metadata } from 'next';
export const metadata: Metadata = {
  title: 'My Account & Privacy Preferences | KamraLelo',
  description: 'Manage your KamraLelo roles, shortcuts, and DPDP Act 2023 privacy consents.',
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
