import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import { updateDonorAvailability, upsertDonorProfile } from '../lib/firestoreData';
import { BLOOD_GROUPS } from '../lib/compatibility';
import {
  clearPendingAuthLocation,
  getPendingAuthLocation,
  getUserExactLocation,
  type DetectedLocation,
} from '../lib/location';
import type {
  AvailabilityStatus,
  BloodGroup,
  PageRoute,
  PreferredContact,
} from '../types';
import { useAuth } from '../components/AuthContext';
import { LocationDetectorField } from '../components/maps/LocationDetectorField';
import { useToast } from '../components/ToastContext';

interface DonorRegisterPageProps {
  onNavigate: (page: PageRoute, opts?: { authTab?: 'login' | 'register' }) => void;
  onStatsChanged: () => void;
}

export function DonorRegisterPage({ onNavigate, onStatsChanged }: DonorRegisterPageProps) {
  const { user, donorProfile, setDonorProfile, refreshAuth } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('25');
  const [bloodGroup, setBloodGroup] = useState<BloodGroup>('O+');
  const [gender, setGender] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [address, setAddress] = useState('');
  const [stateVal, setStateVal] = useState('');
  const [availability, setAvailability] = useState<AvailabilityStatus>('Available');
  const [preferredContact, setPreferredContact] = useState<PreferredContact>('WhatsApp');
  const [detectedLocation, setDetectedLocation] = useState<DetectedLocation | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (donorProfile) {
      setFullName(donorProfile.fullName);
      setAge(String(donorProfile.age));
      setBloodGroup(donorProfile.bloodGroup);
      setGender(donorProfile.gender || '');
      setMobile(donorProfile.mobile);
      setEmail(donorProfile.email);
      setCity(donorProfile.city);
      setArea(donorProfile.area);
      setAddress(donorProfile.address || '');
      setStateVal(donorProfile.state);
      setAvailability(donorProfile.availability);
      setPreferredContact(donorProfile.preferredContact);
      if (donorProfile.lat != null && donorProfile.lng != null) {
        setDetectedLocation({
          lat: donorProfile.lat,
          lng: donorProfile.lng,
          formattedAddress:
            donorProfile.address || `${donorProfile.area}, ${donorProfile.city}, ${donorProfile.state}`,
          city: donorProfile.city,
          area: donorProfile.area,
          state: donorProfile.state,
          detectedAt: new Date().toISOString(),
        });
      } else if (user) {
        const saved = getUserExactLocation(user.id) || getPendingAuthLocation();
        if (saved) setDetectedLocation(saved);
      }
    } else if (user) {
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
          : null) ||
        getUserExactLocation(user.id) ||
        getPendingAuthLocation();
      setFullName(user.fullName);
      setEmail(user.email);
      setMobile(user.mobile);
      setCity(user.city || saved?.city || '');
      setStateVal(user.state || saved?.state || '');
      if (saved) {
        setDetectedLocation(saved);
        if (saved.area) setArea((prev) => prev || saved.area || '');
        if (saved.formattedAddress) setAddress((prev) => prev || saved.formattedAddress);
      }
    }
  }, [donorProfile, user]);

  const handleLocationDetected = (loc: DetectedLocation) => {
    setDetectedLocation(loc);
    setLocationError(null);
    if (loc.city) setCity(loc.city);
    if (loc.area) setArea(loc.area);
    if (loc.formattedAddress) setAddress(loc.formattedAddress);
    if (loc.state) setStateVal(loc.state);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setLocationError(null);
    if (!detectedLocation) {
      const msg =
        'Exact location detection is required (*). Please click "Detect Exact Location" before saving your donor profile.';
      setLocationError(msg);
      setError(msg);
      return;
    }
    setSaving(true);
    try {
      const res = await upsertDonorProfile(
        user,
        {
          fullName,
          age: Number(age),
          bloodGroup,
          gender,
          mobile,
          email,
          city: city || detectedLocation.city || '',
          area: area || detectedLocation.area || '',
          address: address || detectedLocation.formattedAddress,
          lat: detectedLocation.lat,
          lng: detectedLocation.lng,
          state: stateVal || detectedLocation.state || '',
          availability,
          preferredContact,
        },
        donorProfile,
      );
      clearPendingAuthLocation();
      setDonorProfile(res.donor);
      await refreshAuth();
      onStatsChanged();
      showToast(
        'success',
        res.created ? `Donor profile registered (${res.donor.id})` : 'Donor profile updated',
        res.created
          ? 'Redirecting to your Donor Dashboard.'
          : 'Your updated availability is now reflected.',
      );
      onNavigate('dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save donor profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (isActive: boolean) => {
    if (!donorProfile) return;
    setError(null);
    try {
      await updateDonorAvailability(donorProfile.id, { isActive });
      setDonorProfile({ ...donorProfile, isActive });
      onStatsChanged();
      showToast(
        'info',
        isActive ? 'Donor listing reactivated' : 'Donor listing deactivated',
        isActive
          ? 'You are visible again in privacy-masked discovery.'
          : 'You are hidden from public donor discovery until reactivated.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update listing state.');
    }
  };

  if (!user) {
    return (
      <div className="dl-hero-canvas -mt-20 min-h-[calc(100vh-140px)] pt-32 pb-20">
        <div className="mx-auto max-w-xl px-4 text-center sm:px-6">
          <div className="dl-glass-panel rounded-3xl p-10 text-[#FFF8F4]">
            <Lock className="mx-auto h-10 w-10 text-[#FF8298]" />
            <h1 className="mt-4 font-[Outfit] text-3xl font-extrabold text-[#FFF8F4]">
              Sign in to register as a donor
            </h1>
            <p className="mt-2.5 text-sm text-[#D8C7F2]/80">
              Sign in with Google so your Donor ID, contact privacy controls, and live availability
              stay securely synced to your account.
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('auth', { authTab: 'register' })}
                className="dl-btn-primary cursor-pointer rounded-2xl px-6 py-3.5 text-sm font-bold text-white"
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => onNavigate('auth', { authTab: 'login' })}
                className="cursor-pointer rounded-2xl border border-[#F8E8DC]/24 bg-white/10 px-6 py-3.5 text-sm font-semibold text-[#FFF8F4]"
              >
                Sign in with Google
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#FFF8F4]">
      <div className="dl-dark-band -mt-20 pt-28 pb-12 text-[#FFF8F4]">
        <div className="mx-auto flex max-w-4xl flex-wrap items-end justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div>
            <p className="text-xs font-semibold tracking-[0.12em] text-[#FF8298] uppercase">
              {donorProfile ? `Donor ID: ${donorProfile.id}` : 'Donor Registration'}
            </p>
            <h1 className="mt-2 font-[Outfit] text-3xl font-extrabold text-[#FFF8F4] sm:text-4xl">
              {donorProfile ? 'Update Your Donor Profile' : 'Register as a Blood Donor'}
            </h1>
            <p className="mt-2 text-sm text-[#D8C7F2]/80">
              Phone numbers, email addresses, and street details remain private by default.
            </p>
          </div>
          {donorProfile && (
            <button
              type="button"
              onClick={() => void handleToggleActive(!donorProfile.isActive)}
              className="cursor-pointer rounded-xl border border-[#F8E8DC]/24 bg-white/10 px-4 py-2 text-xs font-semibold text-[#FFF8F4] hover:bg-white/18"
            >
              {donorProfile.isActive ? 'Deactivate Availability' : 'Reactivate Listing'}
            </button>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-6 rounded-3xl border border-[#E9DCE3] bg-white p-6 shadow-[0_14px_40px_-24px_rgba(49,8,23,0.22)] sm:p-8"
        >
          {error && (
            <div className="rounded-xl border border-[#FDA4AF] bg-[#FFF1F2] p-3 text-sm text-[#9F1239]">
              {error}
            </div>
          )}

          <LocationDetectorField
            label="Exact Donor Location (GPS Detection)"
            helperText="Mandatory (*) so requesters can track your exact GPS pin and route to you on Google Maps."
            required
            value={detectedLocation}
            onChange={handleLocationDetected}
            validationError={locationError}
          />

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="dnr-name" className="block text-xs font-semibold text-[#3E3548]">
                Full Name *
              </label>
              <input
                id="dnr-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="dnr-age" className="block text-xs font-semibold text-[#3E3548]">
                  Age (18–65) *
                </label>
                <input
                  id="dnr-age"
                  type="number"
                  min={18}
                  max={65}
                  required
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm tabular-nums focus:border-[#D7193F] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="dnr-group" className="block text-xs font-semibold text-[#3E3548]">
                  Blood Group *
                </label>
                <select
                  id="dnr-group"
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value as BloodGroup)}
                  className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3 py-2.5 font-mono text-sm font-bold text-[#D7193F] focus:border-[#D7193F] focus:bg-white focus:outline-none"
                >
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="dnr-gender" className="block text-xs font-semibold text-[#3E3548]">
                Gender (optional)
              </label>
              <select
                id="dnr-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              >
                <option value="">Prefer not to specify</option>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label htmlFor="dnr-mobile" className="block text-xs font-semibold text-[#3E3548]">
                Mobile Number * (kept private)
              </label>
              <input
                id="dnr-mobile"
                type="tel"
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="+91 98480 00000"
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="dnr-email" className="block text-xs font-semibold text-[#3E3548]">
                Email Address * (kept private)
              </label>
              <input
                id="dnr-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="dnr-city" className="block text-xs font-semibold text-[#3E3548]">
                City *
              </label>
              <input
                id="dnr-city"
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Hyderabad"
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="dnr-area" className="block text-xs font-semibold text-[#3E3548]">
                Area / Neighborhood *
              </label>
              <input
                id="dnr-area"
                type="text"
                required
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="e.g. Gachibowli"
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="dnr-address" className="block text-xs font-semibold text-[#3E3548]">
                Full Street Address (for Google Maps directions to/from you)
              </label>
              <input
                id="dnr-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. Plot 14, Road No. 12, Banjara Hills, Hyderabad 500034"
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="dnr-state" className="block text-xs font-semibold text-[#3E3548]">
                State *
              </label>
              <input
                id="dnr-state"
                type="text"
                required
                value={stateVal}
                onChange={(e) => setStateVal(e.target.value)}
                placeholder="e.g. Telangana"
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="dnr-avail" className="block text-xs font-semibold text-[#3E3548]">
                Availability Status *
              </label>
              <select
                id="dnr-avail"
                value={availability}
                onChange={(e) => setAvailability(e.target.value as AvailabilityStatus)}
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              >
                <option value="Available">Available</option>
                <option value="Temporarily Unavailable">Temporarily Unavailable</option>
              </select>
            </div>

            <div>
              <label htmlFor="dnr-pref" className="block text-xs font-semibold text-[#3E3548]">
                Preferred Contact Method *
              </label>
              <select
                id="dnr-pref"
                value={preferredContact}
                onChange={(e) => setPreferredContact(e.target.value as PreferredContact)}
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              >
                <option value="WhatsApp">WhatsApp</option>
                <option value="Phone Call">Phone Call</option>
                <option value="SMS">SMS</option>
                <option value="Email">Email</option>
              </select>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-2xl border border-[#E9DCE3] bg-[#F8E8DC]/55 p-4 text-xs leading-relaxed text-[#4B4453]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
            <span>
              Registration records your willingness to coordinate—it does not establish medical
              eligibility. Hospital blood bank teams always perform final health screening and
              blood typing.
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="cursor-pointer rounded-2xl border border-[#E9DCE3] bg-white px-5 py-3 text-sm font-semibold text-[#4B4453] hover:bg-[#FFF8F4]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="dl-btn-primary inline-flex cursor-pointer items-center gap-2 rounded-2xl px-6 py-3 text-sm font-bold text-white transition-all disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              {saving
                ? 'Saving...'
                : donorProfile
                  ? 'Save Donor Changes'
                  : 'Complete Donor Registration'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
