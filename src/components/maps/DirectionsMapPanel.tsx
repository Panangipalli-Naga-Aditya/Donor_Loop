import { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  ArrowLeftRight,
  Bike,
  Bus,
  Car,
  Clock,
  ExternalLink,
  Footprints,
  Loader2,
  MapPin,
  Navigation,
  Route,
} from 'lucide-react';

export interface LatLngLiteral {
  lat: number;
  lng: number;
}

interface PolylineLike {
  setMap: (map: unknown | null) => void;
  getMap: () => unknown | null;
  setOptions: (opts: { strokeColor?: string; strokeOpacity?: number; strokeWeight?: number }) => void;
}

export type SupportedTravelMode = 'DRIVING' | 'TWO_WHEELER' | 'WALKING' | 'TRANSIT';

export interface RouteSummary {
  distanceMeters: number;
  durationMillis: number;
  startLatLng?: LatLngLiteral;
  endLatLng?: LatLngLiteral;
}

interface DirectionsMapPanelProps {
  origin: string | LatLngLiteral;
  destination: string | LatLngLiteral;
  originLabel: string;
  destinationLabel: string;
  originSubtext?: string;
  destinationSubtext?: string;
  travelMode?: SupportedTravelMode;
  onTravelModeChange?: (mode: SupportedTravelMode) => void;
  onSwapDirection?: () => void;
  heightClassName?: string;
}

type ComputeRoutesResult = {
  routes?: Array<{
    distanceMeters?: number;
    durationMillis?: number;
    viewport?: unknown;
    createPolylines: () => PolylineLike[];
    legs?: Array<{
      startLocation?: unknown;
      endLocation?: unknown;
    }>;
  }>;
};

type RoutesLibLike = {
  Route?: {
    computeRoutes: (req: Record<string, unknown>) => Promise<ComputeRoutesResult>;
  };
};

function extractLatLng(loc: unknown): LatLngLiteral | undefined {
  if (!loc || typeof loc !== 'object') return undefined;
  const obj = loc as Record<string, unknown>;
  if (typeof obj.lat === 'function' && typeof obj.lng === 'function') {
    const lat = Number((obj.lat as () => number)());
    const lng = Number((obj.lng as () => number)());
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  }
  if (typeof obj.lat === 'number' && typeof obj.lng === 'number') {
    if (Number.isFinite(obj.lat) && Number.isFinite(obj.lng)) {
      return { lat: obj.lat, lng: obj.lng };
    }
  }
  const nested = obj.latLng as Record<string, unknown> | undefined;
  if (nested && typeof nested.latitude === 'number' && typeof nested.longitude === 'number') {
    return { lat: nested.latitude, lng: nested.longitude };
  }
  return undefined;
}

function serializeEndpoint(value: string | LatLngLiteral): string {
  if (typeof value === 'string') return value.trim();
  if (value && Number.isFinite(value.lat) && Number.isFinite(value.lng)) {
    return `${value.lat},${value.lng}`;
  }
  return '';
}

