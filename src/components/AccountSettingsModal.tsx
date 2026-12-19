import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { CheckCircle2, ShieldCheck, UserCog } from 'lucide-react';
import { updateUserProfile } from '../lib/firestoreData';
import { getUserExactLocation, type DetectedLocation } from '../lib/location';
import { useAuth } from './AuthContext';
import { LocationDetectorField } from './maps/LocationDetectorField';
import { Modal } from './Modal';
import { useToast } from './ToastContext';

interface AccountSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onUpdated?: () => void;
}

export function AccountSettingsModal({ open, onClose, onUpdated }: AccountSettingsModalProps) {
  const { user, refreshAuth } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [city, setCity] = useState('');
  const [stateVal, setStateVal] = useState('');
  const [detectedLocation, setDetectedLocation] = useState<DetectedLocation | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user && open) {
      setFullName(user.fullName);
      setMobile(user.mobile);
      setCity(user.city);
      setStateVal(user.state);
      const saved: DetectedLocation | null =
        (user.lat != null && user.lng != null
          ? {
              lat: user.lat,
              lng: user.lng,
              formattedAddress: user.address || `${user.city}, ${user.state}`,
              area: '',
              city: user.city,
              state: user.state,
              detectedAt: new Date().toISOString(),
            }
          : null) || getUserExactLocation(user.id);
      setDetectedLocation(saved);
      setError(null);
    }
  }, [user, open]);

  if (!user) return null;

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavingProfile(true);
    try {
      await updateUserProfile(user.id, {
        fullName,
        mobile,
        city,
        state: stateVal,
        detectedLocation,
      });
      await refreshAuth();
      onUpdated?.();
      showToast('success', 'Account updated', 'Your profile changes are saved live to Cloud Firestore.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update account details.');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Account Settings"
      subtitle={`${user.email} · ${user.role}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-6">
        {error && (
          <div className="rounded-xl border border-[#FDA4AF] bg-[#FFF1F2] p-3 text-sm text-[#9F1239]">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4 rounded-2xl border border-[#E9DCE3] bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-bold text-[#17131D]">
            <UserCog className="h-4 w-4 text-[#D7193F]" />
            <span>Profile Information</span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="acct-name" className="block text-xs font-semibold text-[#3E3548]">
                Full Name
              </label>
              <input
                id="acct-name"
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="acct-mobile" className="block text-xs font-semibold text-[#3E3548]">
                Mobile Number
              </label>
              <input
                id="acct-mobile"
                type="tel"
                maxLength={30}
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="+91 98480 00000"
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="acct-city" className="block text-xs font-semibold text-[#3E3548]">
                City
              </label>
              <input
                id="acct-city"
                type="text"
                maxLength={80}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="acct-state" className="block text-xs font-semibold text-[#3E3548]">
                State
              </label>
              <input
                id="acct-state"
                type="text"
                maxLength={80}
                value={stateVal}
                onChange={(e) => setStateVal(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <LocationDetectorField
            label="Update Exact GPS Location"
            helperText="Keep your detected coordinates fresh so tracking routes point to your exact pin."
            required={false}
            compact
            value={detectedLocation}
            onChange={(loc) => {
              setDetectedLocation(loc);
              if (loc.city) setCity(loc.city);
              if (loc.state) setStateVal(loc.state);
            }}
          />

          <button
            type="submit"
            disabled={savingProfile}
            className="dl-btn-primary inline-flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            {savingProfile ? 'Saving...' : 'Save Account Changes'}
          </button>
        </form>

        <div className="flex items-start gap-3 rounded-2xl border border-[#E9DCE3] bg-[#F8E8DC]/55 p-4 text-xs text-[#4B4453]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
          <div>
            <p className="font-semibold text-[#17131D]">Firebase Google Authentication</p>
            <p className="mt-0.5 leading-relaxed">
              Your login credentials and two-factor security are managed directly by Google and
              Firebase Authentication. Profile changes above automatically synchronize with your
              linked donor listing.
            </p>
          </div>
        </div>
      </div>
    </Modal>
  );
}
