import type { Metadata } from 'next';
export const metadata: Metadata = {
  title: 'Sign In or Create Account | KamraLelo',
  description: 'Sign in to KamraLelo with your Google account.',
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
