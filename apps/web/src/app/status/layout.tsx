import type { Metadata } from 'next';
export const metadata: Metadata = {
  title: 'System Status | RoomLelo',
  description: 'Live availability and health status for RoomLelo API, database, and services.',
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
