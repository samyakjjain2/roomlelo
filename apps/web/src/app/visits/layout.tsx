import type { Metadata } from 'next';
export const metadata: Metadata = {
  title: 'Scheduled Visits | KamraLelo',
  description: 'Track scheduled and instant home visits, entry OTPs, and captain arrival status.',
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
