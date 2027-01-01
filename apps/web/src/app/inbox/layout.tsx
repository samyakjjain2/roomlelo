import type { Metadata } from 'next';
export const metadata: Metadata = {
  title: 'Safe Chat Inbox & Masked Calls | KamraLelo',
  description: 'Chat safely with landlords and seekers with automatic contact-info masking.',
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
