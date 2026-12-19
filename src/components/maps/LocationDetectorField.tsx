import { useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Loader2,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import { detectExactLocation, type DetectedLocation } from '../../lib/location';

interface LocationDetectorFieldProps {
  label?: string;
  helperText?: string;
  required?: boolean;
  value: DetectedLocation | null;
  onChange: (location: DetectedLocation) => void;
  validationError?: string | null;
  compact?: boolean;
}

export function LocationDetectorField({
  label = 'Exact Location (GPS Detection)',
  helperText = 'Mandatory so donors and requesters can track and navigate to your exact pin on Google Maps.',
  required = true,
  value,
  onChange,
  validationError,
  compact = false,
}: LocationDetectorFieldProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDetect = async () => {
    setDetecting(true);
    setError(null);
    try {
      const detected = await detectExactLocation();
      onChange(detected);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to detect your exact location right now.',
      );
    } finally {
      setDetecting(false);
    }
  };

  const displayError = error || validationError;

  return (
    <div
      className={`rounded-2xl border p-4 transition-colors ${
        value
          ? 'border-[#86EFAC] bg-[#F0FDF4]/85'
          : displayError
            ? 'border-[#FDA4AF] bg-[#FFF1F2]'
            : 'border-[#E9DCE3] bg-[#FFF8F4]'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <MapPin
              className={`h-4 w-4 shrink-0 ${value ? 'text-[#16A34A]' : 'text-[#D7193F]'}`}
            />
            <span className="text-xs font-bold text-[#17131D]">
              {label}
              {required && <span className="ml-0.5 text-[#D7193F]">*</span>}
            </span>
            {value && (
              <span className="inline-flex items-center gap-1 rounded-md bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-semibold text-[#166534]">
                <CheckCircle2 className="h-3 w-3" />
                Location Detected
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#5C5364]">{helperText}</p>
        </div>

        <button
          type="button"
          disabled={detecting}
          onClick={() => void handleDetect()}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition disabled:opacity-60 ${
            value
              ? 'border border-[#16A34A]/35 bg-white text-[#166534] hover:bg-[#DCFCE7]'
              : 'dl-btn-primary text-white shadow-sm'
          }`}
        >
          {detecting ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Detecting...
            </>
          ) : value ? (
            <>
              <RefreshCw className="h-3.5 w-3.5" />
              Re-detect Location
            </>
          ) : (
            <>
              <Crosshair className="h-3.5 w-3.5" />
              Detect Exact Location
            </>
          )}
        </button>
      </div>

      {value && (
        <div className="mt-3 space-y-2.5">
          <div className="rounded-xl border border-[#BBF7D0] bg-white px-3.5 py-2.5 text-xs text-[#17131D]">
            <p className="font-semibold text-[#17131D]">{value.formattedAddress}</p>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-[#166534]">
              <span>
                Lat {value.lat.toFixed(5)}, Lng {value.lng.toFixed(5)}
              </span>
              {value.accuracy !== undefined && <span>Accuracy ±{value.accuracy}m</span>}
            </div>
          </div>

          {apiKey && !compact && (
            <div className="h-44 w-full overflow-hidden rounded-xl border border-[#BBF7D0]">
              <APIProvider apiKey={apiKey} language="en" region="IN">
                <GoogleMap
                  key={`${value.lat.toFixed(4)}_${value.lng.toFixed(4)}`}
                  mapId="DEMO_MAP_ID"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  defaultCenter={{ lat: value.lat, lng: value.lng }}
                  defaultZoom={16}
                  disableDefaultUI={true}
                  zoomControl={true}
                  gestureHandling="cooperative"
                  className="h-full w-full"
                >
                  <AdvancedMarker position={{ lat: value.lat, lng: value.lng }} title="Your exact detected location">
                    <div className="flex flex-col items-center">
                      <div className="mb-1 rounded-md border border-white/60 bg-[#16A34A] px-2 py-0.5 text-[10px] font-bold text-white shadow">
                        Detected Pin
                      </div>
                      <div className="h-4 w-4 rounded-full border-2 border-white bg-[#D7193F] shadow-lg" />
                    </div>
                  </AdvancedMarker>
                </GoogleMap>
              </APIProvider>
            </div>
          )}
        </div>
      )}

      {displayError && (
        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#FDA4AF] bg-white px-3 py-2 text-xs text-[#9F1239]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{displayError}</span>
        </div>
      )}
    </div>
  );
}
