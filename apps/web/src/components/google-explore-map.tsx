'use client';

import { useEffect, useRef, useState } from 'react';
import { LocateFixed, Minus, Plus, Zap } from 'lucide-react';
import type { MapClusterItem, MapPinItem } from '@roomrenter/contracts';
import { formatPinPrice } from '@roomrenter/geo-utils';
import type { MapViewport } from './interactive-map';

interface GoogleMapsLatLng {
  lat: () => number;
  lng: () => number;
}

interface GoogleMapsBounds {
  getSouthWest: () => GoogleMapsLatLng;
  getNorthEast: () => GoogleMapsLatLng;
}

interface GoogleMapsPoint {
  x: number;
  y: number;
}

interface GoogleMapsProjection {
  fromLatLngToDivPixel: (latLng: GoogleMapsLatLng) => GoogleMapsPoint | null;
}

interface GoogleMapsOverlayInstance {
  setMap: (map: GoogleMapsInstance | null) => void;
  getPanes: () => { overlayMouseTarget?: HTMLElement } | null;
  getProjection: () => GoogleMapsProjection | null;
  onAdd?: () => void;
  draw?: () => void;
  onRemove?: () => void;
}

interface GoogleMapsInstance {
  getCenter: () => GoogleMapsLatLng | undefined;
  getZoom: () => number | undefined;
  getBounds: () => GoogleMapsBounds | undefined;
  setCenter: (center: { lat: number; lng: number }) => void;
  setZoom: (zoom: number) => void;
  addListener: (event: string, handler: () => void) => { remove: () => void };
  panBy?: (x: number, y: number) => void;
}

interface GoogleMapsApi {
  Map: new (
    el: HTMLElement,
    opts: {
      center: { lat: number; lng: number };
      zoom: number;
      minZoom?: number;
      maxZoom?: number;
      disableDefaultUI?: boolean;
      gestureHandling?: string;
      clickableIcons?: boolean;
      styles?: Array<Record<string, unknown>>;
    },
  ) => GoogleMapsInstance;
  LatLng: new (lat: number, lng: number) => GoogleMapsLatLng;
  Polyline: new (opts: Record<string, unknown>) => { setMap: (map: GoogleMapsInstance | null) => void };
  OverlayView: new () => GoogleMapsOverlayInstance;
  event?: { clearInstanceListeners?: (instance: unknown) => void };
}

declare global {
  interface Window {
    google?: { maps?: GoogleMapsApi };
    __roomleloGmapsReady?: () => void;
    gm_authFailure?: () => void;
  }
}

let gmapsLoadPromise: Promise<GoogleMapsApi> | null = null;
let gmapsAuthFailed = false;

const INDORE_METRO_PATH = [
  { lat: 22.7568, lng: 75.7924 },
  { lat: 22.754, lng: 75.838 },
  { lat: 22.7533, lng: 75.8937 },
  { lat: 22.7255, lng: 75.885 },
  { lat: 22.6926, lng: 75.8676 },
  { lat: 22.6347, lng: 75.8065 },
];

// Clean architectural map style keeping street names readable while letting indigo/amber pins pop
const ROOMLELO_MAP_STYLE = [
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#cfe4f2' }] },
  { featureType: 'landscape.man_made', elementType: 'geometry', stylers: [{ color: '#f2f4fa' }] },
];

