export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface DetectedLocation {
  lat: number;
  lng: number;
  accuracy?: number;
  formattedAddress: string;
  city: string;
  area: string;
  state: string;
  detectedAt: string;
}

const PENDING_LOC_KEY = 'donorloop_pending_reg_loc';
const USER_LOC_PREFIX = 'donorloop_exact_loc_';
const COORD_TAG_RE = /\s*\[(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\]\s*$/;

export function isValidLatLng(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Encodes exact GPS coordinates cleanly at the end of an address string so they persist
 * across devices inside existing Firestore address/hospitalLocation fields without schema breaks.
 */
export function formatLocationWithCoords(
  cleanAddress: string,
  lat?: number | null,
  lng?: number | null,
  maxLen = 240,
): string {
  const base = parseLocationTag(cleanAddress).cleanAddress.trim();
  if (typeof lat !== 'number' || typeof lng !== 'number' || !isValidLatLng(lat, lng)) {
    return base.slice(0, maxLen);
  }
  const tag = ` [${lat.toFixed(5)},${lng.toFixed(5)}]`;
  const maxBaseLen = Math.max(2, maxLen - tag.length);
  const trimmedBase = base.length > maxBaseLen ? base.slice(0, maxBaseLen).trim() : base;
  return `${trimmedBase || 'Pinned Location'}${tag}`;
}

export function parseLocationTag(raw?: string | null): {
  cleanAddress: string;
  coords: LatLngPoint | null;
} {
  if (!raw) return { cleanAddress: '', coords: null };
  const match = raw.match(COORD_TAG_RE);
  if (!match) return { cleanAddress: raw.trim(), coords: null };
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!isValidLatLng(lat, lng)) {
    return { cleanAddress: raw.replace(COORD_TAG_RE, '').trim(), coords: null };
  }
  return {
    cleanAddress: raw.replace(COORD_TAG_RE, '').trim(),
    coords: { lat, lng },
  };
}

export function savePendingAuthLocation(loc: DetectedLocation): void {
  try {
    window.sessionStorage.setItem(PENDING_LOC_KEY, JSON.stringify(loc));
  } catch {
    // ignore storage errors
  }
}

export function getPendingAuthLocation(): DetectedLocation | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_LOC_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DetectedLocation;
    if (isValidLatLng(parsed?.lat, parsed?.lng)) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function clearPendingAuthLocation(): void {
  try {
    window.sessionStorage.removeItem(PENDING_LOC_KEY);
  } catch {
    // ignore storage errors
  }
}

export function saveUserExactLocation(uid: string, loc: DetectedLocation): void {
  try {
    window.localStorage.setItem(`${USER_LOC_PREFIX}${uid}`, JSON.stringify(loc));
  } catch {
    // ignore storage errors
  }
}

export function getUserExactLocation(uid: string): DetectedLocation | null {
  try {
    const raw = window.localStorage.getItem(`${USER_LOC_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DetectedLocation;
    if (isValidLatLng(parsed?.lat, parsed?.lng)) return parsed;
    return null;
  } catch {
    return null;
  }
}

export async function detectExactLocation(): Promise<DetectedLocation> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('Location detection is not supported in this browser.');
  }

  const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      resolve,
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            new Error(
              'Location access was denied. Please allow location permission in your browser settings and try again.',
            ),
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          reject(new Error('Your device could not determine its exact position right now.'));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error('Location detection timed out. Please try again.'));
        } else {
          reject(new Error(err.message || 'Could not access your exact location.'));
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });

  const lat = Number(pos.coords.latitude.toFixed(6));
  const lng = Number(pos.coords.longitude.toFixed(6));
  const accuracy = Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : undefined;
  const fallbackAddress = `GPS Location (${lat.toFixed(5)}, ${lng.toFixed(5)})`;

  try {
    const res = await fetch(
      `/api/reverse-geocode?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`,
    );
    if (res.status === 429) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    } else if (res.ok) {
      const data = (await res.json()) as {
        formattedAddress?: string;
        city?: string;
        area?: string;
        state?: string;
        quotaExceeded?: boolean;
      };
      if (data.quotaExceeded) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      if (data.formattedAddress) {
        return {
          lat,
          lng,
          accuracy,
          formattedAddress: data.formattedAddress,
          city: data.city || '',
          area: data.area || '',
          state: data.state || '',
          detectedAt: new Date().toISOString(),
        };
      }
    }
  } catch {
    // Graceful fallback: keep exact GPS coordinates even if reverse-geocode proxy is unavailable
  }

  return {
    lat,
    lng,
    accuracy,
    formattedAddress: fallbackAddress,
    city: '',
    area: '',
    state: '',
    detectedAt: new Date().toISOString(),
  };
}
