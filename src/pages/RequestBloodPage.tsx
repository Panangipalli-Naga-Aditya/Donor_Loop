import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, Lock } from 'lucide-react';
import { createBloodRequest } from '../lib/firestoreData';
import { BLOOD_GROUPS } from '../lib/compatibility';
import {
  clearPendingAuthLocation,
  getPendingAuthLocation,
  getUserExactLocation,
  type DetectedLocation,
} from '../lib/location';
import type { BloodGroup, BloodRequestItem, PageRoute, RequestUrgency } from '../types';
import { useAuth } from '../components/AuthContext';
import { LocationDetectorField } from '../components/maps/LocationDetectorField';
import { useToast } from '../components/ToastContext';

interface RequestBloodPageProps {
  initialBloodGroup?: BloodGroup | '';
  onNavigate: (page: PageRoute, opts?: { authTab?: 'login' | 'register' }) => void;
  onStatsChanged: () => void;
}

export function RequestBloodPage({
  initialBloodGroup = '',
  onNavigate,
  onStatsChanged,
}: RequestBloodPageProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const defaultDate = new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10);

  const [patientReferenceName, setPatientReferenceName] = useState('');
  const [bloodGroup, setBloodGroup] = useState<BloodGroup>(initialBloodGroup || 'O+');
  const [unitsRequired, setUnitsRequired] = useState('1');
  const [hospitalName, setHospitalName] = useState('');
  const [hospitalCity, setHospitalCity] = useState('');
  const [hospitalLocation, setHospitalLocation] = useState('');
  const [requiredDate, setRequiredDate] = useState(defaultDate);
  const [urgency, setUrgency] = useState<RequestUrgency>('Urgent');
  const [description, setDescription] = useState('');
  const [requesterContactPhone, setRequesterContactPhone] = useState('');
  const [requesterContactEmail, setRequesterContactEmail] = useState('');
  const [detectedLocation, setDetectedLocation] = useState<DetectedLocation | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{
    request: BloodRequestItem;
    matchingAvailableDonors: number;
  } | null>(null);

  useEffect(() => {
    if (initialBloodGroup) setBloodGroup(initialBloodGroup);
  }, [initialBloodGroup]);

  useEffect(() => {
    if (user) {
      if (!requesterContactEmail) setRequesterContactEmail(user.email);
      if (!requesterContactPhone) setRequesterContactPhone(user.mobile);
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
      if (!hospitalCity) setHospitalCity(user.city || saved?.city || '');
      if (!detectedLocation && saved) {
        setDetectedLocation(saved);
        if (!hospitalLocation && saved.formattedAddress) {
          setHospitalLocation(saved.formattedAddress);
        }
      }
    }
  }, [user, requesterContactEmail, requesterContactPhone, hospitalCity, detectedLocation, hospitalLocation]);

  const handleLocationDetected = (loc: DetectedLocation) => {
    setDetectedLocation(loc);
    setLocationError(null);
    if (loc.city) setHospitalCity(loc.city);
    if (loc.formattedAddress) setHospitalLocation(loc.formattedAddress);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setLocationError(null);
    if (!detectedLocation) {
      const msg =
        'Exact location detection is required (*). Please click "Detect Exact Location" before submitting your blood request.';
      setLocationError(msg);
      setError(msg);
      return;
    }
    setSubmitting(true);
    try {
      const res = await createBloodRequest(user, {
        patientReferenceName,
        bloodGroup,
        unitsRequired: Number(unitsRequired),
        hospitalName,
        hospitalCity: hospitalCity || detectedLocation.city || '',
        hospitalLocation: hospitalLocation || detectedLocation.formattedAddress,
        lat: detectedLocation.lat,
        lng: detectedLocation.lng,
        requiredDate,
        urgency,
        description,
        requesterContactPhone,
        requesterContactEmail,
      });
      clearPendingAuthLocation();
      setCreated(res);
      onStatsChanged();
      showToast('success', 'Blood request created', `Request ID: ${res.request.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!user) {
    return (
      <div className="dl-hero-canvas -mt-20 min-h-[calc(100vh-140px)] pt-32 pb-20">
        <div className="mx-auto max-w-xl px-4 text-center sm:px-6">
          <div className="dl-glass-panel rounded-3xl p-10 text-[#FFF8F4]">
            <Lock className="mx-auto h-10 w-10 text-[#FF8298]" />
            <h1 className="mt-4 font-[Outfit] text-3xl font-extrabold text-[#FFF8F4]">
              Sign in to submit a blood request
            </h1>
            <p className="mt-2.5 text-sm text-[#D8C7F2]/80">
              Signing in lets you receive a unique REQ ID, invite matching donors, unlock accepted
              donor contacts, and track the request until closure.
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('auth', { authTab: 'register' })}
                className="dl-btn-primary cursor-pointer rounded-2xl px-6 py-3.5 text-sm font-bold text-white"
              >
                Register Account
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

  if (created) {
    return (
      <div className="dl-hero-canvas -mt-20 min-h-[calc(100vh-140px)] pt-32 pb-20">
        <div className="mx-auto max-w-2xl px-4 sm:px-6">
          <div className="rounded-3xl border border-[#F8E8DC]/18 bg-[#FFF8F4] p-10 text-center shadow-2xl">
            <CheckCircle2 className="mx-auto h-14 w-14 text-[#16A34A]" />
            <p className="mt-4 font-mono text-sm font-bold text-[#D7193F]">{created.request.id}</p>
            <h1 className="mt-1 font-[Outfit] text-2xl font-extrabold text-[#17131D]">
              Blood request submitted for coordination
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#5C5364]">
              Status is <strong className="text-[#17131D]">Pending</strong>. We found{' '}
              <strong className="text-[#17131D] tabular-nums">
                {created.matchingAvailableDonors}
              </strong>{' '}
              potentially compatible available registered{' '}
              {created.matchingAvailableDonors === 1 ? 'donor' : 'donors'}. Always confirm
              eligibility and compatibility with the hospital blood bank.
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="dl-btn-primary cursor-pointer rounded-2xl px-6 py-3.5 text-sm font-bold text-white"
              >
                Track in Dashboard
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreated(null);
                  setPatientReferenceName('');
                  setDescription('');
                }}
                className="cursor-pointer rounded-2xl border border-[#E9DCE3] bg-white px-6 py-3.5 text-sm font-semibold text-[#17131D]"
              >
                Create Another Request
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
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-semibold tracking-[0.12em] text-[#FF8298] uppercase">
            Structured Request Intake
          </p>
          <h1 className="mt-2 font-[Outfit] text-3xl font-extrabold text-[#FFF8F4] sm:text-4xl">
            Request Blood
          </h1>
          <p className="mt-2 text-sm text-[#D8C7F2]/80">
            Create one centralized request with duplicate prevention and a unique REQ ID.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-6 rounded-3xl border border-[#E9DCE3] bg-white p-6 shadow-[0_14px_40px_-24px_rgba(49,8,23,0.22)] sm:p-8"
        >
          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#FDA4AF] bg-[#FFF1F2] p-3.5 text-sm text-[#9F1239]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <LocationDetectorField
            label="Exact Pickup / Hospital Location (GPS Detection)"
            helperText="Mandatory (*) so accepting donors can track your exact GPS pin and navigate straight to you."
            required
            value={detectedLocation}
            onChange={handleLocationDetected}
            validationError={locationError}
          />

          <div>
            <p className="mb-2 text-xs font-semibold text-[#3E3548]">Request Urgency *</p>
            <div className="grid grid-cols-3 gap-3">
              {(['Normal', 'Urgent', 'Emergency'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUrgency(u)}
                  className={`cursor-pointer rounded-2xl border px-3 py-3 text-sm font-bold transition-all ${
                    urgency === u
                      ? u === 'Emergency'
                        ? 'dl-btn-primary border-transparent text-white'
                        : u === 'Urgent'
                          ? 'border-[#F59E0B] bg-[#FFF7ED] text-[#92400E]'
                          : 'border-[#310817] bg-[#310817] text-[#FFF8F4]'
                      : 'border-[#E9DCE3] bg-[#FFF8F4] text-[#5C5364]'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="req-patient" className="block text-xs font-semibold text-[#3E3548]">
                Patient Reference Name / ID *
              </label>
              <input
                id="req-patient"
                type="text"
                required
                value={patientReferenceName}
                onChange={(e) => setPatientReferenceName(e.target.value)}
                placeholder="e.g. Patient Ref #H-508"
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="req-group" className="block text-xs font-semibold text-[#3E3548]">
                  Required Blood Group *
                </label>
                <select
                  id="req-group"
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
              <div>
                <label htmlFor="req-units" className="block text-xs font-semibold text-[#3E3548]">
                  Units Required *
                </label>
                <input
                  id="req-units"
                  type="number"
                  min={1}
                  max={15}
                  required
                  value={unitsRequired}
                  onChange={(e) => setUnitsRequired(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm tabular-nums focus:border-[#D7193F] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="req-hosp" className="block text-xs font-semibold text-[#3E3548]">
                Hospital / Blood Bank Name *
              </label>
              <input
                id="req-hosp"
                type="text"
                required
                value={hospitalName}
                onChange={(e) => setHospitalName(e.target.value)}
                placeholder="e.g. Carewell Multi-Specialty Hospital"
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="req-city" className="block text-xs font-semibold text-[#3E3548]">
                Hospital City *
              </label>
              <input
                id="req-city"
                type="text"
                required
                value={hospitalCity}
                onChange={(e) => setHospitalCity(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="req-loc" className="block text-xs font-semibold text-[#3E3548]">
                Blood Bank Wing / Location *
              </label>
              <input
                id="req-loc"
                type="text"
                required
                value={hospitalLocation}
                onChange={(e) => setHospitalLocation(e.target.value)}
                placeholder="e.g. Wing B, 2nd Floor Blood Centre"
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="req-date" className="block text-xs font-semibold text-[#3E3548]">
                Required Date *
              </label>
              <input
                id="req-date"
                type="date"
                required
                value={requiredDate}
                onChange={(e) => setRequiredDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="req-phone" className="block text-xs font-semibold text-[#3E3548]">
                Requester Contact Phone *
              </label>
              <input
                id="req-phone"
                type="tel"
                required
                value={requesterContactPhone}
                onChange={(e) => setRequesterContactPhone(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="req-email" className="block text-xs font-semibold text-[#3E3548]">
                Requester Contact Email *
              </label>
              <input
                id="req-email"
                type="email"
                required
                value={requesterContactEmail}
                onChange={(e) => setRequesterContactEmail(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="req-desc" className="block text-xs font-semibold text-[#3E3548]">
              Coordination Description *
            </label>
            <textarea
              id="req-desc"
              rows={3}
              required
              minLength={10}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Share blood bank desk hours, timing preferences, or helpful coordination notes..."
              className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
            />
          </div>

          <p className="rounded-2xl border border-[#FDBA74] bg-[#FFF7ED] px-4 py-3 text-xs leading-relaxed text-[#92400E]">
            <strong>Important:</strong> For life-threatening emergencies, contact emergency medical
            services and the hospital blood bank immediately. Your contact details stay hidden from
            public visitors and unlock only for donors who explicitly accept this request.
          </p>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('blood-requests')}
              className="cursor-pointer rounded-2xl border border-[#E9DCE3] bg-white px-5 py-3 text-sm font-semibold text-[#4B4453]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="dl-btn-primary cursor-pointer rounded-2xl px-6 py-3 text-sm font-bold text-white transition-all disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Blood Request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
