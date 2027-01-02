import type { MetadataRoute } from 'next';
import { INDORE_LOCALITY_SLUGS } from '@roomrenter/geo-utils';

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ??
  'https://kamralelo.vercel.app'
)
  .trim()
  .replace(/\/+$/, '');

const API_BASE =
  process.env.API_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  'http://localhost:4000';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: 'daily', priority: 1.0 },
    { url: `${SITE_URL}/explore`, lastModified: now, changeFrequency: 'hourly', priority: 0.9 },
    { url: `${SITE_URL}/tools/rent-estimator`, lastModified: now, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${SITE_URL}/tools/hra-receipt`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${SITE_URL}/tools/rent-agreement`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${SITE_URL}/sitemap`, lastModified: now, changeFrequency: 'weekly', priority: 0.4 },
    { url: `${SITE_URL}/privacy`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${SITE_URL}/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
  ];

  // Try live active localities from API; always fall back to Indore hub slugs
  let localitySlugs = [...INDORE_LOCALITY_SLUGS];
  try {
    const locRes = await fetch(`${API_BASE}/api/v1/localities`, {
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
    if (locRes.ok) {
      const data = (await locRes.json()) as Array<{ slug: string }>;
      const liveSlugs = data.map((d) => d.slug).filter(Boolean);
      localitySlugs = Array.from(new Set([...liveSlugs, ...INDORE_LOCALITY_SLUGS]));
    }
  } catch {
    // Offline build or cold API — keep core Indore locality slugs
  }

  for (const slug of localitySlugs) {
    entries.push({
      url: `${SITE_URL}/rooms-in/${encodeURIComponent(slug)}`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.85,
    });
  }

  // Include every verified active listing
  try {
    const listRes = await fetch(`${API_BASE}/api/v1/listings`, {
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
    if (listRes.ok) {
      const listings = (await listRes.json()) as Array<{ slug: string; createdAt?: string }>;
      for (const item of listings) {
        if (!item.slug) continue;
        entries.push({
          url: `${SITE_URL}/listings/${encodeURIComponent(item.slug)}`,
          lastModified: item.createdAt ? new Date(item.createdAt) : now,
          changeFrequency: 'daily',
          priority: 0.8,
        });
      }
    }
  } catch {
    // Skip dynamic listing entries gracefully when API is unreachable
  }

  return entries;
}
