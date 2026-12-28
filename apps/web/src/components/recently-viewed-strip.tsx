'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { History } from 'lucide-react';
import { formatInrFromPaise } from '@roomrenter/geo-utils';
import {
  getRecentlyViewed,
  recordRecentlyViewed,
  type RecentlyViewedItem,
} from '../lib/recently-viewed';

export function TrackListingView({
  id,
  slug,
  title,
  locality,
  bhkType,
  rentMonthlyPaise,
}: Omit<RecentlyViewedItem, 'viewedAt'>) {
  useEffect(() => {
    recordRecentlyViewed({ id, slug, title, locality, bhkType, rentMonthlyPaise });
  }, [bhkType, id, locality, rentMonthlyPaise, slug, title]);
  return null;
}

export function RecentlyViewedStrip() {
  const [items, setItems] = useState<RecentlyViewedItem[]>([]);

  useEffect(() => {
    setItems(getRecentlyViewed());
  }, []);

  if (items.length === 0) return null;

  return (
    <section className="space-y-2.5">
      <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
        <History className="h-3.5 w-3.5 text-indigo-700" />
        Recently Viewed ({items.length})
      </div>
      <div className="flex gap-2.5 overflow-x-auto pb-1">
        {items.map((item) => (
          <Link
            key={item.id}
            href={`/listings/${encodeURIComponent(item.slug)}`}
            className="w-56 shrink-0 rounded-xl border border-slate-200 bg-white p-3 transition hover:border-indigo-400 hover:shadow-sm"
          >
            <div className="truncate text-[10px] font-semibold uppercase text-indigo-800">
              {item.bhkType.replaceAll('_', ' ')} · {item.locality}
            </div>
            <div className="mt-0.5 truncate text-xs font-bold text-slate-900">
              {item.title}
            </div>
            <div className="mt-1 text-xs font-semibold text-slate-700 tabular-nums">
              {formatInrFromPaise(item.rentMonthlyPaise)}/mo
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
