/**
 * Accurate geographic distance & Egypt boundary helpers for B.souHooLA.
 * Service availability circle on Client Home: 40 km diameter (20 km radius around client).
 * Order dispatch radius: 40 km around client, strictly inside the Arab Republic of Egypt.
 */
import { EGYPT_LOCATIONS } from './locations';

export const SERVICE_DIAMETER_KM = 40;
export const SERVICE_RADIUS_KM = SERVICE_DIAMETER_KM / 2; // 20 km exact radius for home lighting
export const ORDER_DISPATCH_RADIUS_KM = 40; // 40 km dispatch radius around client for order routing

// Geographic bounding box covering all 27 governorates of Egypt
export const EGYPT_BOUNDS = {
  minLat: 21.8,
  maxLat: 31.85,
  minLng: 24.6,
  maxLng: 37.1,
} as const;

export const OUTSIDE_EGYPT_ERROR_AR =
  'عذراً، تطبيق بسهولة يعمل حالياً داخل حدود جمهورية مصر العربية فقط.';

export interface GeoCoords {
  lat: number;
  lng: number;
}

export function isValidCoords(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  // Reject unset 0,0 sentinel coordinates
  if (lat === 0 && lng === 0) return false;
  return true;
}

export function isInsideEgypt(lat: unknown, lng: unknown): boolean {
  if (!isValidCoords(lat, lng)) return false;
  const nLat = lat as number;
  const nLng = lng as number;
  return (
    nLat >= EGYPT_BOUNDS.minLat &&
    nLat <= EGYPT_BOUNDS.maxLat &&
    nLng >= EGYPT_BOUNDS.minLng &&
    nLng <= EGYPT_BOUNDS.maxLng
  );
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in kilometers between two GPS points.
 */
export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const EARTH_RADIUS_KM = 6371.0088;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * Detect nearest Egyptian governorate/city/district from phone GPS coordinates without external maps.
 */
export function detectNearestEgyptGovernorate(
  lat: number,
  lng: number,
): { governorate: string; city: string; district: string } | null {
  if (!isInsideEgypt(lat, lng)) return null;
  let best = EGYPT_LOCATIONS[0];
  let bestDist = Infinity;
  for (const gov of EGYPT_LOCATIONS) {
    const d = calculateDistanceKm(lat, lng, gov.lat, gov.lng);
    if (d < bestDist) {
      bestDist = d;
      best = gov;
    }
  }
  const defaultCity = best.cities[0];
  return {
    governorate: best.name,
    city: defaultCity?.name || best.name,
    district: defaultCity?.districts[0] || defaultCity?.name || best.name,
  };
}

export function formatDistanceKmAr(distanceKm: number): string {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return '';
  if (distanceKm < 0.1) return 'أقل من 100 متر';
  if (distanceKm < 1) return `${Math.round(distanceKm * 1000)} متر`;
  return `${distanceKm.toFixed(1)} كم`;
}
