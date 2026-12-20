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
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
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
  const rupees = paise / 100;
  if (rupees >= 100000) {
    return `₹${(rupees / 100000).toFixed(rupees % 100000 === 0 ? 0 : 1)}L`;
  }
  if (rupees >= 1000) {
    const k = rupees / 1000;
    return `₹${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `₹${Math.round(rupees)}`;
}
