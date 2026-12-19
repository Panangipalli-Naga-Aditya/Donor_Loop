import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { AuthProvider, useAuth } from './components/AuthContext';
import { EncryptedChatModal } from './components/chat/EncryptedChatModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { ToastProvider, useToast } from './components/ToastContext';
import { syncMyEncryptionKey } from './lib/chatService';
import {
  getPlatformStats,
  listBloodRequests,
  listPublicDonors,
  subscribeToBloodRequests,
} from './lib/firestoreData';
import { AboutPage, ContactPage, HowItWorksPage, LegalPage } from './pages/AboutHowContactPages';
import { AuthPage } from './pages/AuthPage';
import { BloodRequestsPage } from './pages/BloodRequestsPage';
import { DashboardPage } from './pages/DashboardPage';
import { DonorRegisterPage } from './pages/DonorRegisterPage';
import { FindDonorsPage } from './pages/FindDonorsPage';
import { HomePage } from './pages/HomePage';
import { MapFinderPage } from './pages/MapFinderPage';
import { MessagesPage } from './pages/MessagesPage';
import { RequestBloodPage } from './pages/RequestBloodPage';
import type {
  BloodGroup,
  BloodRequestItem,
  ChatParticipantMeta,
  MapRouteTarget,
  PageRoute,
  PlatformStats,
  PublicDonor,
} from './types';