function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  const totalMins = Math.round(ms / 60000);
  if (totalMins < 60) return `${Math.max(1, totalMins)} min`;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`;
}

function isQuotaError(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err || '');
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.toLowerCase().includes('quota')
  );
}

function googleMapsTravelParam(mode: SupportedTravelMode): string {
  switch (mode) {
    case 'WALKING':
      return 'walking';
    case 'TRANSIT':
      return 'transit';
    case 'TWO_WHEELER':
      return 'two-wheeler';
    default:
      return 'driving';
  }
}

function RouteController({
  origin,
  destination,
  travelMode,
  originLabel,
  destinationLabel,
  onSummary,
  onStateChange,
}: {
  origin: string | LatLngLiteral;
  destination: string | LatLngLiteral;
  travelMode: SupportedTravelMode;
  originLabel: string;
  destinationLabel: string;
  onSummary: (summary: RouteSummary | null) => void;
  onStateChange: (state: { loading: boolean; error: string | null }) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes') as unknown as RoutesLibLike | null;

  const polylinesRef = useRef<PolylineLike[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: Promise<ComputeRoutesResult> } | null>(null);
  const originRef = useRef(origin);
  const destinationRef = useRef(destination);
  const onSummaryRef = useRef(onSummary);
  const onStateRef = useRef(onStateChange);

  const [markers, setMarkers] = useState<{
    start?: LatLngLiteral;
    end?: LatLngLiteral;
  }>({});

  useEffect(() => {
    originRef.current = origin;
    destinationRef.current = destination;
    onSummaryRef.current = onSummary;
    onStateRef.current = onStateChange;
  });

  const originKey = serializeEndpoint(origin);
  const destinationKey = serializeEndpoint(destination);

  useEffect(() => {
    if (!originKey || !destinationKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      inFlightRef.current = null;
      setMarkers({});
      onSummaryRef.current(null);
      onStateRef.current({ loading: false, error: null });
      return;
    }

    if (!routesLib?.Route?.computeRoutes || !map) {
      return;
    }

    const requestKey = `${originKey}->${destinationKey}:${travelMode}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      onStateRef.current({ loading: false, error: null });
      return;
    }

    let cancelled = false;
    let activePromise: Promise<ComputeRoutesResult>;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      activePromise = routesLib.Route.computeRoutes({
        origin: originRef.current,
        destination: destinationRef.current,
        travelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    onStateRef.current({ loading: true, error: null });

    activePromise
      .then((res) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        const primaryRoute = res?.routes?.[0];
        if (!primaryRoute) {
          setMarkers({});
          onSummaryRef.current(null);
          onStateRef.current({
            loading: false,
            error: 'No direct route found between these addresses for the selected travel mode.',
          });
          return;
        }

        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline) => {
          polyline.setOptions({
            strokeColor: '#FF4D6D',
            strokeOpacity: 0.92,
            strokeWeight: 6,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport as never, 64);
        }

        const firstLeg = primaryRoute.legs?.[0];
        const startLatLng = extractLatLng(firstLeg?.startLocation);
        const endLatLng = extractLatLng(firstLeg?.endLocation);
        setMarkers({ start: startLatLng, end: endLatLng });

        onSummaryRef.current({
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? 0,
          startLatLng,
          endLatLng,
        });
        onStateRef.current({ loading: false, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        setMarkers({});
        onSummaryRef.current(null);
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onStateRef.current({
          loading: false,
          error:
            err instanceof Error
              ? err.message
              : 'Unable to calculate route right now. Try switching travel mode or opening in Google Maps.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destinationKey, travelMode]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return (
    <>
      {markers.start && (
        <AdvancedMarker position={markers.start} title={originLabel}>
          <div className="flex flex-col items-center">
            <div className="mb-1 max-w-[160px] truncate rounded-md border border-[#F8E8DC]/40 bg-[#190D27]/95 px-2 py-0.5 text-[11px] font-semibold text-[#FFF8F4] shadow-lg">
              A · {originLabel}
            </div>
            <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#16A34A] text-[11px] font-bold text-white shadow-lg">
              A
            </div>
          </div>
        </AdvancedMarker>
      )}
      {markers.end && (
        <AdvancedMarker position={markers.end} title={destinationLabel}>
          <div className="flex flex-col items-center">
            <div className="mb-1 max-w-[160px] truncate rounded-md border border-[#FF8298]/50 bg-[#310817]/95 px-2 py-0.5 text-[11px] font-semibold text-[#FFF8F4] shadow-lg">
              B · {destinationLabel}
            </div>
            <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#D7193F] text-[11px] font-bold text-white shadow-lg">
              B
            </div>
          </div>
        </AdvancedMarker>
      )}
    </>
  );
}

const TRAVEL_MODES: Array<{
  mode: SupportedTravelMode;
  label: string;
  Icon: typeof Car;
}> = [
  { mode: 'DRIVING', label: 'Drive', Icon: Car },
  { mode: 'TWO_WHEELER', label: '2-Wheel', Icon: Bike },
  { mode: 'TRANSIT', label: 'Transit', Icon: Bus },
  { mode: 'WALKING', label: 'Walk', Icon: Footprints },
];

export function DirectionsMapPanel({
  origin,
  destination,
  originLabel,
  destinationLabel,
  originSubtext,
  destinationSubtext,
  travelMode = 'DRIVING',
  onTravelModeChange,
  onSwapDirection,
  heightClassName = 'h-[460px]',
}: DirectionsMapPanelProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const [summary, setSummary] = useState<RouteSummary | null>(null);
  const [routeState, setRouteState] = useState<{ loading: boolean; error: string | null }>({
    loading: false,
    error: null,
  });

  const originQuery = serializeEndpoint(origin);
  const destinationQuery = serializeEndpoint(destination);
  const externalUrl =
    originQuery && destinationQuery
      ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(originQuery)}&destination=${encodeURIComponent(destinationQuery)}&travelmode=${googleMapsTravelParam(travelMode)}`
      : 'https://www.google.com/maps';

  if (!apiKey) {
    return (
      <div className="flex h-[420px] flex-col items-center justify-center rounded-2xl border border-[#FF4D6D]/30 bg-[#190D27] p-8 text-center text-[#F8E8DC]">
        <AlertTriangle className="mb-3 h-10 w-10 text-[#F59E0B]" />
        <h3 className="font-display text-lg font-bold text-[#FFF8F4]">
          Google Maps key not configured
        </h3>
        <p className="mt-2 max-w-md text-sm text-[#D8C7F2]">
          Add <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs">VITE_GOOGLE_MAPS_API_KEY</code>{' '}
          to render live interactive maps and turn-by-turn routes.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-white/12 bg-[#140A1F] shadow-2xl">
      {/* Top Route Controls */}
      <div className="border-b border-white/10 bg-[#1B0E2A] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {TRAVEL_MODES.map(({ mode, label, Icon }) => {
              const active = travelMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onTravelModeChange?.(mode)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-[#FF4D6D] bg-[#D7193F] text-white shadow-md shadow-[#D7193F]/30'
                      : 'border-white/12 bg-white/5 text-[#F8E8DC] hover:border-white/25 hover:bg-white/10'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {onSwapDirection && (
              <button
                type="button"
                onClick={onSwapDirection}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8C7F2]/30 bg-[#D8C7F2]/10 px-3 py-1.5 text-xs font-semibold text-[#FFF8F4] transition hover:bg-[#D8C7F2]/20"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 text-[#FF8298]" />
                Swap A ⇄ B
              </button>
            )}
            <a
              href={externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-semibold text-[#F8E8DC] transition hover:bg-white/15"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open in Google Maps
            </a>
          </div>
        </div>

        {/* Route Endpoint Bar */}
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <div className="flex items-start gap-2.5 rounded-xl border border-[#16A34A]/30 bg-[#16A34A]/10 px-3 py-2">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#16A34A] text-[10px] font-bold text-white">
              A
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-[#FFF8F4]">{originLabel}</div>
              <div className="truncate text-[11px] text-[#D8C7F2]">
                {originSubtext || originQuery || 'Select starting address'}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-[#FF4D6D]/30 bg-[#D7193F]/15 px-3 py-2">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#D7193F] text-[10px] font-bold text-white">
              B
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-[#FFF8F4]">{destinationLabel}</div>
              <div className="truncate text-[11px] text-[#D8C7F2]">
                {destinationSubtext || destinationQuery || 'Select destination address'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Google Map Canvas */}
      <div className={`relative w-full ${heightClassName}`}>
        <APIProvider apiKey={apiKey} language="en" region="IN">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            defaultCenter={{ lat: 17.4239, lng: 78.4483 }}
            defaultZoom={11}
            gestureHandling="greedy"
            fullscreenControl={true}
            mapTypeControl={false}
            streetViewControl={false}
            className="h-full w-full"
          >
            <RouteController
              origin={origin}
              destination={destination}
              travelMode={travelMode}
              originLabel={originLabel}
              destinationLabel={destinationLabel}
              onSummary={setSummary}
              onStateChange={setRouteState}
            />
          </GoogleMap>
        </APIProvider>

        {/* Loading Overlay */}
        {routeState.loading && (
          <div className="pointer-events-none absolute left-4 top-4 inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#190D27]/95 px-3 py-2 text-xs font-semibold text-[#FFF8F4] shadow-xl">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF4D6D]" />
            Calculating live route...
          </div>
        )}

        {/* Route Summary HUD */}
        {summary && !routeState.loading && (
          <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FF8298]/35 bg-[#190D27]/95 px-4 py-3 text-[#FFF8F4] shadow-2xl sm:right-auto">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#D7193F]/25 text-[#FF8298]">
                <Route className="h-4 w-4" />
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#D8C7F2]">
                  Distance
                </div>
                <div className="font-mono text-base font-bold text-[#FFF8F4]">
                  {formatDistance(summary.distanceMeters)}
                </div>
              </div>
            </div>
            <div className="h-8 w-px bg-white/12" />
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#16A34A]/20 text-[#4ade80]">
                <Clock className="h-4 w-4" />
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#D8C7F2]">
                  Est. Time
                </div>
                <div className="font-mono text-base font-bold text-[#FFF8F4]">
                  {formatDuration(summary.durationMillis)}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Error Overlay */}
        {routeState.error && !routeState.loading && (
          <div className="absolute bottom-4 left-4 right-4 rounded-xl border border-[#F59E0B]/40 bg-[#190D27]/95 px-4 py-3 text-xs text-[#F8E8DC] shadow-2xl">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
              <div>
                <p className="font-semibold text-[#FFF8F4]">Route unavailable</p>
                <p className="mt-0.5 text-[#D8C7F2]">{routeState.error}</p>
              </div>
            </div>
          </div>
        )}

        {/* Prompt if missing endpoint */}
        {(!originQuery || !destinationQuery) && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#140A1F]/65 p-6 text-center">
            <div className="max-w-sm rounded-2xl border border-white/15 bg-[#190D27]/95 p-5 shadow-2xl">
              <Navigation className="mx-auto mb-2 h-8 w-8 text-[#FF4D6D]" />
              <p className="font-display text-sm font-bold text-[#FFF8F4]">
                Select both endpoints to view live route
              </p>
              <p className="mt-1 text-xs text-[#D8C7F2]">
                Pick a donor address and a requestor hospital or your current location.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Compliance note */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#140A1F] px-4 py-2 text-[11px] text-[#D8C7F2]/80">
        <span className="inline-flex items-center gap-1.5">
          <MapPin className="h-3 w-3 text-[#FF8298]" />
          Routes powered by Google Maps Platform for voluntary travel coordination — not emergency dispatch.
        </span>
      </div>
    </div>
  );
}
