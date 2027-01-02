'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Home } from 'lucide-react';
import type { MediaAsset } from '@roomrenter/contracts';

interface SwipePhotoCarouselProps {
  media: MediaAsset[];
  title: string;
  bhkLabel: string;
  furnishingLabel?: string;
  heightClass?: string;
  showCounter?: boolean;
  emptySubtitle?: string;
  roundedClass?: string;
  stopLinkClick?: boolean;
}

function isReachablePhoto(asset: MediaAsset): boolean {
  if (!asset.url) return false;
  if (
    process.env.NODE_ENV === 'production' &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(asset.url)
  ) {
    return false;
  }
  return asset.kind !== 'video_walkthrough';
}

export function SwipePhotoCarousel({
  media,
  title,
  bhkLabel,
  furnishingLabel,
  heightClass = 'h-48',
  showCounter = false,
  emptySubtitle,
  roundedClass = '',
  stopLinkClick = false,
}: SwipePhotoCarouselProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [brokenUrls, setBrokenUrls] = useState<Set<string>>(() => new Set());
  const photos = useMemo(
    () => media.filter((a) => isReachablePhoto(a) && !brokenUrls.has(a.url)).slice(0, 8),
    [brokenUrls, media],
  );
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    setActiveIndex(0);
    setBrokenUrls(new Set());
    if (scrollerRef.current) scrollerRef.current.scrollLeft = 0;
  }, [media]);

  if (photos.length === 0) {
    return (
      <div
        className={`relative flex w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-slate-900 via-slate-800 to-[#3730a3] px-4 text-center text-white/90 ${heightClass} ${roundedClass}`}
      >
        <Home className="h-8 w-8 text-indigo-300" />
        <span className="text-[11px] font-semibold uppercase tracking-widest">
          {bhkLabel}
          {furnishingLabel ? ` · ${furnishingLabel}` : ''}
        </span>
        {emptySubtitle && <span className="text-[11px] text-slate-200">{emptySubtitle}</span>}
      </div>
    );
  }

  return (
    <div
      className={`relative w-full overflow-hidden bg-slate-900 ${heightClass} ${roundedClass}`}
      onClick={
        stopLinkClick
          ? (e) => {
              e.preventDefault();
              e.stopPropagation();
            }
          : undefined
      }
    >
      <div
        ref={scrollerRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (!el.clientWidth) return;
          const idx = Math.round(el.scrollLeft / el.clientWidth);
          setActiveIndex(Math.min(photos.length - 1, Math.max(0, idx)));
        }}
        className="no-scrollbar flex h-full w-full snap-x snap-mandatory overflow-x-auto"
      >
        {photos.map((photo, idx) => (
          <img
            key={photo.id || `${photo.url}-${idx}`}
            src={photo.url}
            alt={`${title} photo ${idx + 1}`}
            loading={idx === 0 ? 'eager' : 'lazy'}
            draggable={false}
            onError={() =>
              setBrokenUrls((prev) => {
                if (prev.has(photo.url)) return prev;
                const next = new Set(prev);
                next.add(photo.url);
                return next;
              })
            }
            className="h-full w-full shrink-0 snap-center snap-always object-cover"
          />
        ))}
      </div>

      {/* Subtle bottom gradient for dot/badge readability */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-slate-950/55 via-slate-950/15 to-transparent" />

      {photos.length > 1 && showCounter && (
        <span className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-slate-950/70 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white backdrop-blur-sm tabular-nums">
          {activeIndex + 1} / {photos.length}
        </span>
      )}

      {photos.length > 1 && !showCounter && (
        <div className="pointer-events-none absolute bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1.5">
          {photos.map((_, idx) => (
            <span
              key={idx}
              className={`h-1.5 rounded-full transition-all ${
                idx === activeIndex ? 'w-4 bg-white' : 'w-1.5 bg-white/55'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
