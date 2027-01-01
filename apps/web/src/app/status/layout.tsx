import type { Metadata } from 'next';
export const metadata: Metadata = {
  title: 'System Status | KamraLelo',
  description: 'Live availability and health status for KamraLelo API, database, and services.',
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
