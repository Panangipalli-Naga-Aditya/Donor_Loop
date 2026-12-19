import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  ActivityLog,
  AvailabilityStatus,
  BloodGroup,
  BloodRequestItem,
  ContactMessage,
  DonorProfile,
  DonorResponseItem,
  PlatformStats,
  PreferredContact,
  PublicDonor,
  RequestStatus,
  RequestUrgency,
  ResponseStatus,
  SafeUser,
  UserRole,
} from '../types';
import { canDonorSupportRecipient, BLOOD_GROUPS } from './compatibility';
import {
  getPredefinedBloodRequests,
  getPredefinedPublicDonors,
  PREDEFINED_DONORS,
  PREDEFINED_REQUESTS,
} from './predefinedData';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  type DetectedLocation,
  formatLocationWithCoords,
  getUserExactLocation,
  parseLocationTag,
  saveUserExactLocation,
} from './location';

// ------------------------------------------------------------------
// Helpers & Normalization
// ------------------------------------------------------------------
function tsToIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function genId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const stamp = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${stamp}${rand}`;
}

export function maskDonorName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Registered Donor';
  if (parts.length === 1) return parts[0].slice(0, 58);
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`.slice(0, 58);
}

function clip(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function demoResponsesKey(uid: string): string {
  return `donorloop_demo_responses_${uid}`;
}

export function getDemoResponsesMap(uid: string): Record<string, DonorResponseItem> {
  try {
    const raw = window.localStorage.getItem(demoResponsesKey(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveDemoResponse(uid: string, entry: DonorResponseItem): void {
  try {
    const existing = getDemoResponsesMap(uid);
    existing[entry.requestId] = entry;
    window.localStorage.setItem(demoResponsesKey(uid), JSON.stringify(existing));
  } catch {
    // ignore storage quota errors
  }
}

const DEMO_REQUEST_OVERRIDES_KEY = 'donorloop_demo_request_overrides';

function getDemoRequestOverrides(): Record<string, { status?: RequestStatus; updatedAt: string }> {
  try {
    const raw = window.localStorage.getItem(DEMO_REQUEST_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveDemoRequestStatus(requestId: string, status: RequestStatus): void {
  try {
    const existing = getDemoRequestOverrides();
    existing[requestId] = { status, updatedAt: new Date().toISOString() };
    window.localStorage.setItem(DEMO_REQUEST_OVERRIDES_KEY, JSON.stringify(existing));
  } catch {
    // ignore storage quota errors
  }
}

function applyPredefinedRequestState(req: BloodRequestItem, uid?: string | null): BloodRequestItem {
  const override = getDemoRequestOverrides()[req.id];
  const localResp = uid ? getDemoResponsesMap(uid)[req.id] : undefined;
  let acceptedCount = req.acceptedCount;
  let responseCount = req.responseCount;
  let status = override?.status || req.status;

  if (localResp) {
    responseCount += 1;
    if (localResp.status === 'Accepted') {
      acceptedCount += 1;
      if (status === 'Pending') status = 'Matched';
    }
  }

  return {
    ...req,
    acceptedCount,
    responseCount,
    status,
    updatedAt: override?.updatedAt || localResp?.updatedAt || req.updatedAt,
  };
}

export function isRequestClosed(status: RequestStatus): boolean {
  return ['Fulfilled', 'Closed', 'Cancelled'].includes(status);
}

export function isRequestReadyToClose(req: {
  status: RequestStatus;
  acceptedCount: number;
  unitsRequired: number;
}): boolean {
  return !isRequestClosed(req.status) && req.unitsRequired > 0 && req.acceptedCount >= req.unitsRequired;
}

export async function getMyResponsesMap(uid: string): Promise<Record<string, DonorResponseItem>> {
  const result: Record<string, DonorResponseItem> = { ...getDemoResponsesMap(uid) };
  try {
    const respSnap = await getDocs(
      query(collectionGroup(db, 'responses'), where('donorOwnerId', '==', uid), limit(50)),
    );
    for (const d of respSnap.docs) {
      const data = d.data();
      const requestId = String(data.requestId);
      result[requestId] = {
        id: d.id,
        requestId,
        donorId: String(data.donorId),
        donorName: String(data.donorName),
        donorBloodGroup: data.donorBloodGroup as BloodGroup,
        donorCity: String(data.donorCity),
        status: data.status as ResponseStatus,
        note: String(data.note || ''),
        respondedAt: tsToIso(data.respondedAt),
        updatedAt: tsToIso(data.updatedAt),
        isMine: true,
      };
    }
  } catch {
    // non-fatal; keep demo responses
  }
  return result;
}

export function isBootstrappedAdminEmail(email?: string | null, emailVerified?: boolean): boolean {
  return Boolean(
    email &&
      emailVerified === true &&
      email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase(),
  );
}

export async function checkIsAdmin(uid: string, email?: string | null, emailVerified?: boolean): Promise<boolean> {
  if (isBootstrappedAdminEmail(email, emailVerified)) return true;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

async function logActivity(
  actorUid: string,
  actorName: string,
  actorRole: UserRole,
  action: string,
  entityId: string,
): Promise<void> {
  const id = genId('ACT');
  try {
    await setDoc(doc(db, 'activity_logs', id), {
      id,
      actorUid,
      actorName: clip(actorName || 'Member', 100),
      actorRole,
      action: clip(action, 240),
      entityId: clip(entityId, 64),
      timestamp: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit log write
  }
}

// ------------------------------------------------------------------
// Users & Profiles
// ------------------------------------------------------------------
export async function getUserRecord(uid: string): Promise<SafeUser | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    const admin = await checkIsAdmin(uid, auth.currentUser?.email, auth.currentUser?.emailVerified);
    const cachedLoc = getUserExactLocation(uid);
    return {
      id: String(d.id || uid),
      fullName: String(d.fullName || ''),
      email: String(d.email || ''),
      mobile: String(d.mobile || ''),
      city: String(d.city || cachedLoc?.city || ''),
      state: String(d.state || cachedLoc?.state || ''),
      address: cachedLoc?.formattedAddress,
      lat: cachedLoc?.lat ?? null,
      lng: cachedLoc?.lng ?? null,
      role: admin ? 'admin' : ((d.role as UserRole) || 'donor'),
      createdAt: tsToIso(d.createdAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }
}

export async function ensureUserRecord(
  uid: string,
  email: string,
  displayName: string,
  emailVerified: boolean,
  preferredRole: 'donor' | 'requester' = 'donor',
  detectedLocation?: DetectedLocation | null,
): Promise<SafeUser> {
  if (detectedLocation) {
    saveUserExactLocation(uid, detectedLocation);
  }
  const existing = await getUserRecord(uid);
  if (existing) {
    if (detectedLocation && (detectedLocation.city || detectedLocation.state)) {
      try {
        await updateDoc(doc(db, 'users', uid), {
          city: clip(detectedLocation.city || existing.city, 80),
          state: clip(detectedLocation.state || existing.state, 80),
          updatedAt: serverTimestamp(),
        });
        return {
          ...existing,
          city: detectedLocation.city || existing.city,
          state: detectedLocation.state || existing.state,
          address: detectedLocation.formattedAddress,
          lat: detectedLocation.lat,
          lng: detectedLocation.lng,
        };
      } catch {
        // non-fatal
      }
    }
    return existing;
  }

  const isAdmin = await checkIsAdmin(uid, email, emailVerified);
  const role: UserRole = isAdmin ? 'admin' : preferredRole;
  const fullName = clip(displayName || email.split('@')[0] || 'DonorLoop Member', 100);
  const initCity = clip(detectedLocation?.city || '', 80);
  const initState = clip(detectedLocation?.state || '', 80);
  const path = `users/${uid}`;
  try {
    await setDoc(doc(db, 'users', uid), {
      id: uid,
      fullName: fullName.length >= 2 ? fullName : 'Member',
      email: clip(email, 150),
      mobile: '',
      city: initCity,
      state: initState,
      role,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(uid, fullName, role, `Joined DonorLoop as ${role}`, uid);
    return {
      id: uid,
      fullName: fullName.length >= 2 ? fullName : 'Member',
      email: clip(email, 150),
      mobile: '',
      city: initCity,
      state: initState,
      address: detectedLocation?.formattedAddress,
      lat: detectedLocation?.lat ?? null,
      lng: detectedLocation?.lng ?? null,
      role,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  patch: {
    fullName: string;
    mobile: string;
    city: string;
    state: string;
    detectedLocation?: DetectedLocation | null;
  },
): Promise<SafeUser> {
  const path = `users/${uid}`;
  try {
    if (patch.detectedLocation) {
      saveUserExactLocation(uid, patch.detectedLocation);
    }
    const clean = {
      fullName: clip(patch.fullName, 100),
      mobile: clip(patch.mobile, 30),
      city: clip(patch.city || patch.detectedLocation?.city || '', 80),
      state: clip(patch.state || patch.detectedLocation?.state || '', 80),
      updatedAt: serverTimestamp(),
    };
    await updateDoc(doc(db, 'users', uid), clean);

    // Sync linked donor profile if present
    const linkedDonor = await getMyDonorProfile(uid);
    if (linkedDonor) {
      const batch = writeBatch(db);
      batch.update(doc(db, 'donor_public', linkedDonor.id), {
        displayName: maskDonorName(clean.fullName),
        city: clean.city || linkedDonor.city,
        state: clean.state || linkedDonor.state,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'donor_private', linkedDonor.id), {
        fullName: clean.fullName,
        mobile: clean.mobile || linkedDonor.mobile,
        city: clean.city || linkedDonor.city,
        state: clean.state || linkedDonor.state,
        updatedAt: serverTimestamp(),
      });
      if (patch.detectedLocation) {
        const taggedAddress = formatLocationWithCoords(
          patch.detectedLocation.formattedAddress,
          patch.detectedLocation.lat,
          patch.detectedLocation.lng,
          240,
        );
        batch.set(
          doc(db, 'donor_contacts', linkedDonor.id),
          {
            donorId: linkedDonor.id,
            ownerId: uid,
            fullName: clean.fullName,
            bloodGroup: linkedDonor.bloodGroup,
            mobile: clean.mobile || linkedDonor.mobile,
            email: linkedDonor.email,
            address: taggedAddress,
            city: clean.city || linkedDonor.city,
            state: clean.state || linkedDonor.state,
            preferredContact: linkedDonor.preferredContact,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      }
      await batch.commit();
    }

    const updated = await getUserRecord(uid);
    if (!updated) throw new Error('Account record not found after update.');
    return updated;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ------------------------------------------------------------------
// Donors (Split Public / Private Collections)
// ------------------------------------------------------------------
function mapPublicDonor(data: Record<string, unknown>, id: string): PublicDonor {
  return {
    id,
    ownerId: data.ownerId ? String(data.ownerId) : undefined,
    displayName: String(data.displayName || 'Donor'),
    bloodGroup: data.bloodGroup as BloodGroup,
    city: String(data.city || ''),
    district: String(data.district || ''),
    state: String(data.state || ''),
    availability: (data.availability as AvailabilityStatus) || 'Available',
    preferredContact: (data.preferredContact as PreferredContact) || 'WhatsApp',
    verifiedByCoordinator: Boolean(data.verifiedByCoordinator),
    completedConnections: Number(data.completedConnections || 0),
    lastUpdatedAt: tsToIso(data.updatedAt),
    isDemo: Boolean(data.isDemo),
  };
}

export async function getMyDonorProfile(uid: string): Promise<DonorProfile | null> {
  try {
    const privQ = query(
      collection(db, 'donor_private'),
      where('ownerId', '==', uid),
      limit(1),
    );
    const privSnap = await getDocs(privQ);
    if (privSnap.empty) return null;
    const privDoc = privSnap.docs[0];
    const priv = privDoc.data();
    const donorId = String(priv.donorId || privDoc.id);

    const pubSnap = await getDoc(doc(db, 'donor_public', donorId));
    const pub = pubSnap.exists() ? pubSnap.data() : {};
    let savedAddress = '';
    try {
      const contactSnap = await getDoc(doc(db, 'donor_contacts', donorId));
      if (contactSnap.exists()) {
        savedAddress = String(contactSnap.data().address || '');
      }
    } catch {
      // non-fatal
    }

    const parsedSavedAddress = parseLocationTag(savedAddress);
    const cachedLoc = getUserExactLocation(uid);
    const resolvedLat = parsedSavedAddress.coords?.lat ?? cachedLoc?.lat ?? null;
    const resolvedLng = parsedSavedAddress.coords?.lng ?? cachedLoc?.lng ?? null;

    return {
      id: donorId,
      userId: uid,
      fullName: String(priv.fullName || ''),
      age: Number(priv.age || 25),
      bloodGroup: (pub.bloodGroup || priv.bloodGroup) as BloodGroup,
      gender: String(priv.gender || ''),
      mobile: String(priv.mobile || ''),
      email: String(priv.email || ''),
      city: String(pub.city || priv.city || ''),
      area: String(priv.area || ''),
      address:
        parsedSavedAddress.cleanAddress ||
        cachedLoc?.formattedAddress ||
        `${String(priv.area || '')}, ${String(pub.city || priv.city || '')}, ${String(pub.state || priv.state || '')}`,
      lat: resolvedLat,
      lng: resolvedLng,
      state: String(pub.state || priv.state || ''),
      availability: (pub.availability as AvailabilityStatus) || 'Available',
      preferredContact: (pub.preferredContact || priv.preferredContact || 'WhatsApp') as PreferredContact,
      verifiedByCoordinator: Boolean(pub.verifiedByCoordinator),
      isActive: pub.isActive !== false,
      totalResponses: 0,
      completedConnections: Number(pub.completedConnections || 0),
      lastUpdatedAt: tsToIso(pub.updatedAt || priv.updatedAt),
      createdAt: tsToIso(priv.createdAt),
      isDemo: Boolean(pub.isDemo),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'donor_private');
  }
}

export async function upsertDonorProfile(
  user: SafeUser,
  input: {
    fullName: string;
    age: number;
    bloodGroup: BloodGroup;
    gender?: string;
    mobile: string;
    email: string;
    city: string;
    area: string;
    address?: string;
    lat?: number | null;
    lng?: number | null;
    state: string;
    availability: AvailabilityStatus;
    preferredContact: PreferredContact;
  },
  existingProfile: DonorProfile | null,
): Promise<{ donor: DonorProfile; created: boolean }> {
  const donorId = existingProfile ? existingProfile.id : genId('DNR');
  const fullName = clip(input.fullName, 100);
  const mobile = clip(input.mobile, 30);
  const email = clip(input.email, 150);
  const city = clip(input.city, 80);
  const area = clip(input.area, 100);
  const state = clip(input.state, 80);
  const rawAddress = input.address?.trim() || `${area}, ${city}, ${state}`;
  const fullAddress = formatLocationWithCoords(rawAddress, input.lat, input.lng, 240);
  if (typeof input.lat === 'number' && typeof input.lng === 'number') {
    saveUserExactLocation(user.id, {
      lat: input.lat,
      lng: input.lng,
      formattedAddress: parseLocationTag(rawAddress).cleanAddress,
      city,
      area,
      state,
      detectedAt: new Date().toISOString(),
    });
  }
  const age = Math.min(65, Math.max(18, Math.round(Number(input.age) || 25)));
  const gender = clip(input.gender || '', 30);

  const batch = writeBatch(db);
  const pubRef = doc(db, 'donor_public', donorId);
  const privRef = doc(db, 'donor_private', donorId);
  const contactRef = doc(db, 'donor_contacts', donorId);

  try {
    if (!existingProfile) {
      batch.set(pubRef, {
        id: donorId,
        ownerId: user.id,
        displayName: maskDonorName(fullName),
        bloodGroup: input.bloodGroup,
        city,
        district: clip(area, 80),
        state,
        availability: input.availability,
        preferredContact: input.preferredContact,
        verifiedByCoordinator: false,
        isActive: true,
        completedConnections: 0,
        isDemo: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(privRef, {
        donorId,
        ownerId: user.id,
        fullName,
        age,
        gender,
        bloodGroup: input.bloodGroup,
        mobile,
        email,
        city,
        area,
        state,
        preferredContact: input.preferredContact,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(pubRef, {
        displayName: maskDonorName(fullName),
        bloodGroup: input.bloodGroup,
        city,
        district: clip(area, 80),
        state,
        availability: input.availability,
        preferredContact: input.preferredContact,
        isActive: true,
        updatedAt: serverTimestamp(),
      });
      batch.update(privRef, {
        fullName,
        age,
        gender,
        bloodGroup: input.bloodGroup,
        mobile,
        email,
        city,
        area,
        state,
        preferredContact: input.preferredContact,
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(contactRef, {
      donorId,
      ownerId: user.id,
      fullName,
      bloodGroup: input.bloodGroup,
      mobile,
      email,
      address: fullAddress,
      city,
      state,
      preferredContact: input.preferredContact,
      updatedAt: serverTimestamp(),
    });

    // Keep user account profile synced as well
    if (user.role !== 'admin') {
      batch.update(doc(db, 'users', user.id), {
        fullName,
        mobile,
        city,
        state,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await logActivity(
      user.id,
      fullName,
      user.role,
      existingProfile ? `Updated donor profile ${donorId}` : `Registered donor ${donorId}`,
      donorId,
    );

    const saved = await getMyDonorProfile(user.id);
    if (!saved) throw new Error('Unable to load saved donor profile.');
    return { donor: saved, created: !existingProfile };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `donor_public/${donorId}`);
  }
}

export async function updateDonorAvailability(
  donorId: string,
  patch: { availability?: AvailabilityStatus; isActive?: boolean },
): Promise<void> {
  const path = `donor_public/${donorId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.availability) payload.availability = patch.availability;
    if (patch.isActive !== undefined) payload.isActive = patch.isActive;
    await updateDoc(doc(db, 'donor_public', donorId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listPublicDonors(filters?: {
  bloodGroup?: BloodGroup | '';
  city?: string;
  availability?: string;
  q?: string;
  includeCompatible?: boolean;
}): Promise<{ donors: PublicDonor[]; cities: string[] }> {
  try {
    const snap = await getDocs(query(collection(db, 'donor_public'), limit(100)));
    const dbDonors = snap.docs
      .map((d) => mapPublicDonor(d.data() as Record<string, unknown>, d.id))
      .filter((d) => (snap.docs.find((x) => x.id === d.id)?.data().isActive ?? true) !== false);

    // Load authenticated donor addresses & phone numbers if signed in
    const contactMap = new Map<string, { fullName?: string; address?: string; mobile?: string; email?: string }>();
    if (auth.currentUser) {
      try {
        const contactSnap = await getDocs(query(collection(db, 'donor_contacts'), limit(120)));
        for (const cd of contactSnap.docs) {
          const c = cd.data();
          contactMap.set(cd.id, {
            fullName: String(c.fullName || ''),
            address: String(c.address || ''),
            mobile: String(c.mobile || ''),
            email: String(c.email || ''),
          });
        }
      } catch {
        // Non-fatal if rule denies
      }
    }

    const byId = new Map<string, PublicDonor>();
    // Predefined demo roster ensures all 8 blood groups & 3 A+ donors are immediately usable
    for (const demo of getPredefinedPublicDonors()) {
      byId.set(demo.id, { ...demo });
    }
    // Live Firestore records always override predefined entries of the same ID
    for (const live of dbDonors) {
      const contact = contactMap.get(live.id);
      const parsedAddr = parseLocationTag(contact?.address || byId.get(live.id)?.address || '');
      byId.set(live.id, {
        ...live,
        displayName: contact?.fullName || live.displayName,
        address: parsedAddr.cleanAddress || `${live.district}, ${live.city}, ${live.state}`,
        lat: parsedAddr.coords?.lat ?? null,
        lng: parsedAddr.coords?.lng ?? null,
        mobile: contact?.mobile || byId.get(live.id)?.mobile,
        email: contact?.email || byId.get(live.id)?.email,
      });
    }

    const all = Array.from(byId.values());

    const citySet = new Set<string>();
    for (const d of all) {
      if (d.city) citySet.add(d.city);
    }

    let items = all.map((d) => ({ ...d }));
    const targetBg = filters?.bloodGroup;
    if (targetBg) {
      items = items
        .filter((d) =>
          filters.includeCompatible
            ? canDonorSupportRecipient(d.bloodGroup, targetBg)
            : d.bloodGroup === targetBg,
        )
        .map((d) => ({
          ...d,
          matchType: d.bloodGroup === targetBg ? 'exact' : 'compatible',
        }));
    }

    if (filters?.city) {
      const targetCity = filters.city.toLowerCase();
      items = items.filter((d) => d.city.toLowerCase() === targetCity);
    }
    if (filters?.availability) {
      items = items.filter((d) => d.availability === filters.availability);
    }
    if (filters?.q?.trim()) {
      const q = filters.q.trim().toLowerCase();
      items = items.filter(
        (d) =>
          d.id.toLowerCase().includes(q) ||
          d.displayName.toLowerCase().includes(q) ||
          d.city.toLowerCase().includes(q) ||
          d.district.toLowerCase().includes(q) ||
          d.state.toLowerCase().includes(q),
      );
    }

    items.sort((a, b) => {
      if (a.availability !== b.availability) {
        return a.availability === 'Available' ? -1 : 1;
      }
      if (a.matchType !== b.matchType) {
        return a.matchType === 'exact' ? -1 : 1;
      }
      return b.lastUpdatedAt.localeCompare(a.lastUpdatedAt);
    });

    return { donors: items, cities: Array.from(citySet).sort() };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'donor_public');
  }
}

// ------------------------------------------------------------------
// Blood Requests
// ------------------------------------------------------------------
function mapBloodRequest(data: Record<string, unknown>, id: string): BloodRequestItem {
  const parsedLoc = parseLocationTag(String(data.hospitalLocation || ''));
  return {
    id,
    requesterId: String(data.requesterId || ''),
    requesterName: String(data.requesterName || ''),
    patientReferenceName: String(data.patientReferenceName || ''),
    bloodGroup: data.bloodGroup as BloodGroup,
    unitsRequired: Number(data.unitsRequired || 1),
    hospitalName: String(data.hospitalName || ''),
    hospitalCity: String(data.hospitalCity || ''),
    hospitalLocation: parsedLoc.cleanAddress,
    lat: parsedLoc.coords?.lat ?? null,
    lng: parsedLoc.coords?.lng ?? null,
    requiredDate: String(data.requiredDate || ''),
    description: String(data.description || ''),
    requesterContactPhone: null,
    requesterContactEmail: null,
    urgency: (data.urgency as RequestUrgency) || 'Normal',
    status: (data.status as RequestStatus) || 'Pending',
    responseCount: Number(data.responseCount || 0),
    acceptedCount: Number(data.acceptedCount || 0),
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
    isDemo: Boolean(data.isDemo),
  };
}

export async function listBloodRequests(filters?: {
  bloodGroup?: BloodGroup | '';
  urgency?: RequestUrgency | '';
  status?: RequestStatus | '';
  city?: string;
  q?: string;
}): Promise<{ requests: BloodRequestItem[]; cities: string[] }> {
  try {
    const snap = await getDocs(
      query(collection(db, 'requests'), orderBy('createdAt', 'desc'), limit(100)),
    );
    const dbReqs = snap.docs.map((d) => mapBloodRequest(d.data() as Record<string, unknown>, d.id));
    const reqById = new Map<string, BloodRequestItem>();
    const currentUid = auth.currentUser?.uid || null;
    for (const demoReq of getPredefinedBloodRequests()) {
      reqById.set(demoReq.id, applyPredefinedRequestState(demoReq, currentUid));
    }
    for (const liveReq of dbReqs) {
      const demoFallback = reqById.get(liveReq.id);
      reqById.set(liveReq.id, {
        ...liveReq,
        requesterContactPhone: liveReq.requesterContactPhone || demoFallback?.requesterContactPhone || null,
        requesterContactEmail: liveReq.requesterContactEmail || demoFallback?.requesterContactEmail || null,
      });
    }
    const all = Array.from(reqById.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const cities = Array.from(new Set(all.map((r) => r.hospitalCity).filter(Boolean))).sort();

    let items = all;
    if (filters?.bloodGroup) items = items.filter((r) => r.bloodGroup === filters.bloodGroup);
    if (filters?.urgency) items = items.filter((r) => r.urgency === filters.urgency);
    if (filters?.status) items = items.filter((r) => r.status === filters.status);
    if (filters?.city) {
      const c = filters.city.toLowerCase();
      items = items.filter((r) => r.hospitalCity.toLowerCase() === c);
    }
    if (filters?.q?.trim()) {
      const q = filters.q.trim().toLowerCase();
      items = items.filter(
        (r) =>
          r.id.toLowerCase().includes(q) ||
          r.patientReferenceName.toLowerCase().includes(q) ||
          r.hospitalName.toLowerCase().includes(q) ||
          r.hospitalCity.toLowerCase().includes(q),
      );
    }

    return { requests: items, cities };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'requests');
  }
}

export async function createBloodRequest(
  user: SafeUser,
  input: {
    patientReferenceName: string;
    bloodGroup: BloodGroup;
    unitsRequired: number;
    hospitalName: string;
    hospitalCity: string;
    hospitalLocation: string;
    lat?: number | null;
    lng?: number | null;
    requiredDate: string;
    urgency: RequestUrgency;
    description: string;
    requesterContactPhone: string;
    requesterContactEmail: string;
  },
): Promise<{ request: BloodRequestItem; matchingAvailableDonors: number }> {
  const requestId = genId('REQ');
  const hospitalCity = clip(input.hospitalCity, 80);
  const hospitalName = clip(input.hospitalName, 140);
  const taggedHospitalLocation = formatLocationWithCoords(
    input.hospitalLocation,
    input.lat,
    input.lng,
    160,
  );
  if (typeof input.lat === 'number' && typeof input.lng === 'number') {
    saveUserExactLocation(user.id, {
      lat: input.lat,
      lng: input.lng,
      formattedAddress: parseLocationTag(input.hospitalLocation).cleanAddress,
      city: hospitalCity,
      area: '',
      state: user.state || '',
      detectedAt: new Date().toISOString(),
    });
  }

  // Duplicate active request guard (same requester + blood group + hospital + date)
  try {
    const dupQ = query(
      collection(db, 'requests'),
      where('requesterId', '==', user.id),
      limit(30),
    );
    const dupSnap = await getDocs(dupQ);
    const duplicate = dupSnap.docs.find((docSnap) => {
      const d = docSnap.data();
      return (
        !['Fulfilled', 'Closed', 'Cancelled'].includes(String(d.status)) &&
        d.bloodGroup === input.bloodGroup &&
        String(d.hospitalName || '').toLowerCase() === hospitalName.toLowerCase() &&
        d.requiredDate === input.requiredDate
      );
    });
    if (duplicate) {
      throw new Error(
        `A matching active request (${duplicate.id}) already exists for ${input.bloodGroup} at ${hospitalName} on ${input.requiredDate}.`,
      );
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('already exists')) throw error;
    handleFirestoreError(error, OperationType.LIST, 'requests');
  }

  const batch = writeBatch(db);
  try {
    batch.set(doc(db, 'requests', requestId), {
      id: requestId,
      requesterId: user.id,
      requesterName: clip(user.fullName || 'Requester', 100),
      patientReferenceName: clip(input.patientReferenceName, 120),
      bloodGroup: input.bloodGroup,
      unitsRequired: Math.min(15, Math.max(1, Math.round(Number(input.unitsRequired) || 1))),
      hospitalName,
      hospitalCity,
      hospitalLocation: taggedHospitalLocation,
      requiredDate: clip(input.requiredDate, 10),
      description: clip(input.description, 1000),
      urgency: input.urgency,
      status: 'Pending',
      responseCount: 0,
      acceptedCount: 0,
      isDemo: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'request_private', requestId), {
      requestId,
      requesterId: user.id,
      requesterContactPhone: clip(input.requesterContactPhone, 30),
      requesterContactEmail: clip(input.requesterContactEmail, 150),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    await logActivity(
      user.id,
      user.fullName,
      user.role,
      `Created ${input.urgency} ${input.bloodGroup} request ${requestId}`,
      requestId,
    );

    const { donors } = await listPublicDonors({
      bloodGroup: input.bloodGroup,
      availability: 'Available',
      includeCompatible: true,
    });

    const createdSnap = await getDoc(doc(db, 'requests', requestId));
    return {
      request: mapBloodRequest(createdSnap.data() as Record<string, unknown>, requestId),
      matchingAvailableDonors: donors.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `requests/${requestId}`);
  }
}

export async function getRequestDetail(
  requestId: string,
  user: SafeUser | null,
  donorProfile: DonorProfile | null,
): Promise<{
  request: BloodRequestItem;
  responses: DonorResponseItem[];
  matchingDonors: PublicDonor[];
  permissions: { canManage: boolean; canInvite: boolean; canSeeRequesterContact: boolean };
}> {
  try {
    const reqSnap = await getDoc(doc(db, 'requests', requestId));
    let reqItem: BloodRequestItem;
    if (!reqSnap.exists()) {
      const demoMatch = getPredefinedBloodRequests().find((r) => r.id === requestId);
      if (!demoMatch) throw new Error('Blood request not found.');
      reqItem = applyPredefinedRequestState(demoMatch, user?.id);
    } else {
      reqItem = mapBloodRequest(reqSnap.data() as Record<string, unknown>, requestId);
    }

    const isAdmin = user?.role === 'admin';
    const isOwner = Boolean(user && reqItem.requesterId === user.id);
    const canManage = isAdmin || isOwner;
    const canInvite = canManage;
    const isPredefinedOnly = !reqSnap.exists();

    let responses: DonorResponseItem[] = [];
    if (user && (canManage || donorProfile) && !isPredefinedOnly) {
      if (canManage) {
        const respQ = isAdmin
          ? query(collection(db, 'requests', requestId, 'responses'), limit(50))
          : query(
              collection(db, 'requests', requestId, 'responses'),
              where('requesterId', '==', reqItem.requesterId),
              limit(50),
            );
        const respSnap = await getDocs(respQ);
        responses = respSnap.docs.map((d) => {
          const r = d.data();
          const accepted = r.status === 'Accepted';
          return {
            id: d.id,
            requestId: String(r.requestId),
            donorId: String(r.donorId),
            donorOwnerId: String(r.donorOwnerId || d.id),
            donorName: String(r.donorName),
            donorBloodGroup: r.donorBloodGroup as BloodGroup,
            donorCity: String(r.donorCity),
            status: r.status as ResponseStatus,
            note: String(r.note || ''),
            respondedAt: tsToIso(r.respondedAt),
            updatedAt: tsToIso(r.updatedAt),
            isMine: r.donorOwnerId === user.id,
            donorContact: accepted
              ? {
                  mobile: String(r.sharedMobile || ''),
                  email: String(r.sharedEmail || ''),
                  preferredContact: (r.sharedPreferredContact || 'WhatsApp') as PreferredContact,
                  area: String(r.sharedArea || ''),
                }
              : null,
          };
        });
      } else {
        const mySnap = await getDoc(doc(db, 'requests', requestId, 'responses', user.id));
        if (mySnap.exists()) {
          const r = mySnap.data();
          responses = [
            {
              id: mySnap.id,
              requestId: String(r.requestId),
              donorId: String(r.donorId),
              donorName: String(r.donorName),
              donorBloodGroup: r.donorBloodGroup as BloodGroup,
              donorCity: String(r.donorCity),
              status: r.status as ResponseStatus,
              note: String(r.note || ''),
              respondedAt: tsToIso(r.respondedAt),
              updatedAt: tsToIso(r.updatedAt),
              isMine: true,
              donorContact: null,
            },
          ];
        }
      }
    }

    // Merge local response for predefined demo requests not yet seeded in Firestore
    if (user && !responses.some((r) => r.isMine)) {
      const localResp = getDemoResponsesMap(user.id)[requestId];
      if (localResp) {
        responses = [localResp, ...responses];
      }
    }

    const iAccepted = responses.some((r) => r.isMine && r.status === 'Accepted');
    const canSeeRequesterContact = canManage || iAccepted;

    if (canSeeRequesterContact && !isPredefinedOnly) {
      try {
        const privSnap = await getDoc(doc(db, 'request_private', requestId));
        if (privSnap.exists()) {
          const p = privSnap.data();
          reqItem.requesterContactPhone = String(p.requesterContactPhone || '');
          reqItem.requesterContactEmail = String(p.requesterContactEmail || '');
        }
      } catch {
        // Ignore if not yet permitted
      }
    }

    if (!canSeeRequesterContact && isPredefinedOnly) {
      reqItem.requesterContactPhone = null;
      reqItem.requesterContactEmail = null;
    }

    const { donors } = await listPublicDonors({
      bloodGroup: reqItem.bloodGroup,
      availability: 'Available',
      includeCompatible: true,
    });

    const respondedDonorIds = new Set(responses.map((r) => r.donorId));
    const matchingDonors = donors.slice(0, 12).map((d) => ({
      ...d,
      alreadyResponded: respondedDonorIds.has(d.id),
    }));

    return {
      request: reqItem,
      responses,
      matchingDonors,
      permissions: { canManage, canInvite, canSeeRequesterContact },
    };
  } catch (error) {
    if (error instanceof Error && error.message === 'Blood request not found.') throw error;
    handleFirestoreError(error, OperationType.GET, `requests/${requestId}`);
  }
}

export async function respondToBloodRequest(
  requestId: string,
  user: SafeUser,
  donorProfile: DonorProfile,
  decision: 'Accepted' | 'Declined',
  note: string,
): Promise<{ acceptedCount: number; unitsRequired: number; targetReached: boolean; status: RequestStatus }> {
  const path = `requests/${requestId}/responses/${user.id}`;
  try {
    const reqRef = doc(db, 'requests', requestId);
    const reqSnap = await getDoc(reqRef);
    if (!reqSnap.exists()) {
      const demoReq = getPredefinedBloodRequests().find((r) => r.id === requestId);
      if (!demoReq) throw new Error('Request not found.');
      const nowIso = new Date().toISOString();
      const prevDemo = getDemoResponsesMap(user.id)[requestId];
      saveDemoResponse(user.id, {
        id: user.id,
        requestId,
        donorId: donorProfile.id,
        donorName: clip(donorProfile.fullName, 100),
        donorBloodGroup: donorProfile.bloodGroup,
        donorCity: clip(donorProfile.city, 80),
        status: decision,
        note: clip(note, 500),
        respondedAt: prevDemo?.respondedAt || nowIso,
        updatedAt: nowIso,
        isMine: true,
        request: demoReq,
      });
      const updatedDemo = applyPredefinedRequestState(demoReq, user.id);
      return {
        acceptedCount: updatedDemo.acceptedCount,
        unitsRequired: updatedDemo.unitsRequired,
        targetReached: isRequestReadyToClose(updatedDemo),
        status: updatedDemo.status,
      };
    }
    const reqData = reqSnap.data();

    const respRef = doc(db, 'requests', requestId, 'responses', user.id);
    const existingResp = await getDoc(respRef);
    const prevStatus = existingResp.exists() ? (existingResp.data().status as ResponseStatus) : null;

    let nextResponseCount = Number(reqData.responseCount || 0);
    let nextAcceptedCount = Number(reqData.acceptedCount || 0);
    if (!existingResp.exists()) nextResponseCount += 1;
    if (decision === 'Accepted' && prevStatus !== 'Accepted') nextAcceptedCount += 1;
    if (decision === 'Declined' && prevStatus === 'Accepted') {
      nextAcceptedCount = Math.max(0, nextAcceptedCount - 1);
    }

    const unitsRequired = Number(reqData.unitsRequired || 1);
    const nextReqStatus: RequestStatus =
      reqData.status === 'Pending' && decision === 'Accepted'
        ? 'Matched'
        : (reqData.status as RequestStatus);

    const shared =
      decision === 'Accepted'
        ? {
            sharedMobile: clip(donorProfile.mobile, 30),
            sharedEmail: clip(donorProfile.email, 150),
            sharedPreferredContact: clip(donorProfile.preferredContact, 30),
            sharedArea: clip(donorProfile.area, 100),
          }
        : {
            sharedMobile: '',
            sharedEmail: '',
            sharedPreferredContact: clip(donorProfile.preferredContact, 30),
            sharedArea: '',
          };

    const batch = writeBatch(db);
    if (!existingResp.exists()) {
      batch.set(respRef, {
        id: user.id,
        requestId,
        donorId: donorProfile.id,
        donorOwnerId: user.id,
        requesterId: String(reqData.requesterId),
        donorName: clip(donorProfile.fullName, 100),
        donorBloodGroup: donorProfile.bloodGroup,
        donorCity: clip(donorProfile.city, 80),
        status: decision,
        note: clip(note, 500),
        ...shared,
        respondedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(respRef, {
        donorName: clip(donorProfile.fullName, 100),
        donorBloodGroup: donorProfile.bloodGroup,
        donorCity: clip(donorProfile.city, 80),
        status: decision,
        note: clip(note, 500),
        ...shared,
        updatedAt: serverTimestamp(),
      });
    }

    if (!['Fulfilled', 'Closed', 'Cancelled'].includes(String(reqData.status))) {
      batch.update(reqRef, {
        responseCount: nextResponseCount,
        acceptedCount: nextAcceptedCount,
        status: nextReqStatus,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await logActivity(
      user.id,
      donorProfile.fullName,
      user.role,
      `${decision} request ${requestId}`,
      requestId,
    );
    return {
      acceptedCount: nextAcceptedCount,
      unitsRequired,
      targetReached:
        !isRequestClosed(nextReqStatus) && unitsRequired > 0 && nextAcceptedCount >= unitsRequired,
      status: nextReqStatus,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function inviteDonorToRequest(
  requestId: string,
  donor: PublicDonor,
  user: SafeUser,
  note: string,
): Promise<void> {
  try {
    const pubSnap = await getDoc(doc(db, 'donor_public', donor.id));
    if (!pubSnap.exists()) throw new Error('Donor listing not found.');
    const donorOwnerId = String(pubSnap.data().ownerId);
    const reqRef = doc(db, 'requests', requestId);
    const reqSnap = await getDoc(reqRef);
    if (!reqSnap.exists()) throw new Error('Request not found.');
    const reqData = reqSnap.data();

    const respRef = doc(db, 'requests', requestId, 'responses', donorOwnerId);
    const existing = await getDoc(respRef);
    if (existing.exists()) throw new Error('An invitation or response is already logged for this donor.');

    const batch = writeBatch(db);
    batch.set(respRef, {
      id: donorOwnerId,
      requestId,
      donorId: donor.id,
      donorOwnerId,
      requesterId: String(reqData.requesterId),
      donorName: clip(donor.displayName, 100),
      donorBloodGroup: donor.bloodGroup,
      donorCity: clip(donor.city, 80),
      status: 'Invited',
      note: clip(note, 500),
      sharedMobile: '',
      sharedEmail: '',
      sharedPreferredContact: clip(donor.preferredContact, 30),
      sharedArea: '',
      respondedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(reqRef, {
      responseCount: Number(reqData.responseCount || 0) + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await logActivity(user.id, user.fullName, user.role, `Invited donor ${donor.id} to ${requestId}`, requestId);
  } catch (error) {
    if (error instanceof Error && error.message.includes('already logged')) throw error;
    handleFirestoreError(error, OperationType.WRITE, `requests/${requestId}/responses`);
  }
}

export async function updateRequestStatus(
  requestId: string,
  status: RequestStatus,
  user: SafeUser,
): Promise<void> {
  try {
    const reqRef = doc(db, 'requests', requestId);
    const reqSnap = await getDoc(reqRef);
    if (!reqSnap.exists()) {
      const demoReq = getPredefinedBloodRequests().find((r) => r.id === requestId);
      if (!demoReq) throw new Error('Request not found.');
      saveDemoRequestStatus(requestId, status);
      return;
    }
    await updateDoc(reqRef, {
      status,
      updatedAt: serverTimestamp(),
    });
    await logActivity(user.id, user.fullName, user.role, `Changed ${requestId} status to ${status}`, requestId);
  } catch (error) {
    if (error instanceof Error && error.message === 'Request not found.') throw error;
    handleFirestoreError(error, OperationType.UPDATE, `requests/${requestId}`);
  }
}

export async function deleteBloodRequest(requestId: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'requests', requestId));
    batch.delete(doc(db, 'request_private', requestId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `requests/${requestId}`);
  }
}

// ------------------------------------------------------------------
// Dashboard Queries
// ------------------------------------------------------------------
export async function getMyRequests(uid: string): Promise<BloodRequestItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'requests'), where('requesterId', '==', uid), limit(50)),
    );
    const items = snap.docs
      .map((d) => mapBloodRequest(d.data() as Record<string, unknown>, d.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    // Attach accepted responses for requester convenience
    for (const r of items) {
      try {
        const respSnap = await getDocs(
          query(
            collection(db, 'requests', r.id, 'responses'),
            where('requesterId', '==', uid),
            limit(30),
          ),
        );
        r.responses = respSnap.docs.map((rd) => {
          const data = rd.data();
          const accepted = data.status === 'Accepted';
          return {
            id: rd.id,
            requestId: String(data.requestId),
            donorId: String(data.donorId),
            donorOwnerId: String(data.donorOwnerId || rd.id),
            donorName: String(data.donorName),
            donorBloodGroup: data.donorBloodGroup as BloodGroup,
            donorCity: String(data.donorCity),
            status: data.status as ResponseStatus,
            note: String(data.note || ''),
            respondedAt: tsToIso(data.respondedAt),
            updatedAt: tsToIso(data.updatedAt),
            donorContact: accepted
              ? {
                  mobile: String(data.sharedMobile || ''),
                  email: String(data.sharedEmail || ''),
                  preferredContact: (data.sharedPreferredContact || 'WhatsApp') as PreferredContact,
                  area: String(data.sharedArea || ''),
                }
              : null,
          };
        });
      } catch {
        r.responses = [];
      }
    }
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'requests');
  }
}

export async function getDonorWorkspaceData(
  uid: string,
  donorProfile: DonorProfile | null,
): Promise<{
  responses: DonorResponseItem[];
  matchingRequests: BloodRequestItem[];
}> {
  try {
    const [respSnap, reqSnap] = await Promise.all([
      getDocs(
        query(collectionGroup(db, 'responses'), where('donorOwnerId', '==', uid), limit(50)),
      ),
      getDocs(query(collection(db, 'requests'), orderBy('createdAt', 'desc'), limit(50))),
    ]);

    const dbReqs = reqSnap.docs.map((d) => mapBloodRequest(d.data() as Record<string, unknown>, d.id));
    const reqMap = new Map<string, BloodRequestItem>();
    for (const demoReq of getPredefinedBloodRequests()) {
      reqMap.set(demoReq.id, applyPredefinedRequestState(demoReq, uid));
    }
    for (const liveReq of dbReqs) {
      reqMap.set(liveReq.id, liveReq);
    }
    const allReqs = Array.from(reqMap.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );

    const respByReq = new Map<string, DonorResponseItem>();
    const localDemoResps = getDemoResponsesMap(uid);
    for (const [reqId, resp] of Object.entries(localDemoResps)) {
      respByReq.set(reqId, { ...resp, request: reqMap.get(reqId) || resp.request || null });
    }
    for (const d of respSnap.docs) {
      const data = d.data();
      const requestId = String(data.requestId);
      respByReq.set(requestId, {
        id: d.id,
        requestId,
        donorId: String(data.donorId),
        donorName: String(data.donorName),
        donorBloodGroup: data.donorBloodGroup as BloodGroup,
        donorCity: String(data.donorCity),
        status: data.status as ResponseStatus,
        note: String(data.note || ''),
        respondedAt: tsToIso(data.respondedAt),
        updatedAt: tsToIso(data.updatedAt),
        isMine: true,
        request: reqMap.get(requestId) || null,
      });
    }

    const responses: DonorResponseItem[] = Array.from(respByReq.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );

    const matchingRequests = donorProfile
      ? allReqs
          .filter(
            (r) =>
              ['Pending', 'Matched', 'In Progress'].includes(r.status) &&
              r.requesterId !== uid &&
              canDonorSupportRecipient(donorProfile.bloodGroup, r.bloodGroup),
          )
          .map((r) => ({
            ...r,
            matchType: (r.bloodGroup === donorProfile.bloodGroup ? 'exact' : 'compatible') as
              | 'exact'
              | 'compatible',
            myResponse: respByReq.get(r.id) || null,
          }))
      : [];

    return { responses, matchingRequests };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'responses');
  }
}

// ------------------------------------------------------------------
// Platform Stats (bounded public reads)
// ------------------------------------------------------------------
export async function getPlatformStats(): Promise<PlatformStats> {
  try {
    const [{ donors }, { requests: reqs }] = await Promise.all([
      listPublicDonors(),
      listBloodRequests(),
    ]);

    const activeStatuses = new Set(['Pending', 'Matched', 'In Progress']);
    const activeRequests = reqs.filter((r) => activeStatuses.has(String(r.status))).length;
    const fulfilledRequests = reqs.filter((r) => ['Fulfilled', 'Closed'].includes(String(r.status))).length;
    const acceptedSum = reqs.reduce((acc, r) => acc + Number(r.acceptedCount || 0), 0);

    const bloodGroupCounts = BLOOD_GROUPS.map((bg) => {
      const groupDonors = donors.filter((d) => d.bloodGroup === bg);
      return {
        bloodGroup: bg,
        totalDonors: groupDonors.length,
        availableDonors: groupDonors.filter((d) => d.availability === 'Available').length,
        openRequests: reqs.filter((r) => r.bloodGroup === bg && activeStatuses.has(String(r.status))).length,
      };
    });

    return {
      isDemonstrationData: donors.some((d) => Boolean(d.isDemo)),
      registeredDonors: donors.length,
      availableDonors: donors.filter((d) => d.availability === 'Available').length,
      bloodRequests: reqs.length,
      successfulConnections: Math.max(acceptedSum, fulfilledRequests),
      activeRequests,
      fulfilledRequests,
      bloodGroupCounts,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'donor_public');
  }
}

// ------------------------------------------------------------------
// Contact Inquiries
// ------------------------------------------------------------------
export async function submitContactMessage(input: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<{ id: string }> {
  const id = genId('MSG');
  try {
    await setDoc(doc(db, 'contact_messages', id), {
      id,
      name: clip(input.name, 100),
      email: clip(input.email, 150),
      subject: clip(input.subject, 160),
      message: clip(input.message, 2000),
      resolved: false,
      createdAt: serverTimestamp(),
    });
    return { id };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `contact_messages/${id}`);
  }
}

// ------------------------------------------------------------------
// Admin Console
// ------------------------------------------------------------------
export async function getAdminOverview() {
  try {
    const [usersSnap, pubDonorsSnap, privDonorsSnap, reqsSnap, msgsSnap, logsSnap, allRespSnap] =
      await Promise.all([
        getDocs(query(collection(db, 'users'), limit(100))),
        getDocs(query(collection(db, 'donor_public'), limit(100))),
        getDocs(query(collection(db, 'donor_private'), limit(100))),
        getDocs(query(collection(db, 'requests'), orderBy('createdAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'contact_messages'), orderBy('createdAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'activity_logs'), orderBy('timestamp', 'desc'), limit(50))),
        getDocs(query(collectionGroup(db, 'responses'), limit(200))),
      ]);

    const users: SafeUser[] = usersSnap.docs.map((d) => {
      const u = d.data();
      return {
        id: d.id,
        fullName: String(u.fullName || ''),
        email: String(u.email || ''),
        mobile: String(u.mobile || ''),
        city: String(u.city || ''),
        state: String(u.state || ''),
        role: (u.role as UserRole) || 'donor',
        createdAt: tsToIso(u.createdAt),
      };
    });

    const pubMap = new Map(pubDonorsSnap.docs.map((d) => [d.id, d.data()]));
    const donors: DonorProfile[] = privDonorsSnap.docs.map((d) => {
      const priv = d.data();
      const pub = pubMap.get(d.id) || {};
      return {
        id: d.id,
        userId: String(priv.ownerId || ''),
        fullName: String(priv.fullName || pub.displayName || ''),
        age: Number(priv.age || 25),
        bloodGroup: (pub.bloodGroup || priv.bloodGroup) as BloodGroup,
        gender: String(priv.gender || ''),
        mobile: String(priv.mobile || ''),
        email: String(priv.email || ''),
        city: String(pub.city || priv.city || ''),
        area: String(priv.area || pub.district || ''),
        state: String(pub.state || priv.state || ''),
        availability: (pub.availability as AvailabilityStatus) || 'Available',
        preferredContact: (pub.preferredContact || priv.preferredContact || 'WhatsApp') as PreferredContact,
        verifiedByCoordinator: Boolean(pub.verifiedByCoordinator),
        isActive: pub.isActive !== false,
        totalResponses: 0,
        completedConnections: Number(pub.completedConnections || 0),
        lastUpdatedAt: tsToIso(pub.updatedAt || priv.updatedAt),
        createdAt: tsToIso(priv.createdAt),
        isDemo: Boolean(pub.isDemo),
      };
    });

    // Include any public-only demo donor records not present in donor_private
    for (const [id, pub] of pubMap.entries()) {
      if (!donors.some((d) => d.id === id)) {
        donors.push({
          id,
          userId: String(pub.ownerId || ''),
          fullName: String(pub.displayName || 'Demo Donor'),
          age: 26,
          bloodGroup: pub.bloodGroup as BloodGroup,
          mobile: 'Hidden (Demo)',
          email: 'demo@donorloop.example',
          city: String(pub.city || ''),
          area: String(pub.district || ''),
          state: String(pub.state || ''),
          availability: (pub.availability as AvailabilityStatus) || 'Available',
          preferredContact: (pub.preferredContact as PreferredContact) || 'WhatsApp',
          verifiedByCoordinator: Boolean(pub.verifiedByCoordinator),
          isActive: pub.isActive !== false,
          totalResponses: 0,
          completedConnections: Number(pub.completedConnections || 0),
          lastUpdatedAt: tsToIso(pub.updatedAt),
          createdAt: tsToIso(pub.createdAt),
          isDemo: Boolean(pub.isDemo),
        });
      }
    }

    const requests = reqsSnap.docs.map((d) => mapBloodRequest(d.data() as Record<string, unknown>, d.id));
    const messages: ContactMessage[] = msgsSnap.docs.map((d) => {
      const m = d.data();
      return {
        id: d.id,
        name: String(m.name || ''),
        email: String(m.email || ''),
        subject: String(m.subject || ''),
        message: String(m.message || ''),
        resolved: Boolean(m.resolved),
        createdAt: tsToIso(m.createdAt),
      };
    });
    const activityLog: ActivityLog[] = logsSnap.docs.map((d) => {
      const a = d.data();
      return {
        id: d.id,
        actorName: String(a.actorName || ''),
        actorRole: String(a.actorRole || ''),
        action: String(a.action || ''),
        entityId: String(a.entityId || ''),
        timestamp: tsToIso(a.timestamp),
      };
    });

    const totalResponses = allRespSnap.size;
    const acceptedResponses = allRespSnap.docs.filter((d) => d.data().status === 'Accepted').length;
    const activeRequests = requests.filter((r) =>
      ['Pending', 'Matched', 'In Progress'].includes(r.status),
    ).length;

    const statusCounts = new Map<string, number>();
    const urgencyCounts = new Map<string, number>();
    for (const r of requests) {
      statusCounts.set(r.status, (statusCounts.get(r.status) || 0) + 1);
      urgencyCounts.set(r.urgency, (urgencyCounts.get(r.urgency) || 0) + 1);
    }

    return {
      summary: {
        totalUsers: users.length,
        totalDonors: donors.length,
        availableDonors: donors.filter((d) => d.availability === 'Available' && d.isActive).length,
        totalRequests: requests.length,
        activeRequests,
        fulfilledRequests: requests.filter((r) => ['Fulfilled', 'Closed'].includes(r.status)).length,
        totalResponses,
        acceptedResponses,
        openMessages: messages.filter((m) => !m.resolved).length,
      },
      analytics: {
        bloodGroupDistribution: BLOOD_GROUPS.map((bg) => ({
          bloodGroup: bg,
          donors: donors.filter((d) => d.bloodGroup === bg).length,
          available: donors.filter((d) => d.bloodGroup === bg && d.availability === 'Available').length,
          requests: requests.filter((r) => r.bloodGroup === bg).length,
        })),
        statusDistribution: Array.from(statusCounts.entries()).map(([status, count]) => ({ status, count })),
        urgencyDistribution: Array.from(urgencyCounts.entries()).map(([urgency, count]) => ({ urgency, count })),
      },
      users,
      donors,
      requests,
      messages,
      activityLog,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_overview');
  }
}

export async function adminVerifyDonor(donorId: string, verified: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'donor_public', donorId), {
      verifiedByCoordinator: verified,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `donor_public/${donorId}`);
  }
}

export async function adminResolveMessage(msgId: string, resolved: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'contact_messages', msgId), { resolved });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `contact_messages/${msgId}`);
  }
}

export async function adminSeedDemoData(adminUser: SafeUser): Promise<number> {
  // Explicit admin action seeding the 12 predefined donors (with addresses/phones) + 6 predefined requests
  const soonDate = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  const batch = writeBatch(db);

  for (const d of PREDEFINED_DONORS) {
    batch.set(doc(db, 'donor_public', d.id), {
      id: d.id,
      ownerId: d.ownerId,
      displayName: d.displayName,
      bloodGroup: d.bloodGroup,
      city: d.city,
      district: d.district,
      state: d.state,
      availability: d.availability,
      preferredContact: d.preferredContact,
      verifiedByCoordinator: d.verifiedByCoordinator,
      isActive: true,
      completedConnections: d.completedConnections,
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'donor_contacts', d.id), {
      donorId: d.id,
      ownerId: d.ownerId,
      fullName: d.fullName,
      bloodGroup: d.bloodGroup,
      mobile: d.mobile,
      email: d.email,
      address: d.address,
      city: d.city,
      state: d.state,
      preferredContact: d.preferredContact,
      updatedAt: serverTimestamp(),
    });
  }

  for (const r of PREDEFINED_REQUESTS) {
    batch.set(doc(db, 'requests', r.id), {
      id: r.id,
      requesterId: r.requesterId,
      requesterName: clip(r.requesterName, 100),
      patientReferenceName: clip(r.patientReferenceName, 120),
      bloodGroup: r.bloodGroup,
      unitsRequired: r.unitsRequired,
      hospitalName: clip(r.hospitalName, 140),
      hospitalCity: clip(r.hospitalCity, 80),
      hospitalLocation: clip(r.hospitalLocation, 160),
      requiredDate: soonDate(r.requiredDateOffsetDays),
      description: clip(r.description, 1000),
      urgency: r.urgency,
      status: r.status,
      responseCount: r.responseCount,
      acceptedCount: r.acceptedCount,
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'request_private', r.id), {
      requestId: r.id,
      requesterId: r.requesterId,
      requesterContactPhone: clip(r.requesterContactPhone, 30),
      requesterContactEmail: clip(r.requesterContactEmail, 150),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    const total = PREDEFINED_DONORS.length + PREDEFINED_REQUESTS.length;
    await logActivity(
      adminUser.id,
      adminUser.fullName,
      'admin',
      `Synced ${PREDEFINED_DONORS.length} predefined donors and ${PREDEFINED_REQUESTS.length} requestors to Firestore`,
      'SEED',
    );
    return total;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'demo_seed');
  }
}

export async function adminDeleteRequest(requestId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'requests', requestId));
    try {
      await deleteDoc(doc(db, 'request_private', requestId));
    } catch {
      // Demo requests may not have request_private docs
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `requests/${requestId}`);
  }
}

// ------------------------------------------------------------------
// Real-Time Cross-Device Subscriptions (Firestore onSnapshot)
// ------------------------------------------------------------------
export function subscribeToBloodRequests(
  onData: (payload: {
    requests: BloodRequestItem[];
    cities: string[];
    addedLiveRequests: BloodRequestItem[];
  }) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, 'requests'), orderBy('createdAt', 'desc'), limit(100));
  let initialized = false;
  const seenLiveIds = new Set<string>();

  return onSnapshot(
    q,
    (snap) => {
      const dbReqs = snap.docs.map((d) =>
        mapBloodRequest(d.data() as Record<string, unknown>, d.id),
      );
      const addedLiveRequests: BloodRequestItem[] = [];
      for (const req of dbReqs) {
        if (!seenLiveIds.has(req.id)) {
          if (initialized && !req.isDemo) {
            addedLiveRequests.push(req);
          }
          seenLiveIds.add(req.id);
        }
      }
      initialized = true;

      const reqById = new Map<string, BloodRequestItem>();
      const currentUid = auth.currentUser?.uid || null;
      for (const demoReq of getPredefinedBloodRequests()) {
        reqById.set(demoReq.id, applyPredefinedRequestState(demoReq, currentUid));
      }
      for (const liveReq of dbReqs) {
        const demoFallback = reqById.get(liveReq.id);
        reqById.set(liveReq.id, {
          ...liveReq,
          requesterContactPhone:
            liveReq.requesterContactPhone || demoFallback?.requesterContactPhone || null,
          requesterContactEmail:
            liveReq.requesterContactEmail || demoFallback?.requesterContactEmail || null,
        });
      }
      const all = Array.from(reqById.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
      const cities = Array.from(new Set(all.map((r) => r.hospitalCity).filter(Boolean))).sort();
      onData({ requests: all, cities, addedLiveRequests });
    },
    (err) => {
      onError?.(err);
    },
  );
}

export function subscribeToRequestDoc(
  requestId: string,
  onUpdate: (req: BloodRequestItem) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'requests', requestId),
    (snap) => {
      if (!snap.exists()) return;
      onUpdate(mapBloodRequest(snap.data() as Record<string, unknown>, snap.id));
    },
    (err) => {
      onError?.(err);
    },
  );
}

export function subscribeToRequestResponses(
  requestId: string,
  user: SafeUser,
  requesterId: string,
  canManage: boolean,
  onUpdate: (responses: DonorResponseItem[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  if (canManage) {
    const q =
      user.role === 'admin'
        ? query(collection(db, 'requests', requestId, 'responses'), limit(50))
        : query(
            collection(db, 'requests', requestId, 'responses'),
            where('requesterId', '==', requesterId),
            limit(50),
          );
    return onSnapshot(
      q,
      (snap) => {
        const items: DonorResponseItem[] = snap.docs
          .map((d) => {
            const r = d.data();
            const accepted = r.status === 'Accepted';
            return {
              id: d.id,
              requestId: String(r.requestId),
              donorId: String(r.donorId),
              donorOwnerId: String(r.donorOwnerId || d.id),
              donorName: String(r.donorName),
              donorBloodGroup: r.donorBloodGroup as BloodGroup,
              donorCity: String(r.donorCity),
              status: r.status as ResponseStatus,
              note: String(r.note || ''),
              respondedAt: tsToIso(r.respondedAt),
              updatedAt: tsToIso(r.updatedAt),
              isMine: r.donorOwnerId === user.id,
              donorContact: accepted
                ? {
                    mobile: String(r.sharedMobile || ''),
                    email: String(r.sharedEmail || ''),
                    preferredContact: (r.sharedPreferredContact || 'WhatsApp') as PreferredContact,
                    area: String(r.sharedArea || ''),
                  }
                : null,
            };
          })
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        onUpdate(items);
      },
      (err) => {
        onError?.(err);
      },
    );
  }

  // Non-owner donor listens only to their own response document
  return onSnapshot(
    doc(db, 'requests', requestId, 'responses', user.id),
    (snap) => {
      if (!snap.exists()) {
        onUpdate([]);
        return;
      }
      const r = snap.data();
      onUpdate([
        {
          id: snap.id,
          requestId: String(r.requestId),
          donorId: String(r.donorId),
          donorOwnerId: String(r.donorOwnerId || user.id),
          donorName: String(r.donorName),
          donorBloodGroup: r.donorBloodGroup as BloodGroup,
          donorCity: String(r.donorCity),
          status: r.status as ResponseStatus,
          note: String(r.note || ''),
          respondedAt: tsToIso(r.respondedAt),
          updatedAt: tsToIso(r.updatedAt),
          isMine: true,
          donorContact: null,
        },
      ]);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export function subscribeToMyRequests(
  uid: string,
  onChange: () => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, 'requests'), where('requesterId', '==', uid), limit(50));
  let initial = true;
  return onSnapshot(
    q,
    () => {
      if (initial) {
        initial = false;
        return;
      }
      onChange();
    },
    (err) => {
      onError?.(err);
    },
  );
}

