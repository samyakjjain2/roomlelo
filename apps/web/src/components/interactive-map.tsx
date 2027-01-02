'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LocateFixed, Minus, Plus, Zap } from 'lucide-react';
import type { MapClusterItem, MapPinItem } from '@roomrenter/contracts';
import { formatPinPrice } from '@roomrenter/geo-utils';
import { GoogleExploreMap } from './google-explore-map';

const GOOGLE_MAPS_API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ?? '';

export interface MapViewport {
  centerLat: number;
  centerLng: number;
  zoom: number;
  bbox: { swLng: number; swLat: number; neLng: number; neLat: number };
}

interface InteractiveMapProps {
  mode: 'clusters' | 'pins';
  clusters: MapClusterItem[];
  pins: MapPinItem[];
  centerLat: number;
  centerLng: number;
  zoom: number;
  hoveredListingId: string | null;
  selectedListingId: string | null;
  onViewportChange: (vp: MapViewport) => void;
  onHoverPin: (id: string | null) => void;
  onSelectPin: (id: string) => void;
}

const TILE_SIZE = 256;
const DEFAULT_TILE_URL =
  process.env.NEXT_PUBLIC_MAP_TILE_URL ??
  'https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png';

function lngToX(lng: number, zoom: number): number {
  return ((lng + 180) / 360) * TILE_SIZE * 2 ** zoom;
}

function latToY(lat: number, zoom: number): number {
  const rad = (lat * Math.PI) / 180;
  return (
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) *
    TILE_SIZE *
    2 ** zoom
  );
}

function xToLng(x: number, zoom: number): number {
  return (x / (TILE_SIZE * 2 ** zoom)) * 360 - 180;
}

