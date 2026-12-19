import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCheck,
  CheckCircle2,
  Crosshair,
  Lock,
  MapPin,
  MessageSquareLock,
  Navigation,
  Plus,
  Search,
  ShieldAlert,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
import {
  getMyResponsesMap,
  isRequestClosed,
  isRequestReadyToClose,
  respondToBloodRequest,
  subscribeToBloodRequests,
  updateRequestStatus,
} from '../lib/firestoreData';
import {
  BLOOD_GROUPS,
  formatShortDate,
  getStatusStyle,
  getUrgencyStyle,
  REQUEST_STATUSES,
} from '../lib/compatibility';
import type {
  BloodGroup,
  BloodRequestItem,
  ChatParticipantMeta,
  DonorResponseItem,
  PageRoute,
  RequestStatus,
  RequestUrgency,
} from '../types';
import { RequestDetailModal } from '../components/RequestDetailModal';

interface BloodRequestsPageProps {
  onNavigate: (page: PageRoute) => void;
  onStatsChanged?: () => void;
  onOpenMap?: (req: BloodRequestItem) => void;
  onOpenChat?: (peer: ChatParticipantMeta, subject: string, bloodGroup?: BloodGroup) => void;
}

export function BloodRequestsPage({
  onNavigate,
  onStatsChanged,
  onOpenMap,
  onOpenChat,
}: BloodRequestsPageProps) {
  const { user, donorProfile } = useAuth();
  const { showToast } = useToast();
  const [allRequests, setAllRequests] = useState<BloodRequestItem[]>([]);
  const [myResponses, setMyResponses] = useState<Record<string, DonorResponseItem>>({});
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [cities, setCities] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [bloodGroup, setBloodGroup] = useState<BloodGroup | ''>('');
  const [urgency, setUrgency] = useState<RequestUrgency | ''>('');
  const [status, setStatus] = useState<RequestStatus | ''>('');
  const [city, setCity] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const loadMyResponses = useCallback(async () => {
    if (!user) {
      setMyResponses({});
      return;
    }
    try {
      const respMap = await getMyResponsesMap(user.id);
      setMyResponses(respMap);
    } catch {
      // keep existing response map
    }
  }, [user]);

  useEffect(() => {
    void loadMyResponses();
  }, [loadMyResponses]);

  // Real-time cross-device subscription: new requests & donor counts appear instantly
  useEffect(() => {
    setLoading(true);
    setError(null);
    const unsub = subscribeToBloodRequests(
      (data) => {
        setAllRequests(data.requests);
        setCities(data.cities);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(err.message || 'Unable to sync blood requests.');
        setLoading(false);
      },
    );
    return () => unsub();
  }, []);

  const requests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRequests.filter((r) => {
      if (bloodGroup && r.bloodGroup !== bloodGroup) return false;
      if (urgency && r.urgency !== urgency) return false;
      if (status && r.status !== status) return false;
      if (city && r.hospitalCity.toLowerCase() !== city.toLowerCase()) return false;
      if (q) {
        const hay = `${r.id} ${r.patientReferenceName} ${r.hospitalName} ${r.hospitalCity} ${r.hospitalLocation} ${r.bloodGroup}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allRequests, search, bloodGroup, urgency, status, city]);

  const loadRequests = useCallback(async () => {
    await loadMyResponses();
  }, [loadMyResponses]);

  const handleQuickRespond = async (
    req: BloodRequestItem,
    decision: 'Accepted' | 'Declined',
  ) => {
    if (!user) {
      showToast('info', 'Sign in required', 'Sign in as a donor to accept or decline requests.');
      onNavigate('auth');
      return;
    }
    if (!donorProfile) {
      showToast(
        'info',
        'Complete your donor profile',
        'Register your donor details once to accept or decline requests.',
      );
      onNavigate('donor-register');
      return;
    }
    setRespondingId(`${req.id}:${decision}`);
    try {
      const result = await respondToBloodRequest(req.id, user, donorProfile, decision, '');
      showToast(
        decision === 'Accepted' ? 'success' : 'info',
        decision === 'Accepted' ? `Accepted ${req.id}` : `Declined ${req.id}`,
        decision === 'Accepted'
          ? result.targetReached
            ? `Target reached (${result.acceptedCount}/${result.unitsRequired} confirmed) — ready to close.`
            : 'Requester contact details are now unlocked inside the tracker.'
          : 'Your decline has been saved. You can update it anytime.',
      );
      onStatsChanged?.();
      await loadRequests();
    } catch (err) {
      showToast('error', 'Could not save response', err instanceof Error ? err.message : undefined);
    } finally {
      setRespondingId(null);
    }
  };

  const handleQuickClose = async (req: BloodRequestItem, nextStatus: 'Closed' | 'Fulfilled') => {
    if (!user) return;
    setClosingId(req.id);
    try {
      await updateRequestStatus(req.id, nextStatus, user);
      showToast(
        'success',
        nextStatus === 'Fulfilled' ? `${req.id} marked fulfilled` : `${req.id} closed`,
        `Confirmed donors: ${req.acceptedCount}/${req.unitsRequired}.`,
      );
      onStatsChanged?.();
      await loadRequests();
    } catch (err) {
      showToast('error', 'Could not close request', err instanceof Error ? err.message : undefined);
    } finally {
      setClosingId(null);
    }
  };

  return (
    <div className="bg-[#FFF8F4]">
      <div className="dl-dark-band -mt-20 pt-28 pb-12 text-[#FFF8F4]">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-5 px-4 sm:px-6 md:flex-row md:items-end lg:px-8">
          <div>
            <p className="text-xs font-semibold tracking-[0.12em] text-[#FF8298] uppercase">
              Centralized Coordination Board
            </p>
            <h1 className="mt-2 font-[Outfit] text-3xl font-bold tracking-tight text-[#FFF8F4] sm:text-4xl">
              Blood Requests
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-[#D8C7F2]/80">
              Track organized blood requests by urgency, group, city, and live response status. Open
              any request to inspect matching donors or submit a response.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('request-blood')}
            className="dl-btn-primary inline-flex cursor-pointer items-center gap-2 self-start rounded-xl px-5 py-3 text-sm font-semibold text-white transition-all hover:-translate-y-0.5 md:self-auto"
          >
            <Plus className="h-4 w-4" />
            New Blood Request
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-[#E9DCE3] bg-white p-5 shadow-[0_10px_30px_-20px_rgba(49,8,23,0.2)]">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9F92A8]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by REQ ID, hospital, or city..."
                aria-label="Search blood requests"
                className="w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] py-2.5 pr-4 pl-10 text-sm text-[#17131D] focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value as BloodGroup | '')}
                aria-label="Filter by blood group"
                className="rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3 py-2 text-sm text-[#17131D] focus:border-[#D7193F] focus:outline-none"
              >
                <option value="">All blood groups</option>
                {BLOOD_GROUPS.map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>

              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as RequestStatus | '')}
                aria-label="Filter by request status"
                className="rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3 py-2 text-sm text-[#17131D] focus:border-[#D7193F] focus:outline-none"
              >
                <option value="">All statuses</option>
                {REQUEST_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>

              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                aria-label="Filter by hospital city"
                className="rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3 py-2 text-sm text-[#17131D] focus:border-[#D7193F] focus:outline-none"
              >
                <option value="">All cities</option>
                {cities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-[#F0E5EB] pt-4">
            {(['', 'Emergency', 'Urgent', 'Normal'] as const).map((u) => (
              <button
                key={u || 'all'}
                type="button"
                onClick={() => setUrgency(u)}
                className={`cursor-pointer rounded-xl px-4 py-1.5 text-xs font-semibold transition-all ${
                  urgency === u
                    ? u === 'Emergency'
                      ? 'dl-btn-primary text-white'
                      : 'bg-[#310817] text-[#FFF8F4]'
                    : 'bg-[#FFF8F4] text-[#4B4453] hover:bg-[#F8E8DC]'
                }`}
              >
                {u || 'All Urgencies'}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="mt-6 rounded-2xl border border-[#FDA4AF] bg-[#FFF1F2] p-4 text-sm text-[#9F1239]">
            {error}
          </div>
        )}

        {loading && (
          <div className="mt-6 space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-28 animate-pulse rounded-2xl border border-[#E9DCE3] bg-white" />
            ))}
          </div>
        )}

        {!loading && !error && requests.length === 0 && (
          <div className="mt-6 rounded-2xl border border-[#E9DCE3] bg-white p-12 text-center">
            <p className="font-[Outfit] text-lg font-semibold text-[#17131D]">
              No blood requests match these filters
            </p>
            <p className="mt-1 text-sm text-[#6A5F72]">
              Reset filters to view all active and historical demonstration requests.
            </p>
          </div>
        )}

        {!loading && !error && requests.length > 0 && (
          <div className="mt-6 space-y-3.5">
            {requests.map((r) => {
              const uStyle = getUrgencyStyle(r.urgency);
              const sStyle = getStatusStyle(r.status);
              const myResp = myResponses[r.id];
              const isClosed = isRequestClosed(r.status);
              const readyToClose = isRequestReadyToClose(r);
              const isOwner = Boolean(user && r.requesterId === user.id);
              const canManage = Boolean(user && (user.role === 'admin' || isOwner));
              const canRespond = !isClosed && !isOwner;
              const isAccepting = respondingId === `${r.id}:Accepted`;
              const isDeclining = respondingId === `${r.id}:Declined`;
              const isClosing = closingId === r.id;
              return (
                <article
                  key={r.id}
                  onClick={() => setSelectedId(r.id)}
                  className="group flex cursor-pointer flex-col justify-between gap-4 rounded-2xl border border-[#E9DCE3] bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D7193F]/45 hover:shadow-[0_18px_38px_-18px_rgba(49,8,23,0.28)] md:flex-row md:items-center"
                >
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="flex h-15 w-15 shrink-0 flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-[#310817] to-[#D7193F] text-[#FFF8F4] shadow-sm">
                      <span className="font-[Outfit] text-xl font-extrabold leading-none">
                        {r.bloodGroup}
                      </span>
                      <span className="mt-1 text-[10px] font-medium text-[#F8E8DC] tabular-nums">
                        {r.unitsRequired} {r.unitsRequired === 1 ? 'unit' : 'units'}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-medium text-[#6A5F72]">{r.id}</span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-semibold ${uStyle.bg} ${uStyle.border} ${uStyle.text}`}
                        >
                          {r.urgency === 'Emergency' && <ShieldAlert className="h-3 w-3" />}
                          {r.urgency === 'Urgent' && <AlertTriangle className="h-3 w-3" />}
                          {r.urgency}
                        </span>
                        <span
                          className={`rounded-lg border px-2 py-0.5 font-semibold ${sStyle.bg} ${sStyle.border} ${sStyle.text}`}
                        >
                          {r.status}
                        </span>
                        {readyToClose && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-[#86EFAC] bg-[#DCFCE7] px-2 py-0.5 font-semibold text-[#166534]">
                            <CheckCheck className="h-3 w-3" />
                            Ready to Close ({r.acceptedCount}/{r.unitsRequired})
                          </span>
                        )}
                        {myResp && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-semibold ${
                              myResp.status === 'Accepted'
                                ? 'bg-[#DCFCE7] text-[#166534]'
                                : myResp.status === 'Declined'
                                  ? 'bg-[#F1F5F9] text-[#475569]'
                                  : 'bg-[#EDE9FE] text-[#5B21B6]'
                            }`}
                          >
                            {myResp.status === 'Accepted' && <CheckCircle2 className="h-3 w-3" />}
                            {myResp.status === 'Declined' && <XCircle className="h-3 w-3" />}
                            You {myResp.status}
                          </span>
                        )}
                      </div>
                      <h2 className="mt-1.5 truncate font-[Outfit] text-lg font-bold text-[#17131D] group-hover:text-[#D7193F]">
                        {r.patientReferenceName}
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6A5F72]">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-[#D7193F]" />
                          {r.hospitalName}, {r.hospitalCity}
                          {r.lat != null && r.lng != null && (
                            <span className="ml-1 inline-flex items-center gap-0.5 rounded bg-[#DCFCE7] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#166534]">
                              <Crosshair className="h-2.5 w-2.5" />
                              GPS
                            </span>
                          )}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" />
                          Needed {formatShortDate(r.requiredDate)}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 tabular-nums ${
                            readyToClose ? 'font-semibold text-[#166534]' : ''
                          }`}
                        >
                          <Users className="h-3.5 w-3.5" />
                          {r.acceptedCount}/{r.unitsRequired} confirmed · {r.responseCount} total
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[#F0E5EB] pt-3 md:border-t-0 md:pt-0">
                    {canManage && readyToClose && (
                      <button
                        type="button"
                        disabled={isClosing}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleQuickClose(r, 'Closed');
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-[#16A34A] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#15803D] disabled:opacity-60"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        {isClosing ? 'Closing...' : 'Close Request'}
                      </button>
                    )}
                    {canRespond && (
                      <>
                        <button
                          type="button"
                          disabled={Boolean(respondingId)}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleQuickRespond(r, 'Accepted');
                          }}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold transition disabled:opacity-60 ${
                            myResp?.status === 'Accepted'
                              ? 'bg-[#166534] text-white'
                              : 'bg-[#16A34A] text-white hover:bg-[#15803D]'
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {isAccepting
                            ? 'Saving...'
                            : myResp?.status === 'Accepted'
                              ? 'Accepted'
                              : 'Accept'}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(respondingId)}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleQuickRespond(r, 'Declined');
                          }}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-60 ${
                            myResp?.status === 'Declined'
                              ? 'border-[#64748B] bg-[#475569] text-white'
                              : 'border-[#CBD5E1] bg-white text-[#475569] hover:border-[#D7193F] hover:text-[#D7193F]'
                          }`}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          {isDeclining
                            ? 'Saving...'
                            : myResp?.status === 'Declined'
                              ? 'Declined'
                              : 'Decline'}
                        </button>
                      </>
                    )}
                    {onOpenMap && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenMap(r);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#310817]/15 bg-[#FFF8F4] px-3 py-2 text-xs font-semibold text-[#310817] transition hover:border-[#D7193F] hover:text-[#D7193F]"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        Map
                      </button>
                    )}
                    {onOpenChat && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenChat(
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
                        className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#16A34A]/30 bg-[#F0FDF4] px-3 py-2 text-xs font-semibold text-[#166534] transition hover:bg-[#16A34A] hover:text-white"
                      >
                        <MessageSquareLock className="h-3.5 w-3.5" />
                        Chat
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedId(r.id);
                      }}
                      className="cursor-pointer rounded-xl border border-[#310817]/20 bg-[#310817] px-3.5 py-2 text-xs font-semibold text-[#FFF8F4] transition-all hover:bg-[#D7193F]"
                    >
                      Details
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <RequestDetailModal
        requestId={selectedId}
        onClose={() => setSelectedId(null)}
        onUpdated={() => {
          onStatsChanged?.();
          void loadRequests();
        }}
        onNavigate={onNavigate}
        onOpenMap={onOpenMap}
        onOpenChat={onOpenChat}
      />
    </div>
  );
}
