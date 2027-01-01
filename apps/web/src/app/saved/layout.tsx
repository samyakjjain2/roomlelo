import type { Metadata } from 'next';
export const metadata: Metadata = {
  title: 'Saved Homes & Price Alerts | KamraLelo',
  description: 'View your shortlisted Indore rooms and flats and manage price-drop alerts.',
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
