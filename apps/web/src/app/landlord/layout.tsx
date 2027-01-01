import type { Metadata } from 'next';
export const metadata: Metadata = {
  title: 'Landlord Portal | RoomLelo',
  description: 'Manage your verified Indore room and flat listings, freshness pings, and visit requests.',
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