function yToLat(y: number, zoom: number): number {
  const n = Math.PI - (2 * Math.PI * y) / (TILE_SIZE * 2 ** zoom);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

// Real Indore, Madhya Pradesh geographical landmarks for instant offline-ready map readability
const LANDMARK_LABELS = [
  { name: 'Vijay Nagar', lat: 22.7533, lng: 75.8937 },
  { name: 'Scheme 54', lat: 22.7501, lng: 75.8895 },
  { name: 'Scheme 78', lat: 22.7623, lng: 75.8992 },
  { name: 'Palasia', lat: 22.7255, lng: 75.8850 },
  { name: 'Saket Nagar', lat: 22.7239, lng: 75.8962 },
  { name: 'Bhawarkua', lat: 22.6926, lng: 75.8676 },
  { name: 'Rajwada', lat: 22.7186, lng: 75.8548 },
  { name: 'Sudama Nagar', lat: 22.6989, lng: 75.8292 },
  { name: 'Rajendra Nagar', lat: 22.6815, lng: 75.8286 },
  { name: 'Super Corridor', lat: 22.7568, lng: 75.7924 },
  { name: 'Rau', lat: 22.6347, lng: 75.8065 },
];

const LAKES = [
  { name: 'Pipliyapala Lake', lat: 22.6889, lng: 75.8758, rx: 0.008, ry: 0.005 },
  { name: 'Sirpur Lake', lat: 22.7104, lng: 75.8060, rx: 0.007, ry: 0.005 },
];

export function InteractiveMap(props: InteractiveMapProps) {
  const [gmapsFailed, setGmapsFailed] = useState(false);

  if (GOOGLE_MAPS_API_KEY && !gmapsFailed) {
    return (
      <GoogleExploreMap
        apiKey={GOOGLE_MAPS_API_KEY}
        {...props}
        onFallback={() => setGmapsFailed(true)}
      />
    );
  }

  return <CartoRasterFallbackMap {...props} />;
}

function CartoRasterFallbackMap({
  mode,
  clusters,
  pins,
  centerLat,
  centerLng,
  zoom,
  hoveredListingId,
  selectedListingId,
  onViewportChange,
  onHoverPin,
  onSelectPin,
}: InteractiveMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 720, height: 560 });
  const dragRef = useRef<{ startX: number; startY: number; baseLng: number; baseLat: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const emitViewport = useCallback(
    (cLat: number, cLng: number, z: number) => {
      const clampedZ = Math.min(16, Math.max(11, z));
      const cx = lngToX(cLng, clampedZ);
      const cy = latToY(cLat, clampedZ);
      const swLng = xToLng(cx - size.width / 2, clampedZ);
      const neLng = xToLng(cx + size.width / 2, clampedZ);
      const neLat = yToLat(cy - size.height / 2, clampedZ);
      const swLat = yToLat(cy + size.height / 2, clampedZ);
      onViewportChange({
        centerLat: cLat,
        centerLng: cLng,
        zoom: clampedZ,
        bbox: { swLng, swLat, neLng, neLat },
      });
    },
    [onViewportChange, size.height, size.width],
  );

  const project = useCallback(
    (lat: number, lng: number) => {
      const cx = lngToX(centerLng, zoom);
      const cy = latToY(centerLat, zoom);
      return {
        x: size.width / 2 + (lngToX(lng, zoom) - cx),
        y: size.height / 2 + (latToY(lat, zoom) - cy),
      };
    },
    [centerLat, centerLng, size.height, size.width, zoom],
  );

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('button')) return;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      baseLng: centerLng,
      baseLat: centerLat,
    };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const baseX = lngToX(dragRef.current.baseLng, zoom);
    const baseY = latToY(dragRef.current.baseLat, zoom);
    const nextLng = Math.min(180, Math.max(-180, xToLng(baseX - dx, zoom)));
    const nextLat = Math.min(85, Math.max(-85, yToLat(baseY - dy, zoom)));
    emitViewport(nextLat, nextLng, zoom);
  }

  function handlePointerUp() {
    dragRef.current = null;
    setDragging(false);
  }

  // Native non-passive wheel listener with 140ms cooldown so trackpad scrolls step smoothly 1 zoom level at a time
  const lastWheelAtRef = useRef(0);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const now = Date.now();
      if (now - lastWheelAtRef.current < 140) return;
      lastWheelAtRef.current = now;
      const nextZoom = e.deltaY < 0 ? Math.min(16, zoom + 1) : Math.max(11, zoom - 1);
      if (nextZoom !== zoom) emitViewport(centerLat, centerLng, nextZoom);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [centerLat, centerLng, emitViewport, zoom]);

  // Stylized Indore Ring Road polyline
  const ringRoadPath = useMemo(() => {
    const pts = [
      [22.764, 75.892],
      [22.742, 75.910],
      [22.705, 75.908],
      [22.681, 75.868],
      [22.684, 75.826],
      [22.724, 75.820],
      [22.755, 75.850],
      [22.764, 75.892],
    ].map(([la, ln]) => project(la!, ln!));
    return pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  }, [project]);

  // Indore AB Road / Metro Priority Corridor
  const metroLinePath = useMemo(() => {
    const pts = [
      [22.7568, 75.7924],
      [22.754, 75.838],
      [22.7533, 75.8937],
      [22.7255, 75.8850],
      [22.6926, 75.8676],
      [22.6347, 75.8065],
    ].map(([la, ln]) => project(la!, ln!));
    return pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  }, [project]);

  // Live Web-Mercator raster tile grid covering current viewport (per-tile failure tracking)
  const [failedTileKeys, setFailedTileKeys] = useState<Set<string>>(() => new Set());
  const visibleTiles = useMemo(() => {
    const z = Math.round(zoom);
    const maxTile = 2 ** z;
    const cx = lngToX(centerLng, z);
    const cy = latToY(centerLat, z);
    const leftX = cx - size.width / 2;
    const topY = cy - size.height / 2;
    const startTileX = Math.floor(leftX / TILE_SIZE);
    const endTileX = Math.floor((leftX + size.width) / TILE_SIZE);
    const startTileY = Math.max(0, Math.floor(topY / TILE_SIZE));
    const endTileY = Math.min(maxTile - 1, Math.floor((topY + size.height) / TILE_SIZE));

    const tiles: Array<{ key: string; url: string; left: number; top: number }> = [];
    for (let tx = startTileX; tx <= endTileX; tx++) {
      const wrappedX = ((tx % maxTile) + maxTile) % maxTile;
      for (let ty = startTileY; ty <= endTileY; ty++) {
        tiles.push({
          key: `${z}-${tx}-${ty}`,
          url: DEFAULT_TILE_URL.replace('{z}', String(z))
            .replace('{x}', String(wrappedX))
            .replace('{y}', String(ty)),
          left: tx * TILE_SIZE - leftX,
          top: ty * TILE_SIZE - topY,
        });
      }
    }
    return tiles;
  }, [centerLat, centerLng, size.height, size.width, zoom]);

  const allTilesFailed =
    visibleTiles.length > 0 && visibleTiles.every((t) => failedTileKeys.has(t.key));

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`relative h-full w-full select-none overflow-hidden bg-[#edf0f8] ${
        dragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
    >
      {/* Live raster street tiles (Carto Positron / Ola Maps override), falling back gracefully only if all tiles fail */}
      {!allTilesFailed && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-90">
          {visibleTiles.map((tile) =>
            failedTileKeys.has(tile.key) ? null : (
              <img
                key={tile.key}
                src={tile.url}
                alt=""
                width={TILE_SIZE}
                height={TILE_SIZE}
                draggable={false}
                onError={() =>
                  setFailedTileKeys((prev) => {
                    if (prev.has(tile.key)) return prev;
                    const next = new Set(prev);
                    if (next.size >= 200) {
                      const oldest = next.values().next().value;
                      if (oldest !== undefined) next.delete(oldest);
                    }
                    next.add(tile.key);
                    return next;
                  })
                }
                style={{ left: tile.left, top: tile.top }}
                className="absolute h-[256px] w-[256px] max-w-none"
              />
            ),
          )}
        </div>
      )}

      {/* Offline vector map fallback + subtle Indore Metro corridor overlay */}
      <svg className="pointer-events-none absolute inset-0 h-full w-full">
        {allTilesFailed && (
          <>
            <defs>
              <pattern id="rr-grid" width="48" height="48" patternUnits="userSpaceOnUse">
                <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#e0e3ef" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#rr-grid)" />

            {LAKES.map((lake) => {
              const p = project(lake.lat, lake.lng);
              const p2 = project(lake.lat + lake.ry, lake.lng + lake.rx);
              const rx = Math.max(12, Math.abs(p2.x - p.x));
              const ry = Math.max(8, Math.abs(p2.y - p.y));
              return (
                <ellipse
                  key={lake.name}
                  cx={p.x}
                  cy={p.y}
                  rx={rx}
                  ry={ry}
                  fill="#cce3f0"
                  stroke="#a8cfe5"
                  strokeWidth="1"
                />
              );
            })}

            <path d={ringRoadPath} fill="none" stroke="#ffffff" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            <path d={ringRoadPath} fill="none" stroke="#f5d9a8" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}

        <path d={metroLinePath} fill="none" stroke="#a855f7" strokeWidth="2.5" strokeDasharray="6 6" opacity="0.55" />

        {allTilesFailed &&
          LANDMARK_LABELS.map((l) => {
            const p = project(l.lat, l.lng);
            return (
              <text
                key={l.name}
                x={p.x}
                y={p.y + 4}
                textAnchor="middle"
                className="fill-slate-500/80 text-[11px] font-semibold tracking-wide"
              >
                {l.name}
              </text>
            );
          })}
      </svg>

      {/* H3 Clusters (zoom < 13) */}
      {mode === 'clusters' &&
        clusters.map((cluster) => {
          const p = project(cluster.lat, cluster.lng);
          if (p.x < -80 || p.y < -80 || p.x > size.width + 80 || p.y > size.height + 80) return null;
          return (
            <button
              key={cluster.h3Cell}
              type="button"
              onClick={() => emitViewport(cluster.lat, cluster.lng, Math.max(13, zoom + 2))}
              style={{ left: p.x, top: p.y }}
              className="absolute -translate-x-1/2 -translate-y-1/2 transition-transform hover:scale-110"
              title={`${cluster.count} homes · From ${formatPinPrice(cluster.minRentPaise)}`}
            >
              <div className="flex flex-col items-center rounded-2xl border-2 border-white bg-[#312e81] px-3 py-1.5 text-white shadow-lg">
                <span className="text-xs font-bold leading-none tabular-nums">
                  {cluster.count} homes
                </span>
                <span className="mt-0.5 text-[10px] font-medium text-indigo-100 tabular-nums">
                  from {formatPinPrice(cluster.minRentPaise)}
                </span>
              </div>
            </button>
          );
        })}

      {/* Individual Price Pins (zoom >= 13) */}
      {mode === 'pins' &&
        pins.map((pin) => {
          const p = project(pin.lat, pin.lng);
          if (p.x < -60 || p.y < -60 || p.x > size.width + 60 || p.y > size.height + 60) return null;
          const active = hoveredListingId === pin.id || selectedListingId === pin.id;
          return (
            <button
              key={pin.id}
              type="button"
              onMouseEnter={() => onHoverPin(pin.id)}
              onMouseLeave={() => onHoverPin(null)}
              onClick={() => onSelectPin(pin.id)}
              style={{ left: p.x, top: p.y, zIndex: active ? 30 : 10 }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 transition-all duration-150 ${
                active ? 'scale-110' : 'hover:scale-105'
              }`}
            >
              <div
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold shadow-md tabular-nums ${
                  active
                    ? 'border-amber-600 bg-amber-400 text-slate-950 ring-4 ring-amber-400/30'
                    : 'border-slate-200 bg-white text-slate-900 hover:border-indigo-600'
                }`}
              >
                {pin.instantVisitReady && (
                  <Zap
                    className={`h-3 w-3 ${
                      active ? 'text-slate-900' : 'text-amber-500'
                    }`}
                  />
                )}
                {formatPinPrice(pin.rentMonthlyPaise)}
              </div>
            </button>
          );
        })}

      {/* Top Left Mode Pill */}
      <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
        <div className="rounded-full border border-slate-200 bg-white/95 px-3 py-1 text-[11px] font-semibold text-slate-700 shadow-sm backdrop-blur">
          {mode === 'clusters'
            ? `Area Clusters · Zoom ${zoom} (click cluster or zoom in)`
            : `Price Pins · Zoom ${zoom}`}
        </div>
      </div>

      {/* Bottom Right Controls */}
      <div className="absolute bottom-4 right-4 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => emitViewport(centerLat, centerLng, zoom + 1)}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50"
          aria-label="Zoom in"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => emitViewport(centerLat, centerLng, zoom - 1)}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50"
          aria-label="Zoom out"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => emitViewport(22.7196, 75.8577, 12)}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-indigo-800 shadow-sm hover:bg-indigo-50"
          title="Reset to Indore Overview"
          aria-label="Reset map view"
        >
          <LocateFixed className="h-4 w-4" />
        </button>
      </div>

      {/* Legend */}
      <div className="pointer-events-none absolute bottom-4 left-4 hidden items-center gap-3 rounded-full border border-slate-200 bg-white/90 px-3 py-1 text-[10px] font-medium text-slate-600 shadow-sm sm:flex">
        <span className="inline-flex items-center gap-1">
          <Zap className="h-3 w-3 text-amber-500" />
          Instant Visit Ready
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-4 rounded-full bg-purple-500/60" />
          Metro Line
        </span>
        {!allTilesFailed && (
          <span className="text-[9px] text-slate-400">© OpenStreetMap · © CARTO</span>
        )}
      </div>
    </div>
  );
}
