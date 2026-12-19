import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCheck,
  CheckCircle2,
  Crosshair,
  FileDown,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  MessageSquareLock,
  Navigation,
  Phone,
  Send,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import {
  getRequestDetail,
  inviteDonorToRequest,
  isRequestClosed,
  isRequestReadyToClose,
  respondToBloodRequest,
  subscribeToRequestDoc,
  subscribeToRequestResponses,
  updateRequestStatus,
  upsertDonorProfile,
} from '../lib/firestoreData';
import { generateAABDFReportPDF } from '../lib/aabdfReport';
import {
  BLOOD_GROUPS,
  formatRelativeTime,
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
  LiveLocationItem,
  PageRoute,
  PublicDonor,
  RequestStatus,
} from '../types';
import { useAuth } from '../components/AuthContext';
import { LiveLocationSharingPanel } from '../components/maps/LiveLocationSharingPanel';
import { Modal } from '../components/Modal';
import { useToast } from '../components/ToastContext';

function formatWhatsAppDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

interface RequestDetailModalProps {
  requestId: string | null;
  onClose: () => void;
  onUpdated: () => void;
  onNavigate: (page: PageRoute) => void;
  onOpenMap?: (req: BloodRequestItem) => void;
  onOpenChat?: (peer: ChatParticipantMeta, subject: string, bloodGroup?: BloodGroup) => void;
}

const PROGRESS_STEPS: RequestStatus[] = ['Pending', 'Matched', 'In Progress', 'Fulfilled', 'Closed'];

