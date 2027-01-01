import type { Metadata } from 'next';
export const metadata: Metadata = {
  title: 'Visit Captain Console | KamraLelo',
  description: 'Manage Captain duty availability, live dispatches, and property check-ins.',
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
