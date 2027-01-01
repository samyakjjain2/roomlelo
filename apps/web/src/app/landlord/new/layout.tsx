import type { Metadata } from 'next';
export const metadata: Metadata = {
  title: 'List a Room or Flat in 60 Seconds | KamraLelo',
  description: 'Publish a verified private room or flat in Indore with true monthly cost transparency.',
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