function loadGoogleMapsScript(apiKey: string): Promise<GoogleMapsApi> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No window'));
  }
  if (gmapsAuthFailed) {
    return Promise.reject(new Error('Google Maps auth failed'));
  }
  if (window.google?.maps?.Map && window.google?.maps?.OverlayView) {
    return Promise.resolve(window.google.maps);
  }
  if (gmapsLoadPromise) return gmapsLoadPromise;

  gmapsLoadPromise = new Promise<GoogleMapsApi>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      const timedOutScript = document.querySelector<HTMLScriptElement>('script[data-roomlelo-gmaps="true"]');
      if (timedOutScript) timedOutScript.dataset.loadFailed = 'true';
      gmapsLoadPromise = null;
      reject(new Error('Google Maps script timed out'));
    }, 10_000);

    window.__roomleloGmapsReady = () => {
      window.clearTimeout(timeout);
      if (window.google?.maps?.Map && window.google?.maps?.OverlayView) {
        resolve(window.google.maps);
      } else {
        gmapsLoadPromise = null;
        reject(new Error('Google Maps API unavailable'));
      }
    };

    const existing = document.querySelector<HTMLScriptElement>('script[data-roomlelo-gmaps="true"]');
    if (existing) {
      if (existing.dataset.loadFailed === 'true') {
        existing.remove();
      } else if (window.google?.maps?.Map && window.google?.maps?.OverlayView) {
        window.clearTimeout(timeout);
        resolve(window.google.maps);
        return;
      } else {
        existing.addEventListener('load', () => {
          window.clearTimeout(timeout);
          if (window.google?.maps?.Map && window.google?.maps?.OverlayView) {
            resolve(window.google.maps);
          } else {
            existing.dataset.loadFailed = 'true';
            gmapsLoadPromise = null;
            reject(new Error('Google Maps API unavailable'));
          }
        });
        existing.addEventListener('error', () => {
          existing.dataset.loadFailed = 'true';
          window.clearTimeout(timeout);
          gmapsLoadPromise = null;
          reject(new Error('Google Maps script failed to load'));
        });
        return;
      }
    }

    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly&callback=__roomleloGmapsReady`;
    script.async = true;
    script.defer = true;
    script.dataset.roomleloGmaps = 'true';
    script.onerror = () => {
      script.dataset.loadFailed = 'true';
      window.clearTimeout(timeout);
      gmapsLoadPromise = null;
      reject(new Error('Google Maps script blocked or unreachable'));
    };
    document.head.appendChild(script);
  });

  return gmapsLoadPromise;
}

interface GoogleExploreMapProps {
  apiKey: string;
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
  onFallback: () => void;
}

export function GoogleExploreMap({
  apiKey,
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
  onFallback,
}: GoogleExploreMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<GoogleMapsInstance | null>(null);
  const apiRef = useRef<GoogleMapsApi | null>(null);
  const overlaysRef = useRef<GoogleMapsOverlayInstance[]>([]);
  const pinButtonsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const lastEmittedRef = useRef<{ lat: number; lng: number; zoom: number } | null>(null);
  const callbacksRef = useRef({ onViewportChange, onHoverPin, onSelectPin, onFallback });
  const [mapReady, setMapReady] = useState(false);

  callbacksRef.current = { onViewportChange, onHoverPin, onSelectPin, onFallback };

  // Initialize Google Map once
  useEffect(() => {
    let cancelled = false;
    let idleListener: { remove: () => void } | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let metroLine: { setMap: (map: GoogleMapsInstance | null) => void } | null = null;

    const prevAuthFailure = window.gm_authFailure;
    window.gm_authFailure = () => {
      gmapsAuthFailed = true;
      prevAuthFailure?.();
      callbacksRef.current.onFallback();
    };

    void loadGoogleMapsScript(apiKey)
      .then((gmaps) => {
        if (cancelled || !containerRef.current) return;
        apiRef.current = gmaps;

        const map = new gmaps.Map(containerRef.current, {
          center: { lat: centerLat, lng: centerLng },
          zoom,
          minZoom: 11,
          maxZoom: 18,
          disableDefaultUI: true,
          gestureHandling: 'greedy',
          clickableIcons: false,
          styles: ROOMLELO_MAP_STYLE,
        });
        mapRef.current = map;

        // Trigger Google Maps resize when container toggles from display:none (0x0) on mobile List -> Map
        if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
          resizeObserver = new ResizeObserver((entries) => {
            const rect = entries[0]?.contentRect;
            if (rect && rect.width > 0 && rect.height > 0 && mapRef.current) {
              mapRef.current.panBy?.(0, 0);
              const ev = (gmaps as unknown as { event?: { trigger?: (inst: unknown, name: string) => void } }).event;
              ev?.trigger?.(mapRef.current, 'resize');
            }
          });
          resizeObserver.observe(containerRef.current);
        }

        // Subtle Indore Metro corridor reference line
        metroLine = new gmaps.Polyline({
          path: INDORE_METRO_PATH,
          geodesic: true,
          strokeOpacity: 0,
          icons: [
            {
              icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.55, strokeColor: '#a855f7', scale: 3 },
              offset: '0',
              repeat: '14px',
            },
          ],
        });
        metroLine.setMap(map);

        idleListener = map.addListener('idle', () => {
          const c = map.getCenter();
          const b = map.getBounds();
          const z = map.getZoom();
          if (!c || !b || typeof z !== 'number') return;
          const sw = b.getSouthWest();
          const ne = b.getNorthEast();
          const roundedZ = Math.min(18, Math.max(11, Math.round(z)));
          lastEmittedRef.current = { lat: c.lat(), lng: c.lng(), zoom: roundedZ };
          callbacksRef.current.onViewportChange({
            centerLat: c.lat(),
            centerLng: c.lng(),
            zoom: roundedZ,
            bbox: {
              swLng: sw.lng(),
              swLat: sw.lat(),
              neLng: ne.lng(),
              neLat: ne.lat(),
            },
          });
        });

        setMapReady(true);
      })
      .catch(() => {
        if (!cancelled) callbacksRef.current.onFallback();
      });

    return () => {
      cancelled = true;
      window.gm_authFailure = prevAuthFailure;
      idleListener?.remove();
      resizeObserver?.disconnect();
      metroLine?.setMap(null);
      for (const ov of overlaysRef.current) ov.setMap(null);
      overlaysRef.current = [];
      if (mapRef.current) {
        apiRef.current?.event?.clearInstanceListeners?.(mapRef.current);
        mapRef.current = null;
      }
      setMapReady(false);
    };
  }, [apiKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync external viewport updates (locality chip click, reset button)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const prev = lastEmittedRef.current;
    if (
      prev &&
      Math.abs(prev.lat - centerLat) < 0.0001 &&
      Math.abs(prev.lng - centerLng) < 0.0001 &&
      prev.zoom === zoom
    ) {
      return;
    }
    map.setCenter({ lat: centerLat, lng: centerLng });
    map.setZoom(zoom);
  }, [centerLat, centerLng, mapReady, zoom]);

  // Render KamraLelo HTML cluster pills and price pins as Google Maps OverlayViews
  useEffect(() => {
    const map = mapRef.current;
    const gmaps = apiRef.current;
    if (!map || !gmaps || !mapReady) return;

    for (const ov of overlaysRef.current) ov.setMap(null);
    overlaysRef.current = [];
    pinButtonsRef.current.clear();

    const createHtmlOverlay = (
      lat: number,
      lng: number,
      buildButton: () => HTMLButtonElement,
      zIndex: number,
    ) => {
      const overlay = new gmaps.OverlayView();
      let el: HTMLButtonElement | null = null;

      overlay.onAdd = () => {
        el = buildButton();
        el.style.position = 'absolute';
        el.style.transform = 'translate(-50%, -50%)';
        el.style.zIndex = String(zIndex);
        overlay.getPanes()?.overlayMouseTarget?.appendChild(el);
      };

      overlay.draw = () => {
        if (!el) return;
        const pt = overlay.getProjection()?.fromLatLngToDivPixel(new gmaps.LatLng(lat, lng));
        if (!pt) return;
        el.style.left = `${pt.x}px`;
        el.style.top = `${pt.y}px`;
      };

      overlay.onRemove = () => {
        el?.remove();
        el = null;
      };

      overlay.setMap(map);
      overlaysRef.current.push(overlay);
    };

    if (mode === 'clusters') {
      for (const cluster of clusters) {
        createHtmlOverlay(
          cluster.lat,
          cluster.lng,
          () => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.title = `${cluster.count} homes · From ${formatPinPrice(cluster.minRentPaise)}`;
            btn.className =
              'flex flex-col items-center rounded-2xl border-2 border-white bg-[#312e81] px-3 py-1.5 text-white shadow-lg transition-transform hover:scale-110 cursor-pointer';

            const countSpan = document.createElement('span');
            countSpan.className = 'text-xs font-bold leading-none tabular-nums';
            countSpan.textContent = `${cluster.count} homes`;

            const priceSpan = document.createElement('span');
            priceSpan.className = 'mt-0.5 text-[10px] font-medium text-indigo-100 tabular-nums';
            priceSpan.textContent = `from ${formatPinPrice(cluster.minRentPaise)}`;

            btn.appendChild(countSpan);
            btn.appendChild(priceSpan);
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              map.setCenter({ lat: cluster.lat, lng: cluster.lng });
              map.setZoom(Math.max(13, (map.getZoom() ?? zoom) + 2));
            });
            return btn;
          },
          20,
        );
      }
    } else {
      for (const pin of pins) {
        const active = hoveredListingId === pin.id || selectedListingId === pin.id;
        createHtmlOverlay(
          pin.lat,
          pin.lng,
          () => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = active
              ? 'inline-flex items-center gap-1 rounded-full border border-amber-600 bg-amber-400 px-2.5 py-1 text-xs font-bold text-slate-950 shadow-md ring-4 ring-amber-400/30 tabular-nums cursor-pointer'
              : 'inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 shadow-md hover:border-[#312e81] tabular-nums cursor-pointer';

            if (pin.instantVisitReady) {
              const bolt = document.createElement('span');
              bolt.setAttribute('aria-hidden', 'true');
              bolt.textContent = '⚡';
              bolt.className = 'text-[10px]';
              btn.appendChild(bolt);
            }

            const label = document.createElement('span');
            label.textContent = formatPinPrice(pin.rentMonthlyPaise);
            btn.appendChild(label);

            btn.addEventListener('mouseenter', () => callbacksRef.current.onHoverPin(pin.id));
            btn.addEventListener('mouseleave', () => callbacksRef.current.onHoverPin(null));
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              callbacksRef.current.onSelectPin(pin.id);
            });
            pinButtonsRef.current.set(pin.id, btn);
            return btn;
          },
          active ? 40 : 15,
        );
      }
    }

    return () => {
      for (const ov of overlaysRef.current) ov.setMap(null);
      overlaysRef.current = [];
      pinButtonsRef.current.clear();
    };
  }, [clusters, mapReady, mode, pins, zoom]);

  // Update pin active highlight in-place without tearing down & recreating DOM overlays on hover
  useEffect(() => {
    for (const [id, btn] of pinButtonsRef.current.entries()) {
      const active = hoveredListingId === id || selectedListingId === id;
      btn.className = active
        ? 'inline-flex items-center gap-1 rounded-full border border-amber-600 bg-amber-400 px-2.5 py-1 text-xs font-bold text-slate-950 shadow-md ring-4 ring-amber-400/30 tabular-nums cursor-pointer'
        : 'inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 shadow-md hover:border-[#312e81] tabular-nums cursor-pointer';
      btn.style.zIndex = active ? '40' : '15';
    }
  }, [hoveredListingId, selectedListingId]);

  function adjustZoom(delta: number) {
    const map = mapRef.current;
    if (!map) return;
    const next = Math.min(18, Math.max(11, Math.round((map.getZoom() ?? zoom) + delta)));
    map.setZoom(next);
  }

  function resetIndore() {
    const map = mapRef.current;
    if (!map) return;
    map.setCenter({ lat: 22.7196, lng: 75.8577 });
    map.setZoom(12);
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#edf0f8]">
      <div ref={containerRef} className="h-full w-full" aria-label="Google Map of Indore listings" />

      {!mapReady && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#edf0f8]/80 text-xs font-semibold text-slate-700">
          Loading Google Maps...
        </div>
      )}

      {/* Top Left Mode Pill */}
      <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
        <div className="rounded-full border border-slate-200 bg-white/95 px-3 py-1 text-[11px] font-semibold text-slate-700 shadow-sm backdrop-blur">
          {mode === 'clusters'
            ? `Google Maps · Area Clusters · Zoom ${zoom}`
            : `Google Maps · Price Pins · Zoom ${zoom}`}
        </div>
      </div>

      {/* Bottom Right Controls */}
      <div className="absolute bottom-6 right-4 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => adjustZoom(1)}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50"
          aria-label="Zoom in"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => adjustZoom(-1)}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50"
          aria-label="Zoom out"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={resetIndore}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#1e1b4b] shadow-sm hover:bg-[#eef2ff]"
          title="Reset to Indore Overview"
          aria-label="Reset map view"
        >
          <LocateFixed className="h-4 w-4" />
        </button>
      </div>

      {/* Legend */}
      <div className="pointer-events-none absolute bottom-6 left-4 hidden items-center gap-3 rounded-full border border-slate-200 bg-white/90 px-3 py-1 text-[10px] font-medium text-slate-600 shadow-sm sm:flex">
        <span className="inline-flex items-center gap-1">
          <Zap className="h-3 w-3 text-amber-500" />
          Instant Visit Ready
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-4 rounded-full bg-purple-500/60" />
          Metro Line
        </span>
      </div>
    </div>
  );
}
