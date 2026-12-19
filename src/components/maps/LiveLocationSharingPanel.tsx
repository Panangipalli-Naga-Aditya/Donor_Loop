import { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Copy,
  Check,
  Crosshair,
  ExternalLink,
  FileDown,
  Loader2,
  Navigation,
  Radio,
  Square,
} from 'lucide-react';
import { formatRelativeTime } from '../../lib/compatibility';
import {
  buildLiveGoogleMapsLinks,
  computeHaversineKm,
  publishLiveLocation,
  stopLiveLocation,
  subscribeToLiveLocations,
} from '../../lib/liveLocationService';
import type {
  BloodRequestItem,
  DonorResponseItem,
  LiveLocationItem,
  SafeUser,
} from '../../types';

interface LiveLocationSharingPanelProps {
  request: BloodRequestItem;
  user: SafeUser;
  myRole: 'donor' | 'requester';
  acceptedResponses: DonorResponseItem[];
  onDownloadPDF: (liveLocations: LiveLocationItem[]) => Promise<void>;
  downloadingPdf?: boolean;
  onLocationsChange?: (locations: LiveLocationItem[]) => void;
}

interface PolylineLike {
  setMap: (map: unknown | null) => void;
  setOptions: (opts: { strokeColor?: string; strokeOpacity?: number; strokeWeight?: number }) => void;
}

type RoutesLibLike = {
  Route?: {
    computeRoutes: (req: Record<string, unknown>) => Promise<{
      routes?: Array<{
        distanceMeters?: number;
        durationMillis?: number;
        viewport?: unknown;
        createPolylines: () => PolylineLike[];
      }>;
    }>;
  };
};

function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  const totalMins = Math.round(ms / 60000);
  if (totalMins < 60) return `${Math.max(1, totalMins)} min`;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

