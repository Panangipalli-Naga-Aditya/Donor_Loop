import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import type { LiveLocationItem, SafeUser } from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';

function tsToIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

export interface LiveGeoCoords {
  lat: number;
  lng: number;
  accuracy?: number;
  heading?: number | null;
  speed?: number | null;
}

export function computeHaversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function buildGoogleMapsPinUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function buildGoogleMapsLiveRouteUrl(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
  travelMode: 'driving' | 'two-wheeler' | 'walking' | 'transit' = 'driving',
): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${origin.lat.toFixed(6)},${origin.lng.toFixed(6)}&destination=${destination.lat.toFixed(6)},${destination.lng.toFixed(6)}&travelmode=${travelMode}`;
}

export function buildLiveGoogleMapsLinks(params: {
  donorCoords?: { lat: number; lng: number } | null;
  requesterCoords?: { lat: number; lng: number } | null;
  fallbackDestinationText?: string;
}): {
  donorPinUrl: string | null;
  requesterPinUrl: string | null;
  routeUrl: string;
} {
  const donorPinUrl =
    params.donorCoords && Number.isFinite(params.donorCoords.lat) && Number.isFinite(params.donorCoords.lng)
      ? buildGoogleMapsPinUrl(params.donorCoords.lat, params.donorCoords.lng)
      : null;
  const requesterPinUrl =
    params.requesterCoords &&
    Number.isFinite(params.requesterCoords.lat) &&
    Number.isFinite(params.requesterCoords.lng)
      ? buildGoogleMapsPinUrl(params.requesterCoords.lat, params.requesterCoords.lng)
      : null;

  let routeUrl = 'https://www.google.com/maps';
  if (params.donorCoords && params.requesterCoords) {
    routeUrl = buildGoogleMapsLiveRouteUrl(params.donorCoords, params.requesterCoords, 'driving');
  } else if (requesterPinUrl) {
    routeUrl = requesterPinUrl;
  } else if (donorPinUrl) {
    routeUrl = donorPinUrl;
  } else if (params.fallbackDestinationText?.trim()) {
    routeUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      params.fallbackDestinationText.trim(),
    )}`;
  }

  return { donorPinUrl, requesterPinUrl, routeUrl };
}

function sanitizeNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Publishes the signed-in requester's or accepted donor's live GPS coordinates
 * under /requests/{requestId}/live_locations/{userId}.
 */
export async function publishLiveLocation(
  requestId: string,
  user: SafeUser,
  role: 'donor' | 'requester',
  coords: LiveGeoCoords,
  isSharing = true,
): Promise<void> {
  const path = `requests/${requestId}/live_locations/${user.id}`;
  const lat = sanitizeNumber(coords.lat, -90, 90, 0);
  const lng = sanitizeNumber(coords.lng, -180, 180, 0);
  const accuracy = sanitizeNumber(coords.accuracy ?? 0, 0, 50000, 0);
  const heading =
    typeof coords.heading === 'number' && Number.isFinite(coords.heading)
      ? sanitizeNumber(coords.heading, -1, 360, -1)
      : -1;
  const speed =
    typeof coords.speed === 'number' && Number.isFinite(coords.speed)
      ? sanitizeNumber(coords.speed, 0, 200, 0)
      : 0;

  try {
    await setDoc(doc(db, 'requests', requestId, 'live_locations', user.id), {
      userId: user.id,
      requestId,
      role,
      displayName: (user.fullName || (role === 'donor' ? 'Donor' : 'Requester')).trim().slice(0, 100),
      lat,
      lng,
      accuracy,
      heading,
      speed,
      isSharing: Boolean(isSharing),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Marks the current user's live location sharing as paused (revocable consent).
 */
export async function stopLiveLocation(
  requestId: string,
  userId: string,
): Promise<void> {
  const path = `requests/${requestId}/live_locations/${userId}`;
  try {
    await updateDoc(doc(db, 'requests', requestId, 'live_locations', userId), {
      isSharing: false,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal if doc does not exist yet
    void path;
  }
}

/**
 * Subscribes in real time to shared live GPS pins for a blood request.
 * Firestore rules restrict read access strictly to the requester, accepted donor(s), and admin.
 */
export function subscribeToLiveLocations(
  requestId: string,
  onLocations: (locations: LiveLocationItem[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, 'requests', requestId, 'live_locations'), limit(20));
  return onSnapshot(
    q,
    (snap) => {
      const items: LiveLocationItem[] = snap.docs
        .map((d) => {
          const raw = d.data();
          return {
            userId: String(raw.userId || d.id),
            requestId: String(raw.requestId || requestId),
            role: (raw.role === 'donor' ? 'donor' : 'requester') as 'donor' | 'requester',
            displayName: String(raw.displayName || 'Participant'),
            lat: Number(raw.lat || 0),
            lng: Number(raw.lng || 0),
            accuracy: Number(raw.accuracy || 0),
            heading: Number(raw.heading ?? -1),
            speed: Number(raw.speed || 0),
            isSharing: Boolean(raw.isSharing),
            updatedAt: tsToIso(raw.updatedAt),
          };
        })
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onLocations(items);
    },
    (err) => {
      onError?.(err);
    },
  );
}
