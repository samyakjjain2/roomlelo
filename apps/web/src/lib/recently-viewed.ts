'use client';

export interface RecentlyViewedItem {
  id: string;
  slug: string;
  title: string;
  locality: string;
  bhkType: string;
  rentMonthlyPaise: number;
  viewedAt: number;
}

const KEY = 'rr_recently_viewed_v1';
const MAX_ITEMS = 8;

export function recordRecentlyViewed(item: Omit<RecentlyViewedItem, 'viewedAt'>) {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const list = Array.isArray(parsed) ? parsed : [];
    const valid = list.filter(
      (x): x is RecentlyViewedItem =>
        Boolean(x) &&
        typeof x === 'object' &&
        typeof (x as RecentlyViewedItem).id === 'string' &&
        typeof (x as RecentlyViewedItem).slug === 'string' &&
        typeof (x as RecentlyViewedItem).title === 'string' &&
        typeof (x as RecentlyViewedItem).locality === 'string' &&
        typeof (x as RecentlyViewedItem).bhkType === 'string' &&
        Number.isFinite((x as RecentlyViewedItem).rentMonthlyPaise),
    );
    const next = [
      { ...item, viewedAt: Date.now() },
      ...valid.filter((x) => x.id !== item.id),
    ].slice(0, MAX_ITEMS);
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export function getRecentlyViewed(): RecentlyViewedItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is RecentlyViewedItem =>
        Boolean(x) &&
        typeof x === 'object' &&
        typeof (x as RecentlyViewedItem).id === 'string' &&
        typeof (x as RecentlyViewedItem).slug === 'string' &&
        typeof (x as RecentlyViewedItem).title === 'string' &&
        typeof (x as RecentlyViewedItem).locality === 'string' &&
        typeof (x as RecentlyViewedItem).bhkType === 'string' &&
        Number.isFinite((x as RecentlyViewedItem).rentMonthlyPaise),
    );
  } catch {
    return [];
  }
}