function DonorLoopShell() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [page, setPage] = useState<PageRoute>('home');
  const [selectedGroup, setSelectedGroup] = useState<BloodGroup | ''>('');
  const [authTab, setAuthTab] = useState<'login' | 'register' | 'admin'>('login');
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [rosterDonors, setRosterDonors] = useState<PublicDonor[]>([]);
  const [rosterRequests, setRosterRequests] = useState<BloodRequestItem[]>([]);
  const [mapTarget, setMapTarget] = useState<MapRouteTarget | null>(null);
  const [chatState, setChatState] = useState<{
    peer: ChatParticipantMeta;
    subject: string;
    bloodGroup?: BloodGroup;
  } | null>(null);
  const [quotaBanner, setQuotaBanner] = useState(false);

  // Case A Google Maps demo key quota listener
  useEffect(() => {
    const onQuotaExceeded = () => setQuotaBanner(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  // Publish user's ECDH P-256 public key for E2EE chat (private key stays strictly in browser)
  useEffect(() => {
    if (user) {
      void syncMyEncryptionKey(user);
    }
  }, [user]);

  const loadStats = useCallback(async () => {
    try {
      const [statsRes, donorRes, reqRes] = await Promise.all([
        getPlatformStats(),
        listPublicDonors({}),
        listBloodRequests({}),
      ]);
      setStats(statsRes);
      setRosterDonors(donorRes.donors);
      setRosterRequests(reqRes.requests);
    } catch {
      // keep existing snapshot
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  // Real-time cross-device blood request listener (instant toast when another phone submits)
  useEffect(() => {
    const unsub = subscribeToBloodRequests(({ requests, addedLiveRequests }) => {
      setRosterRequests(requests);
      const foreignNew = addedLiveRequests.filter((r) => !user || r.requesterId !== user.id);
      if (foreignNew.length > 0) {
        const latest = foreignNew[0];
        showToast(
          'info',
          `New ${latest.urgency} ${latest.bloodGroup} request`,
          `${latest.hospitalName}, ${latest.hospitalCity} (${latest.unitsRequired} unit${latest.unitsRequired === 1 ? '' : 's'})`,
        );
      }
    });
    return () => unsub();
  }, [user, showToast]);

  const navigate = useCallback(
    (
      nextPage: PageRoute,
      opts?: {
        bloodGroup?: BloodGroup | string;
        authTab?: 'login' | 'register' | 'admin';
        scrollToId?: string;
        mapTarget?: MapRouteTarget;
      },
    ) => {
      if (opts?.bloodGroup !== undefined) {
        setSelectedGroup(opts.bloodGroup as BloodGroup | '');
      } else if (nextPage === 'find-donors' && page !== 'home') {
        setSelectedGroup('');
      }
      if (opts?.authTab) {
        setAuthTab(opts.authTab);
      }
      if (opts?.mapTarget) {
        setMapTarget(opts.mapTarget);
      }
      setPage(nextPage);
      if (nextPage === 'home' || nextPage === 'map-finder' || nextPage === 'messages') {
        void loadStats();
      }
      if (opts?.scrollToId) {
        window.setTimeout(() => {
          document.getElementById(opts.scrollToId!)?.scrollIntoView({ behavior: 'smooth' });
        }, nextPage === page ? 0 : 120);
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [page, loadStats],
  );

  const openMap = useCallback(
    (target: MapRouteTarget) => {
      setMapTarget(target);
      setPage('map-finder');
      void loadStats();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [loadStats],
  );

  const openChat = useCallback(
    (peer: ChatParticipantMeta, subject: string, bloodGroup?: BloodGroup) => {
      setChatState({ peer, subject, bloodGroup });
    },
    [],
  );

  const isHome = page === 'home';

  return (
    <div className="flex min-h-screen flex-col bg-[#FFF8F4] text-[#17131D]">
      {quotaBanner && (
        <div className="sticky top-0 z-50 flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-xs text-amber-900 shadow-sm md:text-sm">
          <div className="flex flex-1 items-center justify-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-amber-950 underline hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setQuotaBanner(false)}
            aria-label="Dismiss quota notice"
            className="rounded p-1 hover:bg-amber-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <Navbar currentPage={page} onNavigate={navigate} />
      <main className={`flex-1 ${isHome ? '' : 'pt-20'}`}>
        {page === 'home' && (
          <HomePage
            stats={stats}
            donors={rosterDonors}
            requests={rosterRequests}
            onNavigate={navigate}
            onOpenMap={(bg) => openMap(bg === 'ALL' ? {} : { bloodGroup: bg })}
            onOpenChat={openChat}
          />
        )}
        {page === 'about' && <AboutPage onNavigate={navigate} />}
        {page === 'how-it-works' && <HowItWorksPage onNavigate={navigate} />}
        {page === 'find-donors' && (
          <FindDonorsPage
            initialBloodGroup={selectedGroup}
            onNavigate={navigate}
            onOpenMap={(donor) =>
              openMap({
                donorId: donor.id,
                donorAddress: donor.address,
                donorCoords:
                  donor.lat != null && donor.lng != null
                    ? { lat: donor.lat, lng: donor.lng }
                    : null,
                bloodGroup: donor.bloodGroup,
              })
            }
            onOpenChat={openChat}
          />
        )}
        {page === 'blood-requests' && (
          <BloodRequestsPage
            onNavigate={navigate}
            onStatsChanged={() => void loadStats()}
            onOpenMap={(req) =>
              openMap({
                requestId: req.id,
                requesterAddress: req.hospitalLocation,
                requesterCoords:
                  req.lat != null && req.lng != null
                    ? { lat: req.lat, lng: req.lng }
                    : null,
                bloodGroup: req.bloodGroup,
              })
            }
            onOpenChat={openChat}
          />
        )}
        {page === 'map-finder' && (
          <MapFinderPage
            donors={rosterDonors}
            requests={rosterRequests}
            initialTarget={mapTarget}
            onStartChat={openChat}
          />
        )}
        {page === 'messages' && (
          <MessagesPage
            user={user}
            donors={rosterDonors}
            requests={rosterRequests}
            onNavigate={navigate}
          />
        )}
        {page === 'request-blood' && (
          <RequestBloodPage
            initialBloodGroup={selectedGroup}
            onNavigate={navigate}
            onStatsChanged={() => void loadStats()}
          />
        )}
        {page === 'donor-register' && (
          <DonorRegisterPage
            onNavigate={navigate}
            onStatsChanged={() => void loadStats()}
          />
        )}
        {page === 'contact' && <ContactPage />}
        {page === 'auth' && (
          <AuthPage
            initialTab={authTab}
            onSuccess={(next) => navigate(next)}
          />
        )}
        {page === 'dashboard' && (
          <DashboardPage
            onNavigate={navigate}
            onStatsChanged={() => void loadStats()}
            onOpenMap={(target) => openMap(target)}
            onOpenChat={openChat}
          />
        )}
        {page === 'privacy' && <LegalPage kind="privacy" />}
        {page === 'terms' && <LegalPage kind="terms" />}
        {page === 'disclaimer' && <LegalPage kind="disclaimer" />}
      </main>
      <Footer onNavigate={navigate} />

      <EncryptedChatModal
        open={Boolean(chatState)}
        user={user}
        peer={chatState?.peer || null}
        subject={chatState?.subject}
        bloodGroup={chatState?.bloodGroup}
        onClose={() => setChatState(null)}
        onRequireAuth={() => navigate('auth', { authTab: 'login' })}
        onOpenFullInbox={() => navigate('messages')}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <DonorLoopShell />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
