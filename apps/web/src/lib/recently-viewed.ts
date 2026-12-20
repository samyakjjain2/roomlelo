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
    const list = Array.isArray(parsed) ? (parsed as RecentlyViewedItem[]) : [];
    const next = [
      { ...item, viewedAt: Date.now() },
      ...list.filter((x) => x && x.id !== item.id),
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
    return Array.isArray(parsed) ? (parsed as RecentlyViewedItem[]) : [];
  } catch {
    return [];
  }
}