function LiveRouteOverlay({
  donorPos,
  requesterPos,
  donorLabel,
  requesterLabel,
  onEta,
}: {
  donorPos: { lat: number; lng: number } | null;
  requesterPos: { lat: number; lng: number } | null;
  donorLabel: string;
  requesterLabel: string;
  onEta: (eta: { distanceText: string; durationText: string } | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes') as unknown as RoutesLibLike | null;
  const polylinesRef = useRef<PolylineLike[]>([]);
  const lastRouteAtRef = useRef<number>(0);
  const lastCoordsRef = useRef<{
    d?: { lat: number; lng: number };
    r?: { lat: number; lng: number };
  }>({});
  const fittedRef = useRef<boolean>(false);

  // Fit bounds when pins first appear
  useEffect(() => {
    if (!map || fittedRef.current) return;
    if (donorPos && requesterPos) {
      const swLat = Math.min(donorPos.lat, requesterPos.lat);
      const swLng = Math.min(donorPos.lng, requesterPos.lng);
      const neLat = Math.max(donorPos.lat, requesterPos.lat);
      const neLng = Math.max(donorPos.lng, requesterPos.lng);
      map.fitBounds(
        { south: swLat, west: swLng, north: neLat, east: neLng },
        56,
      );
      fittedRef.current = true;
    } else if (donorPos || requesterPos) {
      map.panTo(donorPos || requesterPos!);
      map.setZoom(14);
      fittedRef.current = true;
    }
  }, [map, donorPos, requesterPos]);

  // Throttled Route.computeRoutes() so moving GPS pins don't exhaust quota
  useEffect(() => {
    if (!map || !routesLib?.Route?.computeRoutes || !donorPos || !requesterPos) {
      return;
    }
    const now = Date.now();
    const prev = lastCoordsRef.current;
    const movedDonor = prev.d ? computeHaversineKm(prev.d, donorPos) * 1000 : Infinity;
    const movedReq = prev.r ? computeHaversineKm(prev.r, requesterPos) * 1000 : Infinity;
    if (now - lastRouteAtRef.current < 25000 && movedDonor < 80 && movedReq < 80) {
      return;
    }

    lastRouteAtRef.current = now;
    lastCoordsRef.current = { d: donorPos, r: requesterPos };

    let cancelled = false;
    routesLib.Route.computeRoutes({
      origin: donorPos,
      destination: requesterPos,
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis'],
    })
      .then((res) => {
        if (cancelled) return;
        const route = res?.routes?.[0];
        if (!route) return;
        polylinesRef.current.forEach((p) => p.setMap(null));
        const polys = route.createPolylines();
        polys.forEach((p) => {
          p.setOptions({ strokeColor: '#16A34A', strokeOpacity: 0.9, strokeWeight: 5 });
          p.setMap(map);
        });
        polylinesRef.current = polys;
        const meters = route.distanceMeters ?? 0;
        const ms = route.durationMillis ?? 0;
        onEta({
          distanceText: meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`,
          durationText: formatDurationMs(ms),
        });
      })
      .catch((err) => {
        const msg = String(err instanceof Error ? err.message : err || '');
        if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('quota')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, donorPos, requesterPos, onEta]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return (
    <>
      {donorPos && (
        <AdvancedMarker position={donorPos} title={donorLabel}>
          <div className="flex flex-col items-center">
            <div className="mb-1 max-w-[140px] truncate rounded-md border border-white/60 bg-[#16A34A] px-2 py-0.5 text-[10px] font-bold text-white shadow-md">
              Donor · {donorLabel}
            </div>
            <div className="h-4 w-4 rounded-full border-2 border-white bg-[#16A34A] shadow-lg" />
          </div>
        </AdvancedMarker>
      )}
      {requesterPos && (
        <AdvancedMarker position={requesterPos} title={requesterLabel}>
          <div className="flex flex-col items-center">
            <div className="mb-1 max-w-[140px] truncate rounded-md border border-white/60 bg-[#D7193F] px-2 py-0.5 text-[10px] font-bold text-white shadow-md">
              Hospital · {requesterLabel}
            </div>
            <div className="h-4 w-4 rounded-full border-2 border-white bg-[#D7193F] shadow-lg" />
          </div>
        </AdvancedMarker>
      )}
    </>
  );
}

export function LiveLocationSharingPanel({
  request,
  user,
  myRole,
  acceptedResponses,
  onDownloadPDF,
  downloadingPdf = false,
  onLocationsChange,
}: LiveLocationSharingPanelProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const [liveLocations, setLiveLocations] = useState<LiveLocationItem[]>([]);
  const [isSharing, setIsSharing] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [eta, setEta] = useState<{ distanceText: string; durationText: string } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [starting, setStarting] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const lastPushAtRef = useRef<number>(0);
  const lastPushCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const onLocationsChangeRef = useRef(onLocationsChange);
  useEffect(() => {
    onLocationsChangeRef.current = onLocationsChange;
  });

  // Real-time Firestore listener for shared live GPS pins
  useEffect(() => {
    if (request.isDemo) return;
    const unsub = subscribeToLiveLocations(
      request.id,
      (items) => {
        setLiveLocations(items);
        onLocationsChangeRef.current?.(items);
      },
      (err) => {
        setGpsError(err.message || 'Unable to sync live locations right now.');
      },
    );
    return () => unsub();
  }, [request.id, request.isDemo]);

  // Clean up watchPosition on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  const pushCoordsThrottled = async (pos: GeolocationPosition, force = false) => {
    const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    const now = Date.now();
    const movedMeters = lastPushCoordsRef.current
      ? computeHaversineKm(lastPushCoordsRef.current, next) * 1000
      : Infinity;

    if (!force && now - lastPushAtRef.current < 4000 && movedMeters < 15) {
      return;
    }

    lastPushAtRef.current = now;
    lastPushCoordsRef.current = next;

    if (request.isDemo) {
      const localItem: LiveLocationItem = {
        userId: user.id,
        requestId: request.id,
        role: myRole,
        displayName: user.fullName || myRole,
        lat: next.lat,
        lng: next.lng,
        accuracy: Math.round(pos.coords.accuracy || 0),
        heading: pos.coords.heading ?? -1,
        speed: pos.coords.speed ?? 0,
        isSharing: true,
        updatedAt: new Date().toISOString(),
      };
      setLiveLocations((prev) => {
        const nextList = [localItem, ...prev.filter((x) => x.userId !== user.id)];
        onLocationsChangeRef.current?.(nextList);
        return nextList;
      });
      return;
    }

    try {
      await publishLiveLocation(
        request.id,
        user,
        myRole,
        {
          lat: next.lat,
          lng: next.lng,
          accuracy: pos.coords.accuracy,
          heading: pos.coords.heading,
          speed: pos.coords.speed,
        },
        true,
      );
    } catch (err) {
      setGpsError(err instanceof Error ? err.message : 'Could not update your live location.');
    }
  };

  const handleStartSharing = () => {
    setGpsError(null);
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported on this device/browser.');
      return;
    }
    setStarting(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setStarting(false);
        setIsSharing(true);
        void pushCoordsThrottled(pos, true);
        if (watchIdRef.current !== null) {
          navigator.geolocation.clearWatch(watchIdRef.current);
        }
        watchIdRef.current = navigator.geolocation.watchPosition(
          (update) => {
            void pushCoordsThrottled(update, false);
          },
          (err) => {
            setGpsError(err.message || 'Live GPS tracking paused.');
          },
          { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 },
        );
      },
      (err) => {
        setStarting(false);
        setGpsError(
          err.code === 1
            ? 'Location permission denied. Please enable location access in your browser settings.'
            : err.message || 'Unable to detect your live GPS position.',
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  const handleStopSharing = async () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsSharing(false);
    if (request.isDemo) {
      setLiveLocations((prev) =>
        prev.map((x) => (x.userId === user.id ? { ...x, isSharing: false } : x)),
      );
      return;
    }
    await stopLiveLocation(request.id, user.id);
  };

  const donorLive = liveLocations.find((l) => l.role === 'donor') || null;
  const requesterLive = liveLocations.find((l) => l.role === 'requester') || null;

  const donorPos = donorLive ? { lat: donorLive.lat, lng: donorLive.lng } : null;
  const requesterPos = requesterLive
    ? { lat: requesterLive.lat, lng: requesterLive.lng }
    : request.lat != null && request.lng != null
      ? { lat: request.lat, lng: request.lng }
      : null;

  const straightKm = useMemo(() => {
    if (!donorPos || !requesterPos) return null;
    return computeHaversineKm(donorPos, requesterPos);
  }, [donorPos, requesterPos]);

  const { donorPinUrl, requesterPinUrl, routeUrl } = useMemo(
    () =>
      buildLiveGoogleMapsLinks({
        donorCoords: donorPos,
        requesterCoords: requesterPos,
        fallbackDestinationText: `${request.hospitalName}, ${request.hospitalLocation}, ${request.hospitalCity}`,
      }),
    [donorPos, requesterPos, request.hospitalName, request.hospitalLocation, request.hospitalCity],
  );

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(routeUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const defaultCenter = donorPos || requesterPos || { lat: 17.4239, lng: 78.4483 };

  return (
    <div className="overflow-hidden rounded-2xl border border-[#86EFAC] bg-[#F0FDF4]/60">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#BBF7D0] bg-white px-4 py-3.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Radio
              className={`h-4 w-4 ${
                isSharing || donorLive?.isSharing || requesterLive?.isSharing
                  ? 'animate-pulse text-[#16A34A]'
                  : 'text-[#6A5F72]'
              }`}
            />
            <h3 className="font-[Outfit] text-sm font-bold text-[#17131D]">
              Real-Time Location Sharing &amp; AABDF Report
            </h3>
            {acceptedResponses.length > 0 && (
              <span className="rounded-md bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-semibold text-[#166534]">
                {acceptedResponses.length} accepted
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-[#5C5364]">
            Live GPS pins sync across devices strictly between requester, accepted donor(s), and admin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isSharing ? (
            <button
              type="button"
              disabled={starting}
              onClick={handleStartSharing}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#16A34A] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#15803D] disabled:opacity-60"
            >
              {starting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Crosshair className="h-3.5 w-3.5" />
              )}
              {starting ? 'Starting GPS...' : 'Share Live Location'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleStopSharing()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#DC2626] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#B91C1C]"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop Sharing
            </button>
          )}

          <button
            type="button"
            disabled={downloadingPdf}
            onClick={() => void onDownloadPDF(liveLocations)}
            className="dl-btn-primary inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white disabled:opacity-60"
          >
            {downloadingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileDown className="h-3.5 w-3.5" />
            )}
            {downloadingPdf ? 'Generating...' : 'Download AABDF PDF'}
          </button>
        </div>
      </div>

      <div className="space-y-3 p-4">
        {gpsError && (
          <div className="flex items-start gap-2 rounded-xl border border-[#FDA4AF] bg-[#FFF1F2] px-3 py-2 text-xs text-[#9F1239]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{gpsError}</span>
          </div>
        )}

        {/* Party Status Cards */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-[#BBF7D0] bg-white px-3.5 py-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#166534]">
                Donor Live Pin
              </span>
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                  donorLive?.isSharing
                    ? 'bg-[#DCFCE7] text-[#166534]'
                    : donorLive
                      ? 'bg-[#F1F5F9] text-[#475569]'
                      : 'bg-[#FFF7ED] text-[#92400E]'
                }`}
              >
                {donorLive?.isSharing ? 'LIVE' : donorLive ? 'LAST PIN' : 'WAITING'}
              </span>
            </div>
            {donorLive ? (
              <div className="mt-1 space-y-0.5 text-[#3E3548]">
                <p className="font-semibold text-[#17131D]">{donorLive.displayName}</p>
                <p className="font-mono text-[11px] text-[#166534]">
                  {donorLive.lat.toFixed(5)}, {donorLive.lng.toFixed(5)} · ±{Math.round(donorLive.accuracy)}m ·{' '}
                  {formatRelativeTime(donorLive.updatedAt)}
                </p>
                {donorPinUrl && (
                  <a
                    href={donorPinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 pt-0.5 font-semibold text-[#166534] hover:underline"
                  >
                    Open Donor Pin
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            ) : (
              <p className="mt-1 text-[#6A5F72]">
                Accepted donor has not clicked &ldquo;Share Live Location&rdquo; yet.
              </p>
            )}
          </div>

          <div className="rounded-xl border border-[#FBCFE8] bg-white px-3.5 py-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#9F1239]">
                Requester / Hospital Pin
              </span>
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                  requesterLive?.isSharing
                    ? 'bg-[#DCFCE7] text-[#166534]'
                    : requesterPos
                      ? 'bg-[#F1F5F9] text-[#475569]'
                      : 'bg-[#FFF7ED] text-[#92400E]'
                }`}
              >
                {requesterLive?.isSharing ? 'LIVE' : requesterPos ? 'PINNED' : 'ADDRESS'}
              </span>
            </div>
            {requesterPos ? (
              <div className="mt-1 space-y-0.5 text-[#3E3548]">
                <p className="font-semibold text-[#17131D]">{request.hospitalName}</p>
                <p className="font-mono text-[11px] text-[#9F1239]">
                  {requesterPos.lat.toFixed(5)}, {requesterPos.lng.toFixed(5)}
                  {requesterLive ? ` · ${formatRelativeTime(requesterLive.updatedAt)}` : ''}
                </p>
                {requesterPinUrl && (
                  <a
                    href={requesterPinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 pt-0.5 font-semibold text-[#9F1239] hover:underline"
                  >
                    Open Hospital Pin
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            ) : (
              <p className="mt-1 text-[#6A5F72]">{request.hospitalLocation}, {request.hospitalCity}</p>
            )}
          </div>
        </div>

        {/* Interactive Google Map */}
        {apiKey ? (
          <div className="relative h-64 w-full overflow-hidden rounded-xl border border-[#BBF7D0] bg-[#190D27]">
            <APIProvider apiKey={apiKey} language="en" region="IN">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                defaultCenter={defaultCenter}
                defaultZoom={12}
                disableDefaultUI={false}
                mapTypeControl={false}
                streetViewControl={false}
                gestureHandling="cooperative"
                className="h-full w-full"
              >
                <LiveRouteOverlay
                  donorPos={donorPos}
                  requesterPos={requesterPos}
                  donorLabel={donorLive?.displayName || 'Donor'}
                  requesterLabel={request.hospitalName}
                  onEta={setEta}
                />
              </GoogleMap>
            </APIProvider>

            {(eta || straightKm !== null) && (
              <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2.5 rounded-lg border border-white/20 bg-[#190D27]/92 px-3 py-1.5 text-xs font-semibold text-white shadow-lg">
                <Navigation className="h-3.5 w-3.5 text-[#4ADE80]" />
                <span className="font-mono">
                  {eta
                    ? `${eta.distanceText} · ${eta.durationText}`
                    : straightKm !== null
                      ? `~${straightKm < 1 ? `${Math.round(straightKm * 1000)} m` : `${straightKm.toFixed(1)} km`} apart`
                      : ''}
                </span>
              </div>
            )}
          </div>
        ) : null}

        {/* Shareable Live Route Link Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#BBF7D0] bg-white px-3.5 py-2.5 text-xs">
          <p className="min-w-0 flex-1 truncate font-mono text-[11px] text-[#3E3548]">
            {routeUrl}
          </p>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E9DCE3] bg-[#FFF8F4] px-2.5 py-1.5 font-semibold text-[#310817] hover:bg-[#F8E8DC]"
            >
              {copiedLink ? <Check className="h-3 w-3 text-[#16A34A]" /> : <Copy className="h-3 w-3" />}
              {copiedLink ? 'Copied' : 'Copy Link'}
            </button>
            <a
              href={routeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-[#310817] px-2.5 py-1.5 font-semibold text-white hover:bg-[#D7193F]"
            >
              <ExternalLink className="h-3 w-3" />
              Open in Google Maps
            </a>
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-[#5C5364]">
          Live location sharing is voluntary and stops immediately when you click &ldquo;Stop Sharing&rdquo;.
          Google Maps routes are for voluntary travel coordination — call local emergency services for urgent medical emergencies.
        </p>
      </div>
    </div>
  );
}