export function RequestDetailModal({
  requestId,
  onClose,
  onUpdated,
  onNavigate,
  onOpenMap,
  onOpenChat,
}: RequestDetailModalProps) {
  const { user, donorProfile, refreshAuth } = useAuth();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(false);
  const [request, setRequest] = useState<BloodRequestItem | null>(null);
  const [responses, setResponses] = useState<DonorResponseItem[]>([]);
  const [matchingDonors, setMatchingDonors] = useState<PublicDonor[]>([]);
  const [permissions, setPermissions] = useState({
    canManage: false,
    canInvite: false,
    canSeeRequesterContact: false,
  });
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [closingStatus, setClosingStatus] = useState<'Closed' | 'Fulfilled' | null>(null);
  const [liveLocations, setLiveLocations] = useState<LiveLocationItem[]>([]);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  // Inline quick-accept donor profile form (for users who haven't filled DonorRegisterPage yet)
  const [quickGroup, setQuickGroup] = useState<BloodGroup>('O+');
  const [quickMobile, setQuickMobile] = useState('');
  const [quickAge, setQuickAge] = useState('25');
  const [quickCity, setQuickCity] = useState('');
  const [quickSaving, setQuickSaving] = useState(false);

  const prevAcceptedRef = useRef(false);

  const loadDetail = useCallback(async () => {
    if (!requestId) return;
    setLoading(true);
    try {
      const data = await getRequestDetail(requestId, user, donorProfile);
      setRequest(data.request);
      setResponses(data.responses);
      setMatchingDonors(data.matchingDonors);
      setPermissions(data.permissions);
      prevAcceptedRef.current = data.responses.some((r) => r.isMine && r.status === 'Accepted');
    } catch (err) {
      showToast('error', 'Failed to load request', err instanceof Error ? err.message : undefined);
      onClose();
    } finally {
      setLoading(false);
    }
  }, [requestId, user, donorProfile, onClose, showToast]);

  useEffect(() => {
    if (requestId) {
      void loadDetail();
      setNote('');
      setLiveLocations([]);
    }
  }, [requestId, loadDetail]);

  useEffect(() => {
    if (user) {
      setQuickMobile((prev) => prev || user.mobile || '');
      setQuickCity((prev) => prev || user.city || '');
    }
  }, [user]);

  useEffect(() => {
    if (request?.bloodGroup) {
      setQuickGroup(request.bloodGroup);
    }
  }, [request?.bloodGroup]);

  // Real-time Firestore listener for request doc status & accepted count
  const liveRequestId = request && !request.isDemo ? request.id : null;
  const liveRequesterId = request?.requesterId || null;

  useEffect(() => {
    if (!liveRequestId) return;
    const unsub = subscribeToRequestDoc(liveRequestId, (updated) => {
      setRequest((prev) =>
        prev
          ? {
              ...updated,
              requesterContactPhone:
                updated.requesterContactPhone || prev.requesterContactPhone || null,
              requesterContactEmail:
                updated.requesterContactEmail || prev.requesterContactEmail || null,
            }
          : updated,
      );
    });
    return () => unsub();
  }, [liveRequestId]);

  // Real-time Firestore listener for donor responses & unlocked donor contacts
  useEffect(() => {
    if (!liveRequestId || !user || !liveRequesterId) return;
    const unsub = subscribeToRequestResponses(
      liveRequestId,
      user,
      liveRequesterId,
      permissions.canManage,
      (items) => {
        setResponses(items);
        const nowAccepted = items.some((r) => r.isMine && r.status === 'Accepted');
        if (nowAccepted && !prevAcceptedRef.current) {
          prevAcceptedRef.current = true;
          void getRequestDetail(liveRequestId, user, donorProfile)
            .then((fresh) => {
              setRequest(fresh.request);
              setPermissions(fresh.permissions);
            })
            .catch(() => {
              // ignore refresh error
            });
        } else {
          prevAcceptedRef.current = nowAccepted;
        }
      },
    );
    return () => unsub();
  }, [liveRequestId, liveRequesterId, user, permissions.canManage, donorProfile]);

  const handleRespond = async (decision: 'Accepted' | 'Declined') => {
    if (!request || !user || !donorProfile) return;
    setSubmitting(true);
    try {
      const result = await respondToBloodRequest(request.id, user, donorProfile, decision, note);
      showToast(
        decision === 'Accepted' ? 'success' : 'info',
        decision === 'Accepted' ? 'Response recorded: Accepted' : 'Response recorded: Declined',
        decision === 'Accepted'
          ? result.targetReached
            ? `Confirmed donors reached (${result.acceptedCount}/${result.unitsRequired}) — request is now ready to close.`
            : 'Requester contact details are now unlocked for coordination.'
          : 'Thank you for keeping your availability clear.',
      );
      setNote('');
      await loadDetail();
      onUpdated();
    } catch (err) {
      showToast('error', 'Could not record response', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleInvite = async (donorId: string) => {
    if (!request || !user) return;
    const target = matchingDonors.find((d) => d.id === donorId);
    if (!target) return;
    try {
      await inviteDonorToRequest(
        request.id,
        target,
        user,
        `Requested coordination for ${request.bloodGroup} at ${request.hospitalName}.`,
      );
      showToast('success', 'Coordination invitation sent', `Logged invite to ${donorId}.`);
      await loadDetail();
      onUpdated();
    } catch (err) {
      showToast('error', 'Could not invite donor', err instanceof Error ? err.message : undefined);
    }
  };

  const handleStatusChange = async (status: RequestStatus) => {
    if (!request || !user) return;
    try {
      await updateRequestStatus(request.id, status, user);
      showToast('success', 'Status updated', `${request.id} is now ${status}.`);
      await loadDetail();
      onUpdated();
    } catch (err) {
      showToast('error', 'Status update failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleCloseRequest = async (status: 'Closed' | 'Fulfilled') => {
    if (!request || !user) return;
    setClosingStatus(status);
    try {
      await updateRequestStatus(request.id, status, user);
      showToast(
        'success',
        status === 'Fulfilled' ? `Request ${request.id} marked fulfilled` : `Request ${request.id} closed`,
        `Coordination complete with ${request.acceptedCount}/${request.unitsRequired} confirmed donors.`,
      );
      await loadDetail();
      onUpdated();
    } catch (err) {
      showToast('error', 'Could not close request', err instanceof Error ? err.message : undefined);
    } finally {
      setClosingStatus(null);
    }
  };

  const handleQuickAcceptWithoutProfile = async () => {
    if (!request || !user) return;
    const phone = quickMobile.trim();
    const cityVal = quickCity.trim() || request.hospitalCity || 'Hyderabad';
    const ageNum = Math.min(65, Math.max(18, Math.round(Number(quickAge) || 25)));
    if (phone.length < 7) {
      showToast('error', 'Mobile number required', 'Please enter a valid contact mobile number.');
      return;
    }
    setQuickSaving(true);
    try {
      const { donor } = await upsertDonorProfile(
        user,
        {
          fullName: user.fullName || 'Voluntary Donor',
          age: ageNum,
          bloodGroup: quickGroup,
          mobile: phone,
          email: user.email,
          city: cityVal,
          area: cityVal,
          address: `${cityVal}, ${user.state || 'Telangana'}`,
          state: user.state || 'Telangana',
          availability: 'Available',
          preferredContact: 'WhatsApp',
        },
        null,
      );
      const result = await respondToBloodRequest(request.id, user, donor, 'Accepted', note);
      await refreshAuth();
      showToast(
        'success',
        'Donor profile saved & request accepted',
        result.targetReached
          ? `Confirmed donors reached (${result.acceptedCount}/${result.unitsRequired}) — ready to close.`
          : 'Contact details and live Google Maps location sharing are now unlocked.',
      );
      setNote('');
      await loadDetail();
      onUpdated();
    } catch (err) {
      showToast(
        'error',
        'Could not save & accept',
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setQuickSaving(false);
    }
  };

  const handleDownloadPDF = async (overrideLocations?: LiveLocationItem[]) => {
    if (!request) return;
    setDownloadingPdf(true);
    try {
      const acceptedList = responses.filter((r) => r.status === 'Accepted');
      const fileName = await generateAABDFReportPDF({
        request,
        acceptedResponses: acceptedList,
        liveLocations: overrideLocations || liveLocations,
        generatedBy: user,
      });
      showToast('success', 'AABDF PDF Downloaded', `Saved ${fileName} with live Google Maps links.`);
    } catch (err) {
      showToast(
        'error',
        'PDF generation failed',
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  const myResponse = responses.find((r) => r.isMine);
  const iAccepted = myResponse?.status === 'Accepted';
  const acceptedResponses = responses.filter((r) => r.status === 'Accepted');
  const canAccessLiveTools = Boolean(
    request && user && (permissions.canManage || iAccepted) && (acceptedResponses.length > 0 || iAccepted),
  );
  const myLiveRole: 'donor' | 'requester' =
    request && user && permissions.canManage && request.requesterId === user.id
      ? 'requester'
      : 'donor';
  const currentStepIdx = request ? PROGRESS_STEPS.indexOf(request.status) : -1;
  const isClosed = request ? isRequestClosed(request.status) : false;
  const readyToClose = request ? isRequestReadyToClose(request) : false;
  const confirmedPct = request
    ? Math.min(100, Math.round((request.acceptedCount / Math.max(1, request.unitsRequired)) * 100))
    : 0;
  const remainingNeeded = request
    ? Math.max(0, request.unitsRequired - request.acceptedCount)
    : 0;

  return (
    <Modal
      open={Boolean(requestId)}
      onClose={onClose}
      title={request ? `${request.id} · ${request.bloodGroup} (${request.unitsRequired} ${request.unitsRequired === 1 ? 'unit' : 'units'})` : 'Request Details'}
      subtitle={request ? `${request.hospitalName}, ${request.hospitalCity}` : undefined}
      maxWidthClass="max-w-4xl"
    >
      {loading || !request ? (
        <div className="space-y-4 py-6">
          <div className="h-16 animate-pulse rounded-2xl bg-[#F4ECEE]" />
          <div className="h-32 animate-pulse rounded-2xl bg-[#F4ECEE]" />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E9DCE3] bg-white p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${getUrgencyStyle(request.urgency).bg} ${getUrgencyStyle(request.urgency).border} ${getUrgencyStyle(request.urgency).text}`}
              >
                {request.urgency === 'Emergency' && <ShieldAlert className="h-3.5 w-3.5" />}
                {request.urgency === 'Urgent' && <AlertTriangle className="h-3.5 w-3.5" />}
                {request.urgency}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${getStatusStyle(request.status).bg} ${getStatusStyle(request.status).border} ${getStatusStyle(request.status).text}`}
              >
                {request.status}
              </span>
              <span className="text-xs text-[#6A5F72]">
                Needed by <strong className="text-[#17131D]">{formatShortDate(request.requiredDate)}</strong>
              </span>
            </div>

            {permissions.canManage && (
              <div className="flex items-center gap-2">
                <label htmlFor="status-override" className="text-xs font-medium text-[#6A5F72]">
                  Update status:
                </label>
                <select
                  id="status-override"
                  value={request.status}
                  onChange={(e) => void handleStatusChange(e.target.value as RequestStatus)}
                  className="rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3 py-1.5 text-xs font-medium text-[#17131D] focus:border-[#D7193F] focus:outline-none"
                >
                  {REQUEST_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {request.status !== 'Cancelled' && (
            <div className="grid grid-cols-5 gap-2">
              {PROGRESS_STEPS.map((st, idx) => {
                const done = currentStepIdx >= idx;
                return (
                  <div key={st} className="space-y-1.5">
                    <div
                      className={`h-1.5 rounded-full transition-colors ${
                        done ? 'bg-gradient-to-r from-[#D7193F] to-[#FF4D6D]' : 'bg-[#E9DCE3]'
                      }`}
                    />
                    <p
                      className={`text-center text-[11px] font-medium ${
                        done ? 'text-[#310817]' : 'text-[#9F92A8]'
                      }`}
                    >
                      {st}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {/* Donor Confirmation Progress & Closure Panel */}
          <div
            className={`rounded-2xl border p-4 ${
              isClosed
                ? 'border-[#CBD5E1] bg-[#F8FAFC]'
                : readyToClose
                  ? 'border-[#86EFAC] bg-[#F0FDF4]'
                  : 'border-[#E9DCE3] bg-white'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {isClosed ? (
                  <Lock className="h-4 w-4 text-[#475569]" />
                ) : readyToClose ? (
                  <CheckCheck className="h-4 w-4 text-[#16A34A]" />
                ) : (
                  <UserCheck className="h-4 w-4 text-[#D7193F]" />
                )}
                <p className="font-[Outfit] text-sm font-bold text-[#17131D]">
                  {isClosed
                    ? `Request ${request.status}`
                    : readyToClose
                      ? 'Enough donors confirmed — ready to close'
                      : 'Donor confirmation progress'}
                </p>
              </div>
              <span
                className={`font-mono text-xs font-bold tabular-nums ${
                  readyToClose || isClosed ? 'text-[#166534]' : 'text-[#D7193F]'
                }`}
              >
                {request.acceptedCount} / {request.unitsRequired} confirmed
              </span>
            </div>

            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#E9DCE3]/80">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  readyToClose || isClosed
                    ? 'bg-gradient-to-r from-[#16A34A] to-[#22C55E]'
                    : 'bg-gradient-to-r from-[#D7193F] to-[#FF4D6D]'
                }`}
                style={{ width: `${confirmedPct}%` }}
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#4B4453]">
                {isClosed
                  ? `This request is marked ${request.status}. Donor Accept/Decline actions are now locked.`
                  : readyToClose
                    ? `Target met (${request.acceptedCount} of ${request.unitsRequired} ${request.unitsRequired === 1 ? 'donor' : 'donors'} confirmed). ${
                        permissions.canManage
                          ? 'You can mark this request fulfilled or close it now.'
                          : 'The requester or an administrator can now close this request.'
                      }`
                    : `Waiting for ${remainingNeeded} more confirmed ${remainingNeeded === 1 ? 'donor' : 'donors'} to reach the required ${request.unitsRequired}.`}
              </p>

              {permissions.canManage && !isClosed && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!readyToClose || Boolean(closingStatus)}
                    onClick={() => void handleCloseRequest('Fulfilled')}
                    title={
                      readyToClose
                        ? 'Mark this request as fulfilled'
                        : `Requires ${remainingNeeded} more confirmed donor(s)`
                    }
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#16A34A] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#15803D] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    {closingStatus === 'Fulfilled' ? 'Updating...' : 'Mark Fulfilled'}
                  </button>
                  <button
                    type="button"
                    disabled={!readyToClose || Boolean(closingStatus)}
                    onClick={() => void handleCloseRequest('Closed')}
                    title={
                      readyToClose
                        ? 'Close this request now that enough donors are confirmed'
                        : `Requires ${remainingNeeded} more confirmed donor(s)`
                    }
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#310817] px-3.5 py-2 text-xs font-bold text-[#FFF8F4] transition hover:bg-[#190D27] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    {closingStatus === 'Closed' ? 'Closing...' : 'Close Request'}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="space-y-2 text-sm">
              <h3 className="text-xs font-semibold tracking-wide text-[#D7193F] uppercase">
                Request Summary
              </h3>
              <p className="font-[Outfit] font-bold text-[#17131D]">{request.patientReferenceName}</p>
              <p className="leading-relaxed text-[#4B4453]">{request.description}</p>
              <p className="flex items-start gap-2 pt-1 text-xs text-[#4B4453]">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D7193F]" />
                <span>
                  {request.hospitalName} · {request.hospitalLocation}, {request.hospitalCity}
                  {request.lat != null && request.lng != null && (
                    <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-[#DCFCE7] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#166534]">
                      <Crosshair className="h-2.5 w-2.5" />
                      Exact GPS ({request.lat.toFixed(4)}, {request.lng.toFixed(4)})
                    </span>
                  )}
                </span>
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-2">
                {onOpenMap && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenMap(request);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#310817]/20 bg-white px-3 py-1.5 text-xs font-semibold text-[#310817] hover:border-[#D7193F] hover:text-[#D7193F]"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Route on Map
                  </button>
                )}
                {onOpenChat && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenChat(
                        {
                          uid: request.requesterId || request.id,
                          name: request.requesterName,
                          role: 'requester',
                          bloodGroup: request.bloodGroup,
                          refId: request.id,
                          isDemo: request.isDemo,
                        },
                        `Request ${request.id} (${request.hospitalName})`,
                        request.bloodGroup,
                      );
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#16A34A]/30 bg-[#F0FDF4] px-3 py-1.5 text-xs font-semibold text-[#166534] hover:bg-[#16A34A] hover:text-white"
                  >
                    <MessageSquareLock className="h-3.5 w-3.5" />
                    Encrypted Chat
                  </button>
                )}
                {canAccessLiveTools && (
                  <button
                    type="button"
                    disabled={downloadingPdf}
                    onClick={() => void handleDownloadPDF()}
                    className="dl-btn-primary inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
                  >
                    {downloadingPdf ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FileDown className="h-3.5 w-3.5" />
                    )}
                    {downloadingPdf ? 'Generating...' : 'Download AABDF PDF'}
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-[#E9DCE3] bg-white p-4 text-sm">
              <h3 className="text-xs font-semibold tracking-wide text-[#6A5F72] uppercase">
                Requester Contact Details
              </h3>
              <p className="mt-1.5 font-[Outfit] font-bold text-[#17131D]">{request.requesterName}</p>
              {permissions.canSeeRequesterContact && request.requesterContactPhone ? (
                <div className="mt-2.5 space-y-2.5 text-xs text-[#3E3548]">
                  <div className="space-y-1">
                    <p className="flex items-center gap-2">
                      <Phone className="h-3.5 w-3.5 text-[#16A34A]" />
                      <span className="font-mono font-semibold">{request.requesterContactPhone}</span>
                    </p>
                    {request.requesterContactEmail && (
                      <p className="flex items-center gap-2">
                        <Mail className="h-3.5 w-3.5 text-[#16A34A]" />
                        <span>{request.requesterContactEmail}</span>
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <a
                      href={`tel:${request.requesterContactPhone}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-2.5 py-1.5 font-semibold text-white hover:bg-[#15803D]"
                    >
                      <Phone className="h-3 w-3" />
                      Call
                    </a>
                    <a
                      href={`sms:${request.requesterContactPhone}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-semibold text-[#310817] hover:bg-[#FFF8F4]"
                    >
                      <MessageSquare className="h-3 w-3" />
                      SMS
                    </a>
                    <a
                      href={`https://wa.me/${formatWhatsAppDigits(request.requesterContactPhone)}?text=${encodeURIComponent(
                        `Hello, I accepted blood request ${request.id} (${request.bloodGroup}) for ${request.hospitalName}.`,
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] px-2.5 py-1.5 font-semibold text-white hover:bg-[#1DA851]"
                    >
                      <MessageCircle className="h-3 w-3" />
                      WhatsApp
                    </a>
                    {onOpenChat && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenChat(
                            {
                              uid: request.requesterId || request.id,
                              name: request.requesterName,
                              role: 'requester',
                              bloodGroup: request.bloodGroup,
                              refId: request.id,
                              isDemo: request.isDemo,
                            },
                            `Request ${request.id} (${request.hospitalName})`,
                            request.bloodGroup,
                          );
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#16A34A]/30 bg-[#F0FDF4] px-2.5 py-1.5 font-semibold text-[#166534] hover:bg-[#16A34A] hover:text-white"
                      >
                        <MessageSquareLock className="h-3 w-3" />
                        Chat
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-xs leading-relaxed text-[#6A5F72]">
                  Phone and email remain private until you accept this coordination request. You can
                  still message securely via Encrypted Chat.
                </p>
              )}
            </div>
          </div>

          {canAccessLiveTools && user && (
            <LiveLocationSharingPanel
              request={request}
              user={user}
              myRole={myLiveRole}
              acceptedResponses={acceptedResponses}
              onDownloadPDF={handleDownloadPDF}
              downloadingPdf={downloadingPdf}
              onLocationsChange={setLiveLocations}
            />
          )}

          {!isClosed && (!user || request.requesterId !== user.id) && (
            <div className="rounded-2xl border border-[#E9DCE3] bg-white p-5">
              <h3 className="font-[Outfit] text-sm font-bold text-[#17131D]">
                Respond as a Registered Donor
              </h3>
              {!user ? (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[#6A5F72]">
                    Sign in with a donor account to accept or decline this coordination request.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate('auth');
                    }}
                    className="dl-btn-primary cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold text-white"
                  >
                    Sign in to respond
                  </button>
                </div>
              ) : !donorProfile ? (
                <div className="mt-3 space-y-3">
                  <p className="text-xs text-[#6A5F72]">
                    Quickly enter your donor details to accept immediately and unlock contact
                    details &amp; live Google Maps sharing — or{' '}
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigate('donor-register');
                      }}
                      className="cursor-pointer font-semibold text-[#D7193F] underline"
                    >
                      complete the full donor form
                    </button>
                    .
                  </p>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#5C5364]">
                        Blood Group
                      </label>
                      <select
                        value={quickGroup}
                        onChange={(e) => setQuickGroup(e.target.value as BloodGroup)}
                        className="w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-2.5 py-2 text-xs font-semibold text-[#17131D] focus:border-[#D7193F] focus:outline-none"
                      >
                        {BLOOD_GROUPS.map((bg) => (
                          <option key={bg} value={bg}>
                            {bg}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#5C5364]">
                        Mobile *
                      </label>
                      <input
                        type="tel"
                        value={quickMobile}
                        onChange={(e) => setQuickMobile(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-2.5 py-2 text-xs text-[#17131D] focus:border-[#D7193F] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#5C5364]">
                        Age (18–65)
                      </label>
                      <input
                        type="number"
                        min={18}
                        max={65}
                        value={quickAge}
                        onChange={(e) => setQuickAge(e.target.value)}
                        className="w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-2.5 py-2 text-xs text-[#17131D] focus:border-[#D7193F] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#5C5364]">
                        City / Area
                      </label>
                      <input
                        type="text"
                        value={quickCity}
                        onChange={(e) => setQuickCity(e.target.value)}
                        placeholder="City"
                        className="w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-2.5 py-2 text-xs text-[#17131D] focus:border-[#D7193F] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={quickSaving}
                      onClick={() => void handleQuickAcceptWithoutProfile()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#16A34A] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#15803D] disabled:opacity-60"
                    >
                      {quickSaving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      {quickSaving ? 'Saving...' : 'Save & Accept Request'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 space-y-3">
                  {myResponse && (
                    <p className="text-xs text-[#4B4453]">
                      Your current response:{' '}
                      <strong className="text-[#17131D]">{myResponse.status}</strong> (you may
                      update it below).
                    </p>
                  )}
                  <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Optional note (e.g. preferred blood bank visit window)..."
                    className="w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3 py-2 text-sm text-[#17131D] focus:border-[#D7193F] focus:bg-white focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleRespond('Accepted')}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#16A34A] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#15803D] disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Accept Request
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleRespond('Declined')}
                      className="cursor-pointer rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-4 py-2 text-xs font-semibold text-[#4B4453] hover:bg-[#F8E8DC] disabled:opacity-60"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <h3 className="font-[Outfit] text-sm font-bold text-[#17131D]">
              Donor Response Tracking ({responses.length})
            </h3>
            {responses.length === 0 ? (
              <p className="mt-2 rounded-2xl border border-dashed border-[#D6C5CE] bg-white p-4 text-xs text-[#6A5F72]">
                No donor responses logged yet. Matching available donors are listed below.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[#F0E5EB] rounded-2xl border border-[#E9DCE3] bg-white">
                {responses.map((resp) => (
                  <div key={resp.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-semibold text-[#17131D]">{resp.donorName}</span>
                        <span className="font-mono text-xs font-bold text-[#D7193F]">
                          {resp.donorBloodGroup}
                        </span>
                        <span className="text-xs text-[#6A5F72]">
                          · {resp.donorCity} · {formatRelativeTime(resp.updatedAt)}
                        </span>
                      </p>
                      {resp.note && (
                        <p className="mt-1 text-xs leading-relaxed text-[#4B4453]">{resp.note}</p>
                      )}
                      {resp.donorContact && (
                        <div className="mt-2 space-y-1.5">
                          <p className="flex flex-wrap items-center gap-3 text-xs text-[#166534]">
                            <span className="font-mono font-semibold">{resp.donorContact.mobile}</span>
                            <span>{resp.donorContact.email}</span>
                            <span>Prefers {resp.donorContact.preferredContact}</span>
                            {resp.donorContact.area && <span>{resp.donorContact.area}</span>}
                          </p>
                          {resp.status === 'Accepted' && resp.donorContact.mobile && (
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <a
                                href={`tel:${resp.donorContact.mobile}`}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-2 py-1 font-semibold text-white hover:bg-[#15803D]"
                              >
                                <Phone className="h-3 w-3" />
                                Call
                              </a>
                              <a
                                href={`sms:${resp.donorContact.mobile}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2 py-1 font-semibold text-[#310817] hover:bg-[#FFF8F4]"
                              >
                                <MessageSquare className="h-3 w-3" />
                                SMS
                              </a>
                              <a
                                href={`https://wa.me/${formatWhatsAppDigits(resp.donorContact.mobile)}?text=${encodeURIComponent(
                                  `Hello ${resp.donorName}, thank you for accepting blood request ${request.id} (${request.bloodGroup}) at ${request.hospitalName}.`,
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] px-2 py-1 font-semibold text-white hover:bg-[#1DA851]"
                              >
                                <MessageCircle className="h-3 w-3" />
                                WhatsApp
                              </a>
                              {onOpenChat && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onOpenChat(
                                      {
                                        uid: resp.donorOwnerId || resp.id,
                                        name: resp.donorName,
                                        role: 'donor',
                                        bloodGroup: resp.donorBloodGroup,
                                        refId: resp.donorId,
                                        isDemo: request.isDemo,
                                      },
                                      `Request ${request.id} (${resp.donorBloodGroup})`,
                                      resp.donorBloodGroup,
                                    );
                                  }}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#16A34A]/30 bg-[#F0FDF4] px-2 py-1 font-semibold text-[#166534] hover:bg-[#16A34A] hover:text-white"
                                >
                                  <MessageSquareLock className="h-3 w-3" />
                                  Encrypted Chat
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <span
                      className={`shrink-0 self-start rounded-lg px-2.5 py-1 text-xs font-semibold ${
                        resp.status === 'Accepted'
                          ? 'bg-[#F0FDF4] text-[#166534]'
                          : resp.status === 'Declined'
                            ? 'bg-[#F8F6F9] text-[#6A5F72]'
                            : 'bg-[#F5F3FF] text-[#4C1D95]'
                      }`}
                    >
                      {resp.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3 className="font-[Outfit] text-sm font-bold text-[#17131D]">
              Potentially Matching Available Donors ({matchingDonors.length})
            </h3>
            <p className="mt-0.5 text-xs text-[#6A5F72]">
              Awareness matching only — blood bank staff must confirm compatibility prior to donation.
            </p>
            {matchingDonors.length === 0 ? (
              <p className="mt-2 text-xs text-[#6A5F72]">
                No currently available compatible donors listed yet.
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {matchingDonors.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[#E9DCE3] bg-white px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#17131D]">
                        {d.displayName}{' '}
                        <span className="font-mono text-xs font-bold text-[#D7193F]">
                          {d.bloodGroup}
                        </span>
                      </p>
                      <p className="text-xs text-[#6A5F72]">
                        {d.district}, {d.city} · {d.matchType === 'exact' ? 'Exact' : 'Compatible'}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {onOpenChat && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenChat(
                              {
                                uid: d.ownerId || d.id,
                                name: d.displayName,
                                role: 'donor',
                                bloodGroup: d.bloodGroup,
                                refId: d.id,
                                isDemo: d.isDemo,
                              },
                              `Request ${request.id} (${d.bloodGroup})`,
                              d.bloodGroup,
                            );
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#16A34A]/30 bg-[#F0FDF4] px-2.5 py-1.5 text-xs font-semibold text-[#166534] hover:bg-[#16A34A] hover:text-white"
                        >
                          <MessageSquareLock className="h-3 w-3" />
                          Chat
                        </button>
                      )}
                      {permissions.canInvite && !isClosed ? (
                        d.alreadyResponded ? (
                          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#6A5F72]">
                            <UserCheck className="h-3.5 w-3.5" />
                            Logged
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleInvite(d.id)}
                            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-[#D7193F]/40 bg-[#FFF8F4] px-3 py-1.5 text-xs font-semibold text-[#D7193F] hover:bg-[#310817] hover:text-white"
                          >
                            <Send className="h-3 w-3" />
                            Invite
                          </button>
                        )
                      ) : (
                        <span className="shrink-0 font-mono text-[11px] text-[#6A5F72]">{d.id}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
