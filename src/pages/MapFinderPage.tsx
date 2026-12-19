import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  Crosshair,
  Droplets,
  Lock,
  Mail,
  MapPin,
  MessageSquareLock,
  Navigation,
  Phone,
  Search,
  UserCheck,
} from 'lucide-react';
import {
  DirectionsMapPanel,
  type LatLngLiteral,
  type SupportedTravelMode,
} from '../components/maps/DirectionsMapPanel';
import { BLOOD_GROUPS } from '../lib/compatibility';
import type {
  BloodGroup,
  BloodRequestItem,
  ChatParticipantMeta,
  MapRouteTarget,
  PublicDonor,
} from '../types';

interface MapFinderPageProps {
  donors: PublicDonor[];
  requests: BloodRequestItem[];
  initialTarget?: MapRouteTarget | null;
  onStartChat: (peer: ChatParticipantMeta, subject: string, bloodGroup?: BloodGroup) => void;
}

export function MapFinderPage({
  donors,
  requests,
  initialTarget,
  onStartChat,
}: MapFinderPageProps) {
  const [groupFilter, setGroupFilter] = useState<BloodGroup | 'ALL'>(
    initialTarget?.bloodGroup || 'ALL',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDonorId, setSelectedDonorId] = useState<string>(
    initialTarget?.donorId || donors[0]?.id || '',
  );
  const [selectedRequestId, setSelectedRequestId] = useState<string>(
    initialTarget?.requestId || requests[0]?.id || '',
  );
  const [originMode, setOriginMode] = useState<'requestor' | 'donor' | 'gps'>('requestor');
  const [reversed, setReversed] = useState(false);
  const [travelMode, setTravelMode] = useState<SupportedTravelMode>('DRIVING');
  const [gpsCoords, setGpsCoords] = useState<LatLngLiteral | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  // Sync if user clicked "Directions" / "Route on Map" from another page
  useEffect(() => {
    if (!initialTarget) return;
    if (initialTarget.bloodGroup) setGroupFilter(initialTarget.bloodGroup);
    if (initialTarget.donorId) setSelectedDonorId(initialTarget.donorId);
    if (initialTarget.requestId) setSelectedRequestId(initialTarget.requestId);
    if (initialTarget.donorId && !initialTarget.requestId) {
      setOriginMode('requestor');
      setReversed(false);
    } else if (initialTarget.requestId && !initialTarget.donorId) {
      setOriginMode('donor');
      setReversed(false);
    }
  }, [initialTarget]);

  const filteredDonors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return donors.filter((d) => {
      if (groupFilter !== 'ALL' && d.bloodGroup !== groupFilter) return false;
      if (!q) return true;
      return (
        d.displayName.toLowerCase().includes(q) ||
        d.city.toLowerCase().includes(q) ||
        d.district.toLowerCase().includes(q) ||
        (d.address || '').toLowerCase().includes(q)
      );
    });
  }, [donors, groupFilter, searchQuery]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      if (groupFilter !== 'ALL' && r.bloodGroup !== groupFilter) return false;
      if (!q) return true;
      return (
        r.requesterName.toLowerCase().includes(q) ||
        r.hospitalName.toLowerCase().includes(q) ||
        r.hospitalCity.toLowerCase().includes(q) ||
        r.hospitalLocation.toLowerCase().includes(q)
      );
    });
  }, [requests, groupFilter, searchQuery]);

  const selectedDonor =
    donors.find((d) => d.id === selectedDonorId) || filteredDonors[0] || donors[0] || null;
  const selectedRequest =
    requests.find((r) => r.id === selectedRequestId) || filteredRequests[0] || requests[0] || null;

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported in this browser.');
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setOriginMode('gps');
        setGpsLoading(false);
      },
      (err) => {
        setGpsLoading(false);
        setGpsError(err.message || 'Location permission was declined.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  // Compute bidirectional origin & destination cleanly
  const donorAddress =
    selectedDonor?.address ||
    (selectedDonor ? `${selectedDonor.district}, ${selectedDonor.city}, ${selectedDonor.state}` : '');
  const requesterAddress = selectedRequest
    ? `${selectedRequest.hospitalName}, ${selectedRequest.hospitalLocation}`
    : '';

  const donorCoords =
    selectedDonor?.lat != null && selectedDonor?.lng != null
      ? { lat: selectedDonor.lat, lng: selectedDonor.lng }
      : initialTarget?.donorId === selectedDonor?.id && initialTarget?.donorCoords
        ? initialTarget.donorCoords
        : null;
  const requesterCoords =
    selectedRequest?.lat != null && selectedRequest?.lng != null
      ? { lat: selectedRequest.lat, lng: selectedRequest.lng }
      : initialTarget?.requestId === selectedRequest?.id && initialTarget?.requesterCoords
        ? initialTarget.requesterCoords
        : null;

  const donorPoint = {
    value: donorCoords || donorAddress,
    label: selectedDonor ? `${selectedDonor.displayName} (${selectedDonor.bloodGroup})` : 'Donor',
    subtext: donorAddress,
  };
  const reqPoint = {
    value: requesterCoords || requesterAddress,
    label: selectedRequest
      ? `${selectedRequest.hospitalName} (${selectedRequest.bloodGroup})`
      : 'Hospital',
    subtext: selectedRequest?.hospitalLocation || '',
  };
  const gpsPoint = gpsCoords
    ? {
        value: gpsCoords,
        label: 'Your Current Location',
        subtext: `${gpsCoords.lat.toFixed(4)}, ${gpsCoords.lng.toFixed(4)}`,
      }
    : null;

  type RoutePoint = { value: string | LatLngLiteral; label: string; subtext: string };
  let startPoint: RoutePoint = reqPoint;
  let endPoint: RoutePoint = donorPoint;
  if (originMode === 'gps' && gpsPoint) {
    startPoint = gpsPoint;
    endPoint = reversed ? reqPoint : donorPoint;
  } else if (originMode === 'donor' || reversed) {
    startPoint = donorPoint;
    endPoint = reqPoint;
  } else {
    startPoint = reqPoint;
    endPoint = donorPoint;
  }

  const handleSwap = () => {
    setReversed((r) => !r);
    if (originMode !== 'gps') {
      setOriginMode((m) => (m === 'requestor' ? 'donor' : 'requestor'));
    }
  };

  return (
    <div className="min-h-screen bg-[#12071A] pb-20 text-[#FFF8F4]">
      {/* Dark Hero Header */}
      <section className="border-b border-white/10 bg-gradient-to-br from-[#310817] via-[#1B0C27] to-[#12071A] py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#FF8298]">
                <Navigation className="h-3.5 w-3.5" />
                Live Google Maps Route Finder
              </p>
              <h1 className="mt-2 font-[Outfit] text-3xl font-extrabold tracking-tight text-[#FFF8F4] sm:text-4xl">
                Find Donors, Hospitals &amp; <span className="dl-text-gradient">Two-Way Routes</span>
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-[#D8C7F2]/85 sm:text-base">
                Pick any registered donor or blood request to inspect street addresses, phone
                numbers, encrypted chat, and live turn-by-turn routes in either direction.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleUseMyLocation}
                disabled={gpsLoading}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold transition ${
                  originMode === 'gps'
                    ? 'border-[#16A34A] bg-[#16A34A]/20 text-[#86efac]'
                    : 'border-white/15 bg-white/8 text-[#FFF8F4] hover:bg-white/14'
                }`}
              >
                <Crosshair className="h-4 w-4" />
                {gpsLoading ? 'Locating...' : originMode === 'gps' ? 'Using Your GPS' : 'Use My Location'}
              </button>
              <button
                type="button"
                onClick={handleSwap}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#D7193F] to-[#FF4D6D] px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-[#D7193F]/30 transition hover:brightness-110"
              >
                <ArrowLeftRight className="h-4 w-4" />
                {reversed || originMode === 'donor' ? 'Donor → Requestor' : 'Requestor → Donor'}
              </button>
            </div>
          </div>

          {gpsError && (
            <p className="mt-3 text-xs text-[#F59E0B]">{gpsError}</p>
          )}

          {/* Filters */}
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#D8C7F2]/60" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search donor name, hospital, city, or street..."
                className="w-full rounded-xl border border-white/15 bg-white/6 py-2.5 pl-10 pr-4 text-sm text-[#FFF8F4] placeholder-[#D8C7F2]/50 focus:border-[#FF4D6D] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setGroupFilter('ALL')}
                className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                  groupFilter === 'ALL'
                    ? 'bg-[#FF4D6D] text-white'
                    : 'bg-white/8 text-[#D8C7F2] hover:bg-white/15'
                }`}
              >
                All
              </button>
              {BLOOD_GROUPS.map((bg) => (
                <button
                  key={bg}
                  type="button"
                  onClick={() => setGroupFilter(bg)}
                  className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                    groupFilter === bg
                      ? 'bg-[#D7193F] text-white'
                      : 'bg-white/8 text-[#F8E8DC] hover:bg-white/15'
                  }`}
                >
                  {bg}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Main Split Workspace */}
      <div className="mx-auto mt-8 grid max-w-7xl grid-cols-1 gap-6 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
        {/* Left Pickers: Donors + Requestors */}
        <div className="space-y-6 lg:col-span-5">
          {/* Donor Selection */}
          <div className="rounded-2xl border border-white/12 bg-[#1A0E29] p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 font-[Outfit] text-base font-bold text-[#FFF8F4]">
                <UserCheck className="h-4 w-4 text-[#FF8298]" />
                Registered Donors ({filteredDonors.length})
              </h2>
              <span className="text-[11px] text-[#D8C7F2]/75">Select to route &amp; contact</span>
            </div>

            <div className="max-h-[290px] space-y-2 overflow-y-auto pr-1">
              {filteredDonors.length === 0 && (
                <p className="py-6 text-center text-xs text-[#D8C7F2]/65">
                  No donors match your filter.
                </p>
              )}
              {filteredDonors.map((d) => {
                const active = selectedDonor?.id === d.id;
                return (
                  <div
                    key={d.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedDonorId(d.id)}
                    onKeyDown={(e) => e.key === 'Enter' && setSelectedDonorId(d.id)}
                    className={`cursor-pointer rounded-xl border p-3 transition ${
                      active
                        ? 'border-[#FF4D6D] bg-[#D7193F]/18 shadow-md shadow-[#D7193F]/15'
                        : 'border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#D7193F] font-mono text-xs font-extrabold text-white">
                          {d.bloodGroup}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold text-[#FFF8F4]">
                            {d.displayName}
                          </div>
                          <div className="truncate text-[11px] text-[#D8C7F2]/80">
                            {d.district}, {d.city}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onStartChat(
                            {
                              uid: d.ownerId || d.id,
                              name: d.displayName,
                              role: 'donor',
                              bloodGroup: d.bloodGroup,
                              refId: d.id,
                              isDemo: d.isDemo,
                            },
                            `Donor coordination (${d.bloodGroup})`,
                            d.bloodGroup,
                          );
                        }}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#4ade80]/30 bg-[#16A34A]/15 px-2.5 py-1 text-[11px] font-semibold text-[#86efac] transition hover:bg-[#16A34A]/25"
                      >
                        <MessageSquareLock className="h-3 w-3" />
                        Chat
                      </button>
                    </div>

                    <div className="mt-2.5 space-y-1 border-t border-white/8 pt-2 text-[11px] text-[#F8E8DC]/85">
                      <div className="flex items-start gap-1.5">
                        <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-[#FF8298]" />
                        <span className="flex-1">
                          {d.address || `${d.district}, ${d.city}, ${d.state}`}
                          {d.lat != null && d.lng != null && (
                            <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-[#16A34A]/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#86efac]">
                              <Crosshair className="h-2.5 w-2.5" />
                              GPS
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        {d.mobile ? (
                          <a
                            href={`tel:${d.mobile.replace(/\s+/g, '')}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 font-mono text-[#FFF8F4] hover:text-[#FF8298]"
                          >
                            <Phone className="h-3 w-3 text-[#4ade80]" />
                            {d.mobile}
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#D8C7F2]/65">
                            <Lock className="h-3 w-3" />
                            Sign in for phone
                          </span>
                        )}
                        {d.email && (
                          <span className="inline-flex items-center gap-1 truncate text-[#D8C7F2]/80">
                            <Mail className="h-3 w-3" />
                            {d.email}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Requestor / Hospital Selection */}
          <div className="rounded-2xl border border-white/12 bg-[#1A0E29] p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 font-[Outfit] text-base font-bold text-[#FFF8F4]">
                <Building2 className="h-4 w-4 text-[#D8C7F2]" />
                Blood Requestors &amp; Hospitals ({filteredRequests.length})
              </h2>
            </div>

            <div className="max-h-[270px] space-y-2 overflow-y-auto pr-1">
              {filteredRequests.length === 0 && (
                <p className="py-6 text-center text-xs text-[#D8C7F2]/65">
                  No requests match your filter.
                </p>
              )}
              {filteredRequests.map((r) => {
                const active = selectedRequest?.id === r.id;
                return (
                  <div
                    key={r.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedRequestId(r.id)}
                    onKeyDown={(e) => e.key === 'Enter' && setSelectedRequestId(r.id)}
                    className={`cursor-pointer rounded-xl border p-3 transition ${
                      active
                        ? 'border-[#D8C7F2] bg-[#D8C7F2]/15'
                        : 'border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-[#D7193F] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                            {r.bloodGroup}
                          </span>
                          <span className="truncate text-sm font-bold text-[#FFF8F4]">
                            {r.requesterName}
                          </span>
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#F8E8DC]">
                            {r.urgency}
                          </span>
                        </div>
                        <div className="mt-1 flex items-start gap-1.5 text-[11px] text-[#D8C7F2]">
                          <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-[#FF8298]" />
                          <span className="flex-1">
                            {r.hospitalName} — {r.hospitalLocation}
                            {r.lat != null && r.lng != null && (
                              <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-[#16A34A]/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#86efac]">
                                <Crosshair className="h-2.5 w-2.5" />
                                GPS
                              </span>
                            )}
                          </span>
                        </div>
                        {r.requesterContactPhone && (
                          <div className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] text-[#86efac]">
                            <Phone className="h-3 w-3" />
                            {r.requesterContactPhone}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onStartChat(
                            {
                              uid: r.requesterId || r.id,
                              name: r.requesterName,
                              role: 'requester',
                              bloodGroup: r.bloodGroup,
                              refId: r.id,
                              isDemo: r.isDemo,
                            },
                            `Request ${r.id} (${r.hospitalName})`,
                            r.bloodGroup,
                          );
                        }}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#4ade80]/30 bg-[#16A34A]/15 px-2.5 py-1 text-[11px] font-semibold text-[#86efac] transition hover:bg-[#16A34A]/25"
                      >
                        <MessageSquareLock className="h-3 w-3" />
                        Chat
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Live Google Map + Details Strip */}
        <div className="space-y-5 lg:col-span-7">
          <DirectionsMapPanel
            origin={startPoint.value}
            destination={endPoint.value}
            originLabel={startPoint.label}
            destinationLabel={endPoint.label}
            originSubtext={startPoint.subtext}
            destinationSubtext={endPoint.subtext}
            travelMode={travelMode}
            onTravelModeChange={setTravelMode}
            onSwapDirection={handleSwap}
            heightClassName="h-[520px]"
          />

          {/* Selected Pairing Contact Card */}
          {(selectedDonor || selectedRequest) && (
            <div className="grid gap-4 sm:grid-cols-2">
              {selectedDonor && (
                <div className="rounded-2xl border border-[#FF4D6D]/25 bg-[#1A0E29] p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#FF8298]">
                    <Droplets className="h-3.5 w-3.5" />
                    Selected Donor · {selectedDonor.bloodGroup}
                  </div>
                  <h3 className="mt-1.5 font-[Outfit] text-lg font-bold text-[#FFF8F4]">
                    {selectedDonor.displayName}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#D8C7F2]">
                    {selectedDonor.address || `${selectedDonor.district}, ${selectedDonor.city}`}
                  </p>
                  {donorCoords && (
                    <p className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-[#4ade80]/30 bg-[#16A34A]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#86efac]">
                      <Crosshair className="h-3 w-3" />
                      Exact GPS Pin · {donorCoords.lat.toFixed(4)}, {donorCoords.lng.toFixed(4)}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                    {selectedDonor.mobile && (
                      <a
                        href={`tel:${selectedDonor.mobile.replace(/\s+/g, '')}`}
                        className="inline-flex items-center gap-1 font-mono font-semibold text-[#86efac] hover:underline"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        {selectedDonor.mobile}
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onStartChat(
                          {
                            uid: selectedDonor.ownerId || selectedDonor.id,
                            name: selectedDonor.displayName,
                            role: 'donor',
                            bloodGroup: selectedDonor.bloodGroup,
                            refId: selectedDonor.id,
                            isDemo: selectedDonor.isDemo,
                          },
                          `Donor coordination (${selectedDonor.bloodGroup})`,
                          selectedDonor.bloodGroup,
                        )
                      }
                      className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[#FF8298] hover:text-white"
                    >
                      <MessageSquareLock className="h-3.5 w-3.5" />
                      Start Encrypted Chat
                    </button>
                  </div>
                </div>
              )}

              {selectedRequest && (
                <div className="rounded-2xl border border-[#D8C7F2]/25 bg-[#1A0E29] p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#D8C7F2]">
                    <Building2 className="h-3.5 w-3.5" />
                    Selected Requestor · {selectedRequest.bloodGroup}
                  </div>
                  <h3 className="mt-1.5 font-[Outfit] text-lg font-bold text-[#FFF8F4]">
                    {selectedRequest.requesterName}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#D8C7F2]">
                    {selectedRequest.hospitalName}, {selectedRequest.hospitalLocation}
                  </p>
                  {requesterCoords && (
                    <p className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-[#4ade80]/30 bg-[#16A34A]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#86efac]">
                      <Crosshair className="h-3 w-3" />
                      Exact GPS Pin · {requesterCoords.lat.toFixed(4)}, {requesterCoords.lng.toFixed(4)}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                    {selectedRequest.requesterContactPhone && (
                      <a
                        href={`tel:${selectedRequest.requesterContactPhone.replace(/\s+/g, '')}`}
                        className="inline-flex items-center gap-1 font-mono font-semibold text-[#86efac] hover:underline"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        {selectedRequest.requesterContactPhone}
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onStartChat(
                          {
                            uid: selectedRequest.requesterId || selectedRequest.id,
                            name: selectedRequest.requesterName,
                            role: 'requester',
                            bloodGroup: selectedRequest.bloodGroup,
                            refId: selectedRequest.id,
                            isDemo: selectedRequest.isDemo,
                          },
                          `Request ${selectedRequest.id}`,
                          selectedRequest.bloodGroup,
                        )
                      }
                      className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[#FF8298] hover:text-white"
                    >
                      <MessageSquareLock className="h-3.5 w-3.5" />
                      Start Encrypted Chat
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
