import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  ensureUserRecord,
  getMyDonorProfile,
  getUserRecord,
} from '../lib/firestoreData';
import {
  clearPendingAuthLocation,
  type DetectedLocation,
} from '../lib/location';
import type { DonorProfile, SafeUser } from '../types';

interface AuthContextValue {
  user: SafeUser | null;
  donorProfile: DonorProfile | null;
  loading: boolean;
  authReady: boolean;
  signInWithGoogle: (
    preferredRole?: 'donor' | 'requester',
    detectedLocation?: DetectedLocation | null,
  ) => Promise<SafeUser>;
  refreshAuth: () => Promise<void>;
  setDonorProfile: (profile: DonorProfile | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [donorProfile, setDonorProfile] = useState<DonorProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authReady, setAuthReady] = useState(false);

  const hydrateUser = useCallback(
    async (
      uid: string,
      email: string,
      displayName: string,
      emailVerified: boolean,
      preferredRole: 'donor' | 'requester' = 'donor',
      detectedLocation?: DetectedLocation | null,
    ): Promise<SafeUser> => {
      const profile = detectedLocation
        ? await ensureUserRecord(
            uid,
            email,
            displayName,
            emailVerified,
            preferredRole,
            detectedLocation,
          )
        : (await getUserRecord(uid)) ||
          (await ensureUserRecord(uid, email, displayName, emailVerified, preferredRole));
      if (detectedLocation) {
        clearPendingAuthLocation();
      }
      const donor = await getMyDonorProfile(uid);
      setUser(profile);
      setDonorProfile(donor);
      return profile;
    },
    [],
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser || !fbUser.email) {
        setUser(null);
        setDonorProfile(null);
        setAuthReady(true);
        setLoading(false);
        return;
      }
      try {
        await hydrateUser(
          fbUser.uid,
          fbUser.email,
          fbUser.displayName || fbUser.email.split('@')[0],
          fbUser.emailVerified,
        );
      } catch (err) {
        console.error('Failed to hydrate Firebase user profile:', err);
        setUser(null);
        setDonorProfile(null);
      } finally {
        setAuthReady(true);
        setLoading(false);
      }
    });
    return unsubscribe;
  }, [hydrateUser]);

  const refreshAuth = useCallback(async () => {
    const fbUser = auth.currentUser;
    if (!fbUser || !fbUser.email) {
      setUser(null);
      setDonorProfile(null);
      return;
    }
    await hydrateUser(
      fbUser.uid,
      fbUser.email,
      fbUser.displayName || fbUser.email.split('@')[0],
      fbUser.emailVerified,
    );
  }, [hydrateUser]);

  const signInWithGoogle = useCallback(
    async (
      preferredRole: 'donor' | 'requester' = 'donor',
      detectedLocation?: DetectedLocation | null,
    ): Promise<SafeUser> => {
      const cred = await signInWithPopup(auth, googleProvider);
      const fbUser = cred.user;
      if (!fbUser.email) {
        throw new Error('Google account did not return an email address.');
      }
      return hydrateUser(
        fbUser.uid,
        fbUser.email,
        fbUser.displayName || fbUser.email.split('@')[0],
        fbUser.emailVerified,
        preferredRole,
        detectedLocation,
      );
    },
    [hydrateUser],
  );

  const logout = useCallback(async () => {
    await signOut(auth);
    setUser(null);
    setDonorProfile(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        donorProfile,
        loading,
        authReady,
        signInWithGoogle,
        refreshAuth,
        setDonorProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
