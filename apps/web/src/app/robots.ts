import type { MetadataRoute } from 'next';

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ??
  'https://roomlelo-pearl.vercel.app'
)
  .trim()
  .replace(/\/+$/, '');

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/explore', '/rooms-in/', '/listings/', '/tools/', '/privacy', '/terms'],
        disallow: ['/admin', '/captain', '/inbox', '/vault', '/account', '/landlord', '/visits', '/saved', '/login'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
