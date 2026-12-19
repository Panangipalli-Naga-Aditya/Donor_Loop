import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  FileDown,
  Inbox,
  Lock,
  MapPin,
  MessageCircle,
  MessageSquare,
  MessageSquareLock,
  Phone,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserCog,
  Users,
  XCircle,
} from 'lucide-react';
import {
  adminDeleteRequest,
  adminResolveMessage,
  adminSeedDemoData,
  adminVerifyDonor,
  getAdminOverview,
  getDonorWorkspaceData,
  getMyRequests,
  isRequestClosed,
  isRequestReadyToClose,
  respondToBloodRequest,
  subscribeToMyRequests,
  updateDonorAvailability,
  updateRequestStatus,
} from '../lib/firestoreData';
import { generateAABDFReportPDF } from '../lib/aabdfReport';
import {
  formatRelativeTime,
  formatShortDate,
  getStatusStyle,
  getUrgencyStyle,
  REQUEST_STATUSES,
} from '../lib/compatibility';
import type {
  ActivityLog,
  BloodGroup,
  BloodRequestItem,
  ChatParticipantMeta,
  ContactMessage,
  DonorProfile,
  DonorResponseItem,
  MapRouteTarget,
  PageRoute,
  RequestStatus,
  SafeUser,
} from '../types';
import { AccountSettingsModal } from '../components/AccountSettingsModal';
import { useAuth } from '../components/AuthContext';
import { RequestDetailModal } from '../components/RequestDetailModal';
import { useToast } from '../components/ToastContext';

interface DashboardPageProps {
  onNavigate: (page: PageRoute, opts?: { authTab?: 'login' | 'register' | 'admin' }) => void;
  onStatsChanged: () => void;
  onOpenMap?: (target: MapRouteTarget) => void;
  onOpenChat?: (peer: ChatParticipantMeta, subject: string, bloodGroup?: BloodGroup) => void;
}

interface AdminOverviewData {
  summary: {
    totalUsers: number;
    totalDonors: number;
    availableDonors: number;
    totalRequests: number;
    activeRequests: number;
    fulfilledRequests: number;
    totalResponses: number;
    acceptedResponses: number;
    openMessages: number;
  };
  analytics: {
    bloodGroupDistribution: Array<{
      bloodGroup: string;
      donors: number;
      available: number;
      requests: number;
    }>;
    statusDistribution: Array<{ status: string; count: number }>;
    urgencyDistribution: Array<{ urgency: string; count: number }>;
  };
  users: SafeUser[];
  donors: DonorProfile[];
  requests: BloodRequestItem[];
  messages: ContactMessage[];
  activityLog: ActivityLog[];
}

const CHART_COLORS = ['#D7193F', '#7C3AED', '#FF4D6D', '#16A34A', '#310817', '#F59E0B'];

