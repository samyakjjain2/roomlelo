import type { Metadata } from 'next';
export const metadata: Metadata = {
  title: 'Admin & Trust Console | KamraLelo',
  description: 'Moderation queue, reports, disputes, supply heatmap, and funnel analytics.',
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
