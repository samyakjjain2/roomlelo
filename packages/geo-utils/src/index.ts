import { gridDisk, latLngToCell } from 'h3-js';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface H3Indices {
  res8Hex: string;
  res9Hex: string;
  res8Int64: string;
  res9Int64: string;
}

/**
 * Computes both H3 Res-8 (~0.74 km² cache bucket) and Res-9 (~0.10 km² dispatch cell)
 * for any property or captain coordinate.
 */
export function computeH3Indices(lat: number, lng: number): H3Indices {
  if (
    !Number.isFinite(lat) || !Number.isFinite(lng) ||
    lat < -90 || lat > 90 || lng < -180 || lng > 180
  ) {
    throw new RangeError(`Invalid coordinates for H3 indexing: lat=${lat}, lng=${lng}`);
  }
  const res8Hex = latLngToCell(lat, lng, 8);
  const res9Hex = latLngToCell(lat, lng, 9);
  return {
    res8Hex,
    res9Hex,
    res8Int64: BigInt.asIntN(64, BigInt('0x' + res8Hex)).toString(),
    res9Int64: BigInt.asIntN(64, BigInt('0x' + res9Hex)).toString(),
  };
}

/**
 * Returns k-ring neighbor cells for Visit Captain dispatch cascade.
 */
export function getDispatchRingCells(lat: number, lng: number, k: number): string[] {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    throw new RangeError(`Invalid coordinates for getDispatchRingCells: (${lat}, ${lng})`);
  }
  if (!Number.isInteger(k) || k < 0 || k > 10) {
    throw new RangeError(`Invalid k-ring radius: ${k}`);
  }
  const origin = latLngToCell(lat, lng, 9);
  return gridDisk(origin, k);
}

/**
 * Haversine distance in meters between two coordinates.
 */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  const clamped = Math.min(1, Math.max(0, Math.sqrt(Math.max(0, h))));
  return Math.round(2 * R * Math.asin(clamped));
}

/**
 * Format integer paise as Indian Rupees (e.g., 1250000 -> "₹12,500").
 */
export function formatInrFromPaise(paise: number, showDecimals = false): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: showDecimals ? 2 : 0,
    minimumFractionDigits: showDecimals ? 2 : 0,
  }).format(rupees);
}

/**
 * Short price pin label for map markers (e.g., 1250000 -> "₹12.5k", 3800000 -> "₹38k").
 */
export function formatPinPrice(paise: number): string {
  const rupees = Math.round(paise / 100);
  if (rupees >= 99950) {
    const lakhs = (rupees / 100000).toFixed(1).replace(/\.0$/, '');
    return `₹${lakhs}L`;
  }
  if (rupees >= 1000) {
    const k = (rupees / 1000).toFixed(1).replace(/\.0$/, '');
    return `₹${k}k`;
  }
  return `₹${rupees}`;
}

export interface IndoreLocalityDef {
  slug: string;
  name: string;
  tag: string;
  pincode: string;
  lat: number;
  lng: number;
}

/**
 * Single shared source of truth for RoomLelo's Indore pilot localities.
 * Used by the homepage, sitemap, locality pages, rent estimator, alerts, wizard, and API.
 * Old Palasia and New Palasia are consolidated under the canonical "Palasia" hub.
 */
export const INDORE_LOCALITIES: ReadonlyArray<IndoreLocalityDef> = [
  { slug: 'vijay-nagar', name: 'Vijay Nagar', tag: 'IT & Corporate Hub', pincode: '452010', lat: 22.7533, lng: 75.8937 },
  { slug: 'palasia', name: 'Palasia', tag: 'Central Indore', pincode: '452001', lat: 22.7255, lng: 75.885 },
  { slug: 'bhawarkua', name: 'Bhawarkua', tag: 'Students & Coaching', pincode: '452001', lat: 22.6926, lng: 75.8676 },
  { slug: 'saket-nagar', name: 'Saket Nagar', tag: 'Quiet Residential', pincode: '452018', lat: 22.7239, lng: 75.8962 },
  { slug: 'scheme-54', name: 'Scheme 54', tag: 'Cafes & Offices', pincode: '452010', lat: 22.7501, lng: 75.8895 },
  { slug: 'scheme-78', name: 'Scheme 78', tag: 'Modern Apartments', pincode: '452010', lat: 22.7623, lng: 75.8992 },
  { slug: 'geeta-bhawan', name: 'Geeta Bhawan', tag: 'Central & Connected', pincode: '452001', lat: 22.7176, lng: 75.8842 },
  { slug: 'sudama-nagar', name: 'Sudama Nagar', tag: 'Family & Budget', pincode: '452009', lat: 22.6989, lng: 75.8292 },
  { slug: 'rajendra-nagar', name: 'Rajendra Nagar', tag: 'Quiet & Affordable', pincode: '452012', lat: 22.6815, lng: 75.8286 },
  { slug: 'super-corridor', name: 'Super Corridor', tag: 'TCS / Infosys Zone', pincode: '452005', lat: 22.7568, lng: 75.7924 },
  { slug: 'rau', name: 'Rau', tag: 'Campus & Ring Road', pincode: '453331', lat: 22.6347, lng: 75.8065 },
];

export const INDORE_LOCALITY_NAMES: Record<string, string> = Object.fromEntries(
  INDORE_LOCALITIES.map((l) => [l.slug, l.name]),
);

export const INDORE_LOCALITY_SLUGS: string[] = INDORE_LOCALITIES.map((l) => l.slug);

export function normalizeLocalityHubName(locality: string): string {
  const cleaned = locality.trim().replace(/\s+/g, ' ');
  const lower = cleaned.toLowerCase();
  if (!lower) return '';
  if (lower.includes('palasia')) return 'Palasia';
  const known = INDORE_LOCALITIES.find((l) => l.name.toLowerCase() === lower);
  if (known) return known.name;
  return cleaned
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}