export function DashboardPage({
  onNavigate,
  onStatsChanged,
  onOpenMap,
  onOpenChat,
}: DashboardPageProps) {
  const { user, donorProfile, setDonorProfile } = useAuth();
  const { showToast } = useToast();
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);

  const [donorMatches, setDonorMatches] = useState<BloodRequestItem[]>([]);
  const [donorResponses, setDonorResponses] = useState<DonorResponseItem[]>([]);
  const [myRequests, setMyRequests] = useState<BloodRequestItem[]>([]);
  const [adminData, setAdminData] = useState<AdminOverviewData | null>(null);
  const [adminTab, setAdminTab] = useState<
    'analytics' | 'donors' | 'requests' | 'users' | 'messages' | 'activity'
  >('analytics');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const [seeding, setSeeding] = useState(false);
  const [respondingKey, setRespondingKey] = useState<string | null>(null);

  const handleDonorDecision = async (
    requestId: string,
    decision: 'Accepted' | 'Declined',
  ) => {
    if (!user || !donorProfile) return;
    setRespondingKey(`${requestId}:${decision}`);
    try {
      const result = await respondToBloodRequest(requestId, user, donorProfile, decision, '');
      showToast(
        decision === 'Accepted' ? 'success' : 'info',
        decision === 'Accepted' ? `Accepted ${requestId}` : `Declined ${requestId}`,
        decision === 'Accepted'
          ? result.targetReached
            ? `Target reached (${result.acceptedCount}/${result.unitsRequired} confirmed) — ready for closure.`
            : 'Requester contact details are now unlocked when you open the request.'
          : 'You can change your response anytime from your dashboard.',
      );
      onStatsChanged();
      await loadWorkspace();
    } catch (err) {
      showToast('error', 'Could not save response', err instanceof Error ? err.message : undefined);
    } finally {
      setRespondingKey(null);
    }
  };

  const loadWorkspace = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      if (user.role === 'admin') {
        const res = await getAdminOverview();
        setAdminData(res);
      } else if (user.role === 'donor') {
        const [dRes, myReqs] = await Promise.all([
          getDonorWorkspaceData(user.id, donorProfile),
          getMyRequests(user.id),
        ]);
        setDonorResponses(dRes.responses);
        setDonorMatches(dRes.matchingRequests);
        setMyRequests(myReqs);
      } else {
        const myReqs = await getMyRequests(user.id);
        setMyRequests(myReqs);
      }
    } catch (err) {
      showToast('error', 'Failed to load dashboard', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [user, donorProfile, showToast]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  // Real-time refresh for requester's submitted requests & donor acceptances
  useEffect(() => {
    if (!user || user.role === 'admin') return;
    const unsub = subscribeToMyRequests(user.id, () => {
      void loadWorkspace();
    });
    return () => unsub();
  }, [user, loadWorkspace]);

  const handleToggleAvailability = async () => {
    if (!donorProfile) return;
    const next =
      donorProfile.availability === 'Available' ? 'Temporarily Unavailable' : 'Available';
    try {
      await updateDonorAvailability(donorProfile.id, { availability: next, isActive: true });
      setDonorProfile({ ...donorProfile, availability: next, isActive: true });
      onStatsChanged();
      showToast('success', 'Availability updated', `You are now marked as ${next}.`);
    } catch (err) {
      showToast('error', 'Update failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleStatusUpdate = async (reqId: string, status: RequestStatus) => {
    if (!user) return;
    try {
      await updateRequestStatus(reqId, status, user);
      showToast('success', 'Request updated', `${reqId} → ${status}`);
      onStatsChanged();
      await loadWorkspace();
    } catch (err) {
      showToast('error', 'Update failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleDeleteRequest = async (reqId: string) => {
    try {
      await adminDeleteRequest(reqId);
      showToast('info', 'Request deleted', `${reqId} removed from coordination list.`);
      onStatsChanged();
      await loadWorkspace();
    } catch (err) {
      showToast('error', 'Delete failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleVerifyDonor = async (donorId: string, verified: boolean) => {
    try {
      await adminVerifyDonor(donorId, verified);
      showToast('success', verified ? 'Donor verified' : 'Verification removed', donorId);
      onStatsChanged();
      await loadWorkspace();
    } catch (err) {
      showToast('error', 'Action failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleResolveMessage = async (msgId: string, resolved: boolean) => {
    try {
      await adminResolveMessage(msgId, resolved);
      showToast('success', resolved ? 'Inquiry resolved' : 'Inquiry reopened');
      await loadWorkspace();
    } catch (err) {
      showToast('error', 'Action failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleSeedDemo = async () => {
    if (!user || user.role !== 'admin') return;
    setSeeding(true);
    try {
      const count = await adminSeedDemoData(user);
      showToast('success', 'Sample data loaded', `Added ${count} demonstration records to Firestore.`);
      onStatsChanged();
      await loadWorkspace();
    } catch (err) {
      showToast('error', 'Seeding failed', err instanceof Error ? err.message : undefined);
    } finally {
      setSeeding(false);
    }
  };

  if (!user) {
    return (
      <div className="dl-hero-canvas -mt-20 min-h-[calc(100vh-140px)] pt-32 pb-20">
        <div className="mx-auto max-w-xl px-4 text-center">
          <div className="dl-glass-panel rounded-3xl p-10 text-[#FFF8F4]">
            <h1 className="font-[Outfit] text-3xl font-extrabold">
              Sign in to access your dashboard
            </h1>
            <p className="mt-2.5 text-sm text-[#D8C7F2]/80">
              Your workspace adapts automatically to your Donor, Requester, or Administrator role.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('auth', { authTab: 'login' })}
              className="dl-btn-primary mt-7 cursor-pointer rounded-2xl px-6 py-3.5 text-sm font-bold text-white"
            >
              Sign in
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#FFF8F4]">
      {/* Dramatic Dashboard Header */}
      <div className="dl-dark-band -mt-20 pt-28 pb-12 text-[#FFF8F4]">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 px-4 sm:px-6 md:flex-row md:items-end lg:px-8">
          <div>
            <p className="text-xs font-semibold tracking-[0.12em] text-[#FF8298] uppercase">
              {user.role === 'admin'
                ? 'Administrator Console'
                : user.role === 'donor'
                  ? 'Donor Workspace'
                  : 'Requester Workspace'}
              {user.isDemo ? ' · Fictional Demo Session' : ''}
            </p>
            <h1 className="mt-2 font-[Outfit] text-3xl font-extrabold text-[#FFF8F4] sm:text-4xl">
              Welcome, {user.fullName}
            </h1>
            <p className="mt-1.5 text-xs text-[#D8C7F2]/80">
              {user.email} · {user.city}, {user.state}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('map-finder')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#F8E8DC]/24 bg-white/10 px-3.5 py-2.5 text-xs font-semibold text-[#FFF8F4] transition-colors hover:bg-white/18"
            >
              <MapPin className="h-3.5 w-3.5 text-[#FF8298]" />
              Map Finder
            </button>
            <button
              type="button"
              onClick={() => onNavigate('messages')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#4ade80]/35 bg-[#16A34A]/15 px-3.5 py-2.5 text-xs font-semibold text-[#86efac] transition-colors hover:bg-[#16A34A]/25"
            >
              <MessageSquareLock className="h-3.5 w-3.5" />
              Encrypted Chats
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#F8E8DC]/24 bg-white/10 px-4 py-2.5 text-xs font-semibold text-[#FFF8F4] transition-colors hover:bg-white/18"
            >
              <UserCog className="h-3.5 w-3.5" />
              Account Settings
            </button>
            {user.role === 'admin' && adminData && adminData.donors.length < 12 && (
              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleSeedDemo()}
                className="cursor-pointer rounded-xl border border-[#FF8298]/50 bg-[#FF4D6D]/20 px-4 py-2.5 text-xs font-semibold text-[#FFF8F4] transition-colors hover:bg-[#FF4D6D]/35 disabled:opacity-60"
              >
                {seeding ? 'Syncing Roster...' : 'Sync Predefined Roster (18 records)'}
              </button>
            )}
            {user.role === 'donor' && (
              <button
                type="button"
                onClick={() => onNavigate('donor-register')}
                className="cursor-pointer rounded-xl border border-[#F8E8DC]/24 bg-white/10 px-4 py-2.5 text-xs font-semibold text-[#FFF8F4] transition-colors hover:bg-white/18"
              >
                {donorProfile ? 'Edit Donor Profile' : 'Complete Donor Profile'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('request-blood')}
              className="dl-btn-primary inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold text-white"
            >
              <Plus className="h-4 w-4" />
              New Blood Request
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-28 animate-pulse rounded-2xl border border-[#E9DCE3] bg-white"
              />
            ))}
          </div>
        ) : user.role === 'admin' && adminData ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[
                { label: 'Total Donors', value: adminData.summary.totalDonors, sub: `${adminData.summary.availableDonors} available`, icon: Users },
                { label: 'Blood Requests', value: adminData.summary.totalRequests, sub: `${adminData.summary.activeRequests} active`, icon: ClipboardList },
                { label: 'Accepted Responses', value: adminData.summary.acceptedResponses, sub: `${adminData.summary.totalResponses} total logged`, icon: UserCheck },
                { label: 'Open Inquiries', value: adminData.summary.openMessages, sub: `${adminData.summary.totalUsers} registered users`, icon: Inbox },
              ].map((k) => (
                <div
                  key={k.label}
                  className="rounded-2xl border border-[#E9DCE3] bg-white p-5 shadow-[0_8px_24px_-18px_rgba(49,8,23,0.25)]"
                >
                  <div className="flex items-center justify-between text-[#6A5F72]">
                    <span className="text-xs font-semibold">{k.label}</span>
                    <k.icon className="h-4 w-4 text-[#D7193F]" />
                  </div>
                  <p className="mt-2 font-[Outfit] text-3xl font-extrabold text-[#17131D] tabular-nums">
                    {k.value}
                  </p>
                  <p className="mt-1 text-xs text-[#6A5F72]">{k.sub}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5 rounded-2xl bg-[#F4ECEE] p-1.5">
              {[
                { id: 'analytics', label: 'Analytics' },
                { id: 'requests', label: `Requests (${adminData.requests.length})` },
                { id: 'donors', label: `Donors (${adminData.donors.length})` },
                { id: 'users', label: `Users (${adminData.users.length})` },
                { id: 'messages', label: `Inquiries (${adminData.messages.length})` },
                { id: 'activity', label: 'Activity Log' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setAdminTab(t.id as typeof adminTab)}
                  className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold transition-all ${
                    adminTab === t.id
                      ? 'bg-[#310817] text-[#FFF8F4] shadow-sm'
                      : 'text-[#5C5364] hover:text-[#17131D]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {adminTab === 'analytics' && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="rounded-3xl border border-[#E9DCE3] bg-white p-6 shadow-sm lg:col-span-8">
                  <h2 className="font-[Outfit] text-lg font-bold text-[#17131D]">
                    Available Donors vs Blood Requests by Group
                  </h2>
                  <p className="mt-0.5 text-xs text-[#6A5F72]">
                    Live snapshot from persisted coordination records
                  </p>
                  <div className="mt-5 h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={adminData.analytics.bloodGroupDistribution}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#F0E5EB" />
                        <XAxis dataKey="bloodGroup" tick={{ fill: '#4B4453', fontSize: 12 }} />
                        <YAxis allowDecimals={false} tick={{ fill: '#4B4453', fontSize: 12 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="available" name="Available Donors" fill="#310817" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="requests" name="Requests" fill="#FF4D6D" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-3xl border border-[#E9DCE3] bg-white p-6 shadow-sm lg:col-span-4">
                  <h2 className="font-[Outfit] text-lg font-bold text-[#17131D]">
                    Request Status Breakdown
                  </h2>
                  <p className="mt-0.5 text-xs text-[#6A5F72]">Across all tracked REQ records</p>
                  <div className="mt-5 h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={adminData.analytics.statusDistribution}
                          dataKey="count"
                          nameKey="status"
                          cx="50%"
                          cy="50%"
                          innerRadius={54}
                          outerRadius={84}
                          paddingAngle={3}
                        >
                          {adminData.analytics.statusDistribution.map((entry, idx) => (
                            <Cell key={entry.status} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            )}

            {adminTab === 'requests' && (
              <div className="overflow-hidden rounded-2xl border border-[#E9DCE3] bg-white shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[#E9DCE3] bg-[#310817] text-xs font-semibold text-[#F8E8DC]">
                      <tr>
                        <th className="px-4 py-3.5">ID</th>
                        <th className="px-4 py-3.5">Group / Units</th>
                        <th className="px-4 py-3.5">Confirmed</th>
                        <th className="px-4 py-3.5">Hospital</th>
                        <th className="px-4 py-3.5">Urgency</th>
                        <th className="px-4 py-3.5">Status</th>
                        <th className="px-4 py-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0E5EB]">
                      {adminData.requests.map((r) => {
                        const ready = isRequestReadyToClose(r);
                        return (
                          <tr key={r.id} className="hover:bg-[#FFF8F4]">
                            <td className="px-4 py-3.5 font-mono text-xs">{r.id}</td>
                            <td className="px-4 py-3.5 text-xs">
                              <span className="font-mono font-bold text-[#D7193F]">{r.bloodGroup}</span>{' '}
                              · <span className="tabular-nums">{r.unitsRequired}u</span>
                            </td>
                            <td className="px-4 py-3.5 text-xs">
                              <span
                                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-mono font-bold tabular-nums ${
                                  ready
                                    ? 'bg-[#DCFCE7] text-[#166534]'
                                    : 'bg-[#F8E8DC]/70 text-[#4B4453]'
                                }`}
                              >
                                {ready && <CheckCheck className="h-3 w-3" />}
                                {r.acceptedCount}/{r.unitsRequired}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-xs text-[#3E3548]">
                              {r.hospitalName}, {r.hospitalCity}
                            </td>
                            <td className="px-4 py-3.5 text-xs font-medium">{r.urgency}</td>
                            <td className="px-4 py-3.5">
                              <select
                                value={r.status}
                                aria-label={`Change status for ${r.id}`}
                                onChange={(e) =>
                                  void handleStatusUpdate(r.id, e.target.value as RequestStatus)
                                }
                                className="rounded-lg border border-[#E9DCE3] bg-white px-2.5 py-1 text-xs"
                              >
                                {REQUEST_STATUSES.map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <div className="inline-flex items-center gap-2">
                                {ready && (
                                  <button
                                    type="button"
                                    onClick={() => void handleStatusUpdate(r.id, 'Closed')}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#16A34A] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#15803D]"
                                  >
                                    <Lock className="h-3 w-3" />
                                    Close
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setSelectedRequestId(r.id)}
                                  className="cursor-pointer text-xs font-semibold text-[#D7193F]"
                                >
                                  View
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteRequest(r.id)}
                                  aria-label={`Delete ${r.id}`}
                                  className="cursor-pointer text-[#6A5F72] hover:text-[#D7193F]"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {adminTab === 'donors' && (
              <div className="overflow-hidden rounded-2xl border border-[#E9DCE3] bg-white shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[#E9DCE3] bg-[#310817] text-xs font-semibold text-[#F8E8DC]">
                      <tr>
                        <th className="px-4 py-3.5">Donor ID</th>
                        <th className="px-4 py-3.5">Full Name &amp; Contact</th>
                        <th className="px-4 py-3.5">Group</th>
                        <th className="px-4 py-3.5">Location</th>
                        <th className="px-4 py-3.5">Availability</th>
                        <th className="px-4 py-3.5 text-right">Verification</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0E5EB]">
                      {adminData.donors.map((d) => (
                        <tr key={d.id} className="hover:bg-[#FFF8F4]">
                          <td className="px-4 py-3.5 font-mono text-xs">{d.id}</td>
                          <td className="px-4 py-3.5 text-xs">
                            <p className="font-semibold text-[#17131D]">{d.fullName}</p>
                            <p className="text-[#6A5F72]">
                              {d.mobile} · {d.email}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs font-bold text-[#D7193F]">
                            {d.bloodGroup}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#4B4453]">
                            {d.area}, {d.city}
                          </td>
                          <td className="px-4 py-3.5 text-xs">{d.availability}</td>
                          <td className="px-4 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => void handleVerifyDonor(d.id, !d.verifiedByCoordinator)}
                              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold ${
                                d.verifiedByCoordinator
                                  ? 'bg-[#F0FDF4] text-[#166534]'
                                  : 'border border-[#E9DCE3] bg-white text-[#4B4453]'
                              }`}
                            >
                              {d.verifiedByCoordinator ? 'Verified' : 'Mark Verified'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {adminTab === 'users' && (
              <div className="overflow-hidden rounded-2xl border border-[#E9DCE3] bg-white shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[#E9DCE3] bg-[#310817] text-xs font-semibold text-[#F8E8DC]">
                      <tr>
                        <th className="px-4 py-3.5">Account ID</th>
                        <th className="px-4 py-3.5">Full Name</th>
                        <th className="px-4 py-3.5">Email &amp; Mobile</th>
                        <th className="px-4 py-3.5">Role</th>
                        <th className="px-4 py-3.5">City / State</th>
                        <th className="px-4 py-3.5">Joined</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0E5EB]">
                      {adminData.users.map((u) => (
                        <tr key={u.id} className="hover:bg-[#FFF8F4]">
                          <td className="px-4 py-3.5 font-mono text-xs text-[#6A5F72]">{u.id}</td>
                          <td className="px-4 py-3.5 font-semibold text-[#17131D]">
                            {u.fullName}
                            {u.isDemo && (
                              <span className="ml-2 text-xs font-normal text-[#6A5F72]">Demo</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#4B4453]">
                            <p>{u.email}</p>
                            {u.mobile && <p className="font-mono text-[#6A5F72]">{u.mobile}</p>}
                          </td>
                          <td className="px-4 py-3.5 text-xs font-semibold capitalize text-[#D7193F]">
                            {u.role}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#4B4453]">
                            {u.city}, {u.state}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#6A5F72]">
                            {formatShortDate(u.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {adminTab === 'messages' && (
              <div className="space-y-3">
                {adminData.messages.length === 0 ? (
                  <div className="rounded-2xl border border-[#E9DCE3] bg-white p-8 text-center text-sm text-[#6A5F72]">
                    No inquiries received yet.
                  </div>
                ) : (
                  adminData.messages.map((m) => (
                    <div
                      key={m.id}
                      className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E9DCE3] bg-white p-5 sm:flex-row sm:items-start"
                    >
                      <div>
                        <p className="font-mono text-xs text-[#6A5F72]">
                          {m.id} · {formatRelativeTime(m.createdAt)}
                        </p>
                        <h3 className="mt-1 font-[Outfit] text-base font-bold text-[#17131D]">
                          {m.subject}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#6A5F72]">
                          From {m.name} ({m.email})
                        </p>
                        <p className="mt-2 text-sm text-[#3E3548]">{m.message}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleResolveMessage(m.id, !m.resolved)}
                        className={`shrink-0 cursor-pointer rounded-xl px-3.5 py-2 text-xs font-semibold ${
                          m.resolved
                            ? 'bg-[#F0FDF4] text-[#166534]'
                            : 'border border-[#310817]/25 bg-white text-[#310817]'
                        }`}
                      >
                        {m.resolved ? 'Resolved' : 'Mark Resolved'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            {adminTab === 'activity' && (
              <div className="divide-y divide-[#F0E5EB] rounded-2xl border border-[#E9DCE3] bg-white">
                {adminData.activityLog.map((a) => (
                  <div key={a.id} className="flex items-start justify-between gap-4 px-5 py-3.5 text-sm">
                    <div className="flex items-start gap-2.5">
                      <Activity className="mt-0.5 h-4 w-4 shrink-0 text-[#D7193F]" />
                      <p className="text-[#3E3548]">
                        <strong className="font-semibold text-[#17131D]">{a.actorName}</strong>{' '}
                        <span className="text-xs text-[#6A5F72]">({a.actorRole})</span> — {a.action}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-[#6A5F72]">
                      {formatRelativeTime(a.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : user.role === 'donor' ? (
          <div className="space-y-7">
            {!donorProfile ? (
              <div className="dl-hero-canvas rounded-3xl p-7 text-[#FFF8F4] sm:flex sm:items-center sm:justify-between">
                <div>
                  <h2 className="font-[Outfit] text-xl font-bold">
                    Complete your donor profile to unlock matching requests
                  </h2>
                  <p className="mt-1 text-sm text-[#D8C7F2]/80">
                    Add your blood group, district, and contact preference to generate your DNR ID.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('donor-register')}
                  className="dl-btn-primary mt-4 cursor-pointer rounded-2xl px-5 py-3 text-sm font-bold text-white sm:mt-0"
                >
                  Register Profile Now
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="dl-hero-canvas rounded-3xl p-6 text-[#FFF8F4] shadow-xl lg:col-span-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-mono text-xs text-[#FF8298]">{donorProfile.id}</p>
                      <h2 className="mt-1 font-[Outfit] text-xl font-bold text-[#FFF8F4]">
                        {donorProfile.fullName}
                      </h2>
                      <p className="mt-0.5 text-xs text-[#D8C7F2]/80">
                        {donorProfile.area}, {donorProfile.city} · Prefers{' '}
                        {donorProfile.preferredContact}
                      </p>
                    </div>
                    <span className="inline-flex h-13 w-13 items-center justify-center rounded-2xl border border-[#F8E8DC]/20 bg-white/10 font-[Outfit] text-xl font-extrabold text-[#F8E8DC]">
                      {donorProfile.bloodGroup}
                    </span>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#F8E8DC]/14 pt-4">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                        donorProfile.availability === 'Available'
                          ? 'text-[#4ADE80]'
                          : 'text-[#FDBA74]'
                      }`}
                    >
                      {donorProfile.availability === 'Available' && (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      {donorProfile.availability}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleToggleAvailability()}
                      className="cursor-pointer rounded-xl border border-[#F8E8DC]/24 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-[#FFF8F4] hover:bg-white/20"
                    >
                      {donorProfile.availability === 'Available'
                        ? 'Pause Availability'
                        : 'Mark Available'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-4 lg:col-span-7">
                  {[
                    { label: 'Matching Requests', value: donorMatches.length, tone: 'bg-white' },
                    { label: 'Your Responses', value: donorResponses.length, tone: 'bg-[#D8C7F2]/35 border-[#C9B4EA]/60' },
                    { label: 'Completed', value: donorProfile.completedConnections, tone: 'bg-[#F8E8DC]/75' },
                  ].map((k) => (
                    <div
                      key={k.label}
                      className={`flex flex-col justify-center rounded-3xl border border-[#E9DCE3] p-5 ${k.tone}`}
                    >
                      <p className="text-xs font-semibold text-[#5C5364]">{k.label}</p>
                      <p className="mt-2 font-[Outfit] text-4xl font-extrabold text-[#17131D] tabular-nums">
                        {k.value}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h2 className="font-[Outfit] text-xl font-bold text-[#17131D]">
                Matching Open Requests ({donorMatches.length})
              </h2>
              <p className="text-xs text-[#6A5F72]">
                Based on initial ABO/Rh awareness matching. Final compatibility is verified by the
                hospital blood bank.
              </p>
              {donorMatches.length === 0 ? (
                <div className="mt-3 rounded-2xl border border-[#E9DCE3] bg-white p-8 text-center text-sm text-[#6A5F72]">
                  No active matching requests right now.
                </div>
              ) : (
                <div className="mt-3 space-y-3">
                  {donorMatches.map((r) => {
                    const isAccepting = respondingKey === `${r.id}:Accepted`;
                    const isDeclining = respondingKey === `${r.id}:Declined`;
                    return (
                      <div
                        key={r.id}
                        onClick={() => setSelectedRequestId(r.id)}
                        className="flex cursor-pointer flex-col justify-between gap-3 rounded-2xl border border-[#E9DCE3] bg-white p-5 transition-all hover:-translate-y-0.5 hover:border-[#D7193F]/45 hover:shadow-md sm:flex-row sm:items-center"
                      >
                        <div>
                          <p className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono text-[#6A5F72]">{r.id}</span>
                            <span className="font-mono font-bold text-[#D7193F]">
                              {r.bloodGroup} · {r.unitsRequired}u
                            </span>
                            <span
                              className={`rounded-lg border px-2 py-0.5 font-semibold ${getUrgencyStyle(r.urgency).bg} ${getUrgencyStyle(r.urgency).border} ${getUrgencyStyle(r.urgency).text}`}
                            >
                              {r.urgency}
                            </span>
                            <span className="text-[#6A5F72]">
                              {r.matchType === 'exact' ? 'Exact match' : 'Compatible group'}
                            </span>
                            {r.myResponse && (
                              <span
                                className={`rounded-lg px-2 py-0.5 font-semibold ${
                                  r.myResponse.status === 'Accepted'
                                    ? 'bg-[#DCFCE7] text-[#166534]'
                                    : r.myResponse.status === 'Declined'
                                      ? 'bg-[#F1F5F9] text-[#475569]'
                                      : 'bg-[#EDE9FE] text-[#5B21B6]'
                                }`}
                              >
                                {r.myResponse.status}
                              </span>
                            )}
                          </p>
                          <h3 className="mt-1 font-[Outfit] text-base font-bold text-[#17131D]">
                            {r.hospitalName}, {r.hospitalCity}
                          </h3>
                          <p className="text-xs text-[#6A5F72]">
                            Needed by {formatShortDate(r.requiredDate)}
                            {r.requesterName ? ` · Requested by ${r.requesterName}` : ''} ·{' '}
                            <span
                              className={`tabular-nums ${
                                isRequestReadyToClose(r) ? 'font-semibold text-[#166534]' : ''
                              }`}
                            >
                              {r.acceptedCount}/{r.unitsRequired} confirmed
                            </span>
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={Boolean(respondingKey)}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDonorDecision(r.id, 'Accepted');
                            }}
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition disabled:opacity-60 ${
                              r.myResponse?.status === 'Accepted'
                                ? 'bg-[#166534] text-white'
                                : 'bg-[#16A34A] text-white hover:bg-[#15803D]'
                            }`}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {isAccepting
                              ? 'Saving...'
                              : r.myResponse?.status === 'Accepted'
                                ? 'Accepted'
                                : 'Accept'}
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(respondingKey)}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDonorDecision(r.id, 'Declined');
                            }}
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition disabled:opacity-60 ${
                              r.myResponse?.status === 'Declined'
                                ? 'border-[#64748B] bg-[#475569] text-white'
                                : 'border-[#CBD5E1] bg-white text-[#475569] hover:border-[#D7193F] hover:text-[#D7193F]'
                            }`}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            {isDeclining
                              ? 'Saving...'
                              : r.myResponse?.status === 'Declined'
                                ? 'Declined'
                                : 'Decline'}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedRequestId(r.id);
                            }}
                            className="cursor-pointer rounded-xl border border-[#310817]/20 bg-[#FFF8F4] px-3 py-2 text-xs font-semibold text-[#310817] hover:bg-[#310817] hover:text-white"
                          >
                            Details
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <h2 className="font-[Outfit] text-xl font-bold text-[#17131D]">
                Your Response History ({donorResponses.length})
              </h2>
              {donorResponses.length === 0 ? (
                <p className="mt-2 rounded-2xl border border-[#E9DCE3] bg-white p-6 text-sm text-[#6A5F72]">
                  You haven&rsquo;t responded to any requests yet.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-[#F0E5EB] rounded-2xl border border-[#E9DCE3] bg-white">
                  {donorResponses.map((resp) => (
                    <div
                      key={resp.id}
                      onClick={() => setSelectedRequestId(resp.requestId)}
                      className="flex cursor-pointer items-center justify-between gap-4 px-5 py-4 hover:bg-[#FFF8F4]"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#17131D]">
                          {resp.requestId}{' '}
                          <span className="font-mono text-xs text-[#D7193F]">
                            {resp.request?.bloodGroup || ''}
                          </span>
                        </p>
                        <p className="text-xs text-[#6A5F72]">
                          {resp.request
                            ? `${resp.request.hospitalName}, ${resp.request.hospitalCity}`
                            : 'Request details'}{' '}
                          · {formatRelativeTime(resp.updatedAt)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {resp.status === 'Accepted' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedRequestId(resp.requestId);
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#16A34A] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#15803D]"
                          >
                            <FileDown className="h-3 w-3" />
                            Track &amp; PDF
                          </button>
                        )}
                        <span
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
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
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[
                { label: 'Total Requests', value: myRequests.length },
                {
                  label: 'Active Requests',
                  value: myRequests.filter((r) =>
                    ['Pending', 'Matched', 'In Progress'].includes(r.status),
                  ).length,
                },
                {
                  label: 'Accepted Donors',
                  value: myRequests.reduce((sum, r) => sum + r.acceptedCount, 0),
                },
                {
                  label: 'Fulfilled / Closed',
                  value: myRequests.filter((r) => ['Fulfilled', 'Closed'].includes(r.status))
                    .length,
                },
              ].map((k) => (
                <div key={k.label} className="rounded-2xl border border-[#E9DCE3] bg-white p-5">
                  <p className="text-xs font-semibold text-[#6A5F72]">{k.label}</p>
                  <p className="mt-2 font-[Outfit] text-4xl font-extrabold text-[#17131D] tabular-nums">
                    {k.value}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between">
              <h2 className="font-[Outfit] text-xl font-bold text-[#17131D]">
                Your Submitted Blood Requests
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('find-donors')}
                className="cursor-pointer text-xs font-semibold text-[#D7193F] hover:underline"
              >
                Browse Donor Directory
              </button>
            </div>

            {myRequests.length === 0 ? (
              <div className="rounded-3xl border border-[#E9DCE3] bg-white p-12 text-center">
                <ShieldCheck className="mx-auto h-10 w-10 text-[#9F92A8]" />
                <p className="mt-3 font-[Outfit] text-lg font-bold text-[#17131D]">
                  No requests submitted yet
                </p>
                <p className="mt-1 text-sm text-[#6A5F72]">
                  Create your first blood request to discover potentially matching donors and track
                  responses.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('request-blood')}
                  className="dl-btn-primary mt-5 cursor-pointer rounded-2xl px-6 py-3 text-sm font-bold text-white"
                >
                  Create Blood Request
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {myRequests.map((r) => {
                  const sStyle = getStatusStyle(r.status);
                  const acceptedList = (r.responses || []).filter((x) => x.status === 'Accepted');
                  const isClosed = isRequestClosed(r.status);
                  const readyToClose = isRequestReadyToClose(r);
                  const confirmedPct = Math.min(
                    100,
                    Math.round((r.acceptedCount / Math.max(1, r.unitsRequired)) * 100),
                  );
                  const remainingNeeded = Math.max(0, r.unitsRequired - r.acceptedCount);
                  return (
                    <article
                      key={r.id}
                      className={`rounded-2xl border bg-white p-6 shadow-sm ${
                        readyToClose ? 'border-[#86EFAC]' : 'border-[#E9DCE3]'
                      }`}
                    >
                      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-semibold text-[#6A5F72]">{r.id}</span>
                            <span className="font-mono font-bold text-[#D7193F]">
                              {r.bloodGroup} · {r.unitsRequired}u
                            </span>
                            <span
                              className={`rounded-lg border px-2 py-0.5 font-semibold ${sStyle.bg} ${sStyle.border} ${sStyle.text}`}
                            >
                              {r.status}
                            </span>
                            {readyToClose && (
                              <span className="inline-flex items-center gap-1 rounded-lg border border-[#86EFAC] bg-[#DCFCE7] px-2 py-0.5 font-semibold text-[#166534]">
                                <CheckCheck className="h-3 w-3" />
                                Ready to Close
                              </span>
                            )}
                            <span className="text-[#6A5F72]">{r.urgency}</span>
                          </div>
                          <h3 className="mt-1.5 font-[Outfit] text-lg font-bold text-[#17131D]">
                            {r.patientReferenceName}
                          </h3>
                          <p className="mt-0.5 text-xs text-[#6A5F72]">
                            {r.hospitalName}, {r.hospitalCity} · Needed{' '}
                            {formatShortDate(r.requiredDate)}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={r.status}
                            aria-label={`Update status for ${r.id}`}
                            onChange={(e) =>
                              void handleStatusUpdate(r.id, e.target.value as RequestStatus)
                            }
                            className="rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3 py-2 text-xs font-medium"
                          >
                            {REQUEST_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => setSelectedRequestId(r.id)}
                            className="cursor-pointer rounded-xl bg-[#310817] px-4 py-2 text-xs font-bold text-[#FFF8F4] hover:bg-[#190D27]"
                          >
                            Manage &amp; Invite
                          </button>
                        </div>
                      </div>

                      <div
                        className={`mt-4 rounded-xl border p-3.5 ${
                          readyToClose
                            ? 'border-[#86EFAC] bg-[#F0FDF4]'
                            : isClosed
                              ? 'border-[#CBD5E1] bg-[#F8FAFC]'
                              : 'border-[#F0E5EB] bg-[#FFF8F4]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#17131D]">
                            {isClosed
                              ? `Request ${r.status}`
                              : readyToClose
                                ? 'Enough donors confirmed — you can close this request now'
                                : `Waiting for ${remainingNeeded} more confirmed ${remainingNeeded === 1 ? 'donor' : 'donors'}`}
                          </span>
                          <span
                            className={`font-mono font-bold tabular-nums ${
                              readyToClose || isClosed ? 'text-[#166534]' : 'text-[#D7193F]'
                            }`}
                          >
                            {r.acceptedCount} / {r.unitsRequired} confirmed
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E9DCE3]/80">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              readyToClose || isClosed
                                ? 'bg-gradient-to-r from-[#16A34A] to-[#22C55E]'
                                : 'bg-gradient-to-r from-[#D7193F] to-[#FF4D6D]'
                            }`}
                            style={{ width: `${confirmedPct}%` }}
                          />
                        </div>
                        {!isClosed && (
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={!readyToClose}
                              onClick={() => void handleStatusUpdate(r.id, 'Fulfilled')}
                              title={
                                readyToClose
                                  ? 'Mark this request as fulfilled'
                                  : `Requires ${remainingNeeded} more confirmed donor(s)`
                              }
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#16A34A] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#15803D] disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              <CheckCheck className="h-3.5 w-3.5" />
                              Mark Fulfilled
                            </button>
                            <button
                              type="button"
                              disabled={!readyToClose}
                              onClick={() => void handleStatusUpdate(r.id, 'Closed')}
                              title={
                                readyToClose
                                  ? 'Close this request now that enough donors are confirmed'
                                  : `Requires ${remainingNeeded} more confirmed donor(s)`
                              }
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#310817] px-3 py-1.5 text-xs font-bold text-[#FFF8F4] transition hover:bg-[#190D27] disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              <Lock className="h-3.5 w-3.5" />
                              Close Request
                            </button>
                          </div>
                        )}
                      </div>

                      {acceptedList.length > 0 && (
                        <div className="mt-4 rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-[#166534]">
                              Accepted Donor Contacts ({acceptedList.length})
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setSelectedRequestId(r.id)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#16A34A]/35 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#166534] hover:bg-[#DCFCE7]"
                              >
                                <MapPin className="h-3 w-3" />
                                Live Map Sharing
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  void generateAABDFReportPDF({
                                    request: r,
                                    acceptedResponses: acceptedList,
                                    generatedBy: user,
                                  })
                                    .then((fileName) =>
                                      showToast(
                                        'success',
                                        'AABDF PDF Downloaded',
                                        `Saved ${fileName} with Google Maps link.`,
                                      ),
                                    )
                                    .catch((err) =>
                                      showToast(
                                        'error',
                                        'PDF generation failed',
                                        err instanceof Error ? err.message : undefined,
                                      ),
                                    );
                                }}
                                className="dl-btn-primary inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold text-white"
                              >
                                <FileDown className="h-3 w-3" />
                                Download AABDF PDF
                              </button>
                            </div>
                          </div>
                          <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            {acceptedList.map((a) => {
                              const rawPhone = a.donorContact?.mobile || '';
                              const waDigits = rawPhone.replace(/\D/g, '');
                              const waNumber = waDigits.length === 10 ? `91${waDigits}` : waDigits;
                              return (
                                <div
                                  key={a.id}
                                  className="rounded-xl border border-[#BBF7D0] bg-white p-3 text-xs text-[#17131D]"
                                >
                                  <p className="font-semibold">
                                    {a.donorName}{' '}
                                    <span className="font-mono text-[#D7193F]">
                                      ({a.donorBloodGroup})
                                    </span>
                                  </p>
                                  {a.donorContact && (
                                    <p className="mt-0.5 font-mono text-[11px] text-[#166534]">
                                      {a.donorContact.mobile} · {a.donorContact.email}
                                    </p>
                                  )}
                                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                                    {rawPhone && (
                                      <>
                                        <a
                                          href={`tel:${rawPhone}`}
                                          className="inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-2 py-1 font-semibold text-white hover:bg-[#15803D]"
                                        >
                                          <Phone className="h-3 w-3" />
                                          Call
                                        </a>
                                        <a
                                          href={`sms:${rawPhone}`}
                                          className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2 py-1 font-semibold text-[#310817] hover:bg-[#FFF8F4]"
                                        >
                                          <MessageSquare className="h-3 w-3" />
                                          SMS
                                        </a>
                                        <a
                                          href={`https://wa.me/${waNumber}?text=${encodeURIComponent(
                                            `Hello ${a.donorName}, thank you for accepting blood request ${r.id} (${r.bloodGroup}) at ${r.hospitalName}.`,
                                          )}`}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] px-2 py-1 font-semibold text-white hover:bg-[#1DA851]"
                                        >
                                          <MessageCircle className="h-3 w-3" />
                                          WhatsApp
                                        </a>
                                      </>
                                    )}
                                    {onOpenChat && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onOpenChat(
                                            {
                                              uid: a.donorOwnerId || a.id,
                                              name: a.donorName,
                                              role: 'donor',
                                              bloodGroup: a.donorBloodGroup,
                                              refId: a.donorId,
                                              isDemo: r.isDemo,
                                            },
                                            `Request ${r.id} (${a.donorBloodGroup})`,
                                            a.donorBloodGroup,
                                          )
                                        }
                                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#16A34A]/30 bg-[#F0FDF4] px-2 py-1 font-semibold text-[#166534] hover:bg-[#16A34A] hover:text-white"
                                      >
                                        <MessageSquareLock className="h-3 w-3" />
                                        Chat
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <RequestDetailModal
        requestId={selectedRequestId}
        onClose={() => setSelectedRequestId(null)}
        onUpdated={() => {
          onStatsChanged();
          void loadWorkspace();
        }}
        onNavigate={onNavigate}
        onOpenMap={
          onOpenMap
            ? (req) =>
                onOpenMap({
                  requestId: req.id,
                  requesterAddress: req.hospitalLocation,
                  requesterCoords:
                    req.lat != null && req.lng != null
                      ? { lat: req.lat, lng: req.lng }
                      : null,
                  bloodGroup: req.bloodGroup,
                })
            : undefined
        }
        onOpenChat={onOpenChat}
      />

      <AccountSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onUpdated={() => {
          onStatsChanged();
          void loadWorkspace();
        }}
      />
    </div>
  );
}
