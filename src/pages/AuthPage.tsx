import { useEffect, useState } from 'react';
import { Lock, ShieldCheck, UserCheck } from 'lucide-react';
import type { PageRoute } from '../types';
import { useAuth } from '../components/AuthContext';
import { LocationDetectorField } from '../components/maps/LocationDetectorField';
import { useToast } from '../components/ToastContext';
import {
  clearPendingAuthLocation,
  getPendingAuthLocation,
  savePendingAuthLocation,
  type DetectedLocation,
} from '../lib/location';

interface AuthPageProps {
  initialTab?: 'login' | 'register' | 'admin';
  onSuccess: (nextRoute: PageRoute) => void;
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function AuthPage({ initialTab = 'login', onSuccess }: AuthPageProps) {
  const { signInWithGoogle } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState<'login' | 'register' | 'admin'>(initialTab);
  const [regRole, setRegRole] = useState<'donor' | 'requester'>('donor');
  const [detectedLocation, setDetectedLocation] = useState<DetectedLocation | null>(() =>
    getPendingAuthLocation(),
  );
  const [locationError, setLocationError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const handleGoogleSignIn = async (role: 'donor' | 'requester' = 'donor') => {
    setError(null);
    setLocationError(null);
    if (tab === 'register' && !detectedLocation) {
      setLocationError(
        'Exact location detection is required (*). Please click "Detect Exact Location" before registering.',
      );
      return;
    }
    setLoading(true);
    try {
      const signedIn = await signInWithGoogle(
        role,
        tab === 'register' ? detectedLocation : null,
      );
      if (tab === 'register') {
        clearPendingAuthLocation();
      }
      if (tab === 'admin' && signedIn.role !== 'admin') {
        showToast(
          'info',
          'Signed in with standard access',
          'Administrator permissions require an authorized coordinator Google account.',
        );
        onSuccess('dashboard');
        return;
      }
      showToast(
        'success',
        signedIn.role === 'admin' ? 'Administrator signed in' : 'Welcome to DonorLoop',
        `Signed in securely as ${signedIn.fullName}.`,
      );
      if (tab === 'register' && role === 'donor' && signedIn.role !== 'admin') {
        onSuccess('donor-register');
      } else {
        onSuccess('dashboard');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (msg.includes('popup-closed-by-user')) {
        setError('Sign-in popup was closed before completing. Please try again.');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="dl-hero-canvas -mt-20 min-h-[calc(100vh-120px)] pt-28 pb-16">
      <div className="mx-auto max-w-xl px-4 sm:px-6">
        <div className="text-center">
          <p className="text-xs font-semibold tracking-[0.14em] text-[#FF8298] uppercase">
            Firebase Authentication
          </p>
          <h1 className="mt-2 font-[Outfit] text-3xl font-extrabold text-[#FFF8F4] sm:text-4xl">
            {tab === 'login' && 'Sign in to DonorLoop'}
            {tab === 'register' && 'Join DonorLoop'}
            {tab === 'admin' && 'Administrator Sign in'}
          </h1>
          <p className="mt-2 text-sm text-[#D8C7F2]/80">
            Secure Google sign-in synced live with Cloud Firestore across every device.
          </p>
        </div>

        <div className="mt-7 overflow-hidden rounded-3xl border border-[#F8E8DC]/18 bg-[#FFF8F4] shadow-[0_32px_80px_-20px_rgba(0,0,0,0.65)]">
          <div className="grid grid-cols-3 border-b border-[#E9DCE3] bg-[#F8E8DC]/65 p-1.5 text-xs font-semibold">
            {[
              { id: 'login', label: 'Sign in' },
              { id: 'register', label: 'Register' },
              { id: 'admin', label: 'Admin Access' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setError(null);
                  setTab(t.id as 'login' | 'register' | 'admin');
                }}
                className={`cursor-pointer rounded-xl py-2.5 transition-all ${
                  tab === t.id
                    ? 'bg-[#310817] text-[#FFF8F4] shadow-sm'
                    : 'text-[#5C5364] hover:text-[#17131D]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="space-y-5 p-6 sm:p-8">
            {error && (
              <div className="rounded-xl border border-[#FDA4AF] bg-[#FFF1F2] p-3 text-sm text-[#9F1239]">
                {error}
              </div>
            )}

            {tab === 'register' && (
              <div>
                <p className="mb-2 text-xs font-semibold text-[#3E3548]">Choose your starting role</p>
                <div className="grid grid-cols-2 gap-3">
                  {(['donor', 'requester'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRegRole(r)}
                      className={`flex cursor-pointer items-center justify-center gap-2 rounded-2xl border p-3.5 text-sm font-semibold transition-all ${
                        regRole === r
                          ? 'border-[#310817] bg-[#310817] text-[#FFF8F4]'
                          : 'border-[#E9DCE3] bg-white text-[#4B4453]'
                      }`}
                    >
                      <UserCheck className="h-4 w-4" />
                      {r === 'donor' ? 'Donor' : 'Requester'}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-[#6A5F72]">
                  {regRole === 'donor'
                    ? 'After signing in, complete your donor profile to receive a unique DNR ID.'
                    : 'After signing in, create and track structured blood requests with REQ IDs.'}
                </p>

                <div className="mt-4">
                  <LocationDetectorField
                    label="Exact Location (GPS Detection)"
                    helperText="Required (*) during registration so your exact pin appears when donors or requesters track you."
                    required
                    compact
                    value={detectedLocation}
                    onChange={(loc) => {
                      setDetectedLocation(loc);
                      savePendingAuthLocation(loc);
                      setLocationError(null);
                    }}
                    validationError={locationError}
                  />
                </div>
              </div>
            )}

            {tab === 'admin' && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-[#C9B4EA]/60 bg-[#D8C7F2]/30 p-4 text-xs leading-relaxed text-[#310817]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#D7193F]" />
                <span>
                  Sign in with your authorized administrator Google account to unlock user
                  management, donor verification, request moderation, inquiries, analytics, and
                  one-click demo seeding.
                </span>
              </div>
            )}

            {tab === 'login' && (
              <p className="text-sm leading-relaxed text-[#5C5364]">
                Continue with Google to access your role-protected Donor, Requester, or
                Administrator workspace. Every profile edit, request, and donor response updates
                live in Cloud Firestore.
              </p>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={() => void handleGoogleSignIn(tab === 'register' ? regRole : 'donor')}
              className="flex w-full cursor-pointer items-center justify-center gap-3 rounded-2xl border border-[#E9DCE3] bg-white px-5 py-3.5 text-sm font-bold text-[#17131D] shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#D7193F]/45 hover:shadow-md disabled:opacity-60"
            >
              <GoogleIcon />
              {loading
                ? 'Connecting to Google...'
                : tab === 'admin'
                  ? 'Continue with Administrator Google Account'
                  : tab === 'register'
                    ? `Create ${regRole === 'donor' ? 'Donor' : 'Requester'} Account with Google`
                    : 'Continue with Google'}
            </button>

            <div className="flex items-start gap-2 rounded-2xl border border-[#E9DCE3] bg-[#F8E8DC]/50 p-3.5 text-xs text-[#5C5364]">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D7193F]" />
              <span>
                Your email and phone number are stored in a private collection locked to you and
                authorized coordinators. Donors control when contact info is shared.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
