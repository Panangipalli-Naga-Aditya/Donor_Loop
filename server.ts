import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import {
  clearSessionCookie,
  extractAuthToken,
  hashPassword,
  isSameOriginOrCustomHeader,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
  verifyPlainSecretTimingSafe,
  verifySessionToken,
} from './server/auth.ts';
import {
  BLOOD_GROUPS,
  canDonorSupportRecipient,
  getCompatibleRecipientGroups,
} from './server/compatibility.ts';
import {
  appendActivity,
  loadDb,
  maskDonorName,
  nextId,
  sanitizeUser,
  saveDb,
  toPublicDonor,
} from './server/store.ts';
import type {
  AvailabilityStatus,
  BloodGroup,
  BloodRequestRecord,
  DonorRecord,
  PreferredContact,
  RequestStatus,
  RequestUrgency,
  SafeUser,
  UserRecord,
  UserRole,
} from './server/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Security headers (omitting X-Frame-Options so AI Studio preview iframe works seamlessly)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const VALID_AVAILABILITIES: AvailabilityStatus[] = ['Available', 'Temporarily Unavailable'];
const VALID_CONTACTS: PreferredContact[] = ['Phone Call', 'SMS', 'Email', 'WhatsApp'];
const VALID_URGENCIES: RequestUrgency[] = ['Normal', 'Urgent', 'Emergency'];
const VALID_STATUSES: RequestStatus[] = [
  'Pending',
  'Matched',
  'In Progress',
  'Fulfilled',
  'Closed',
  'Cancelled',
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^[+\d][\d\s()-]{6,20}$/;

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isBloodGroup(val: unknown): val is BloodGroup {
  return typeof val === 'string' && BLOOD_GROUPS.includes(val as BloodGroup);
}

interface AuthedRequest extends Request {
  authUser?: SafeUser;
}

function getEnvAdminConfig(): { email: string; password: string } | null {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD?.trim();
  if (email && password && password.length >= 6) {
    return { email, password };
  }
  return null;
}

function resolveUserById(userId: string): SafeUser | null {
  const envAdmin = getEnvAdminConfig();
  if (userId === 'USR-ENV-ADMIN' && envAdmin) {
    return {
      id: 'USR-ENV-ADMIN',
      fullName: 'Platform Administrator',
      email: envAdmin.email,
      mobile: '',
      city: 'Central Desk',
      state: 'Coordination HQ',
      role: 'admin',
      createdAt: new Date().toISOString(),
    };
  }
  const db = loadDb();
  const found = db.users.find((u) => u.id === userId);
  return found ? sanitizeUser(found) : null;
}

function attachUser(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const { token, source } = extractAuthToken(req);
  if (!token) return next();
  // Protect cookie-authenticated state-changing requests against CSRF
  if (
    source === 'cookie' &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
    !isSameOriginOrCustomHeader(req)
  ) {
    return next();
  }
  const payload = verifySessionToken(token);
  if (!payload) return next();
  const user = resolveUserById(payload.userId);
  if (user) {
    req.authUser = user;
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  attachUser(req, res, () => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
      return;
    }
    next();
  });
}

function requireRole(roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    requireAuth(req, res, () => {
      if (!req.authUser || !roles.includes(req.authUser.role)) {
        res.status(403).json({ error: 'You do not have permission to access this resource.' });
        return;
      }
      next();
    });
  };
}

function formatPublicRequest(
  r: BloodRequestRecord,
  responseCount: number,
  acceptedCount: number,
  includePrivateContact: boolean,
) {
  return {
    id: r.id,
    requesterId: r.requesterId,
    requesterName: includePrivateContact ? r.requesterName : maskDonorName(r.requesterName),
    patientReferenceName: r.patientReferenceName,
    bloodGroup: r.bloodGroup,
    unitsRequired: r.unitsRequired,
    hospitalName: r.hospitalName,
    hospitalCity: r.hospitalCity,
    hospitalLocation: r.hospitalLocation,
    requiredDate: r.requiredDate,
    description: r.description,
    requesterContactPhone: includePrivateContact ? r.requesterContactPhone : null,
    requesterContactEmail: includePrivateContact ? r.requesterContactEmail : null,
    urgency: r.urgency,
    status: r.status,
    responseCount,
    acceptedCount,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    isDemo: r.isDemo,
  };
}

// ============================================================
// HEALTH & PUBLIC STATS
// ============================================================
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'DonorLoop Coordination API' });
});

app.get('/api/reverse-geocode', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
    return;
  }

  const key = process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY;
  if (!key) {
    res.json({ formattedAddress: '', city: '', area: '', state: '', source: 'coords-only' });
    return;
  }

  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(
      `${lat},${lng}`,
    )}&key=${encodeURIComponent(key)}`;
    const upstream = await fetch(url);
    if (upstream.status === 429) {
      res.status(429).json({ quotaExceeded: true, error: 'Geocoding quota reached.' });
      return;
    }
    const payload = (await upstream.json()) as {
      status?: string;
      error_message?: string;
      results?: Array<{
        formatted_address?: string;
        address_components?: Array<{ long_name: string; types: string[] }>;
      }>;
    };

    if (payload.status === 'OVER_QUERY_LIMIT') {
      res.status(429).json({ quotaExceeded: true, error: 'Geocoding quota reached.' });
      return;
    }

    const first = payload.results?.[0];
    if (!first || !first.formatted_address) {
      res.json({ formattedAddress: '', city: '', area: '', state: '', source: 'coords-only' });
      return;
    }

    const comps = first.address_components || [];
    const pick = (...types: string[]) =>
      comps.find((c) => types.some((t) => c.types.includes(t)))?.long_name || '';

    const area =
      pick('sublocality_level_1', 'sublocality', 'neighborhood', 'route', 'premise') || '';
    const city = pick('locality', 'administrative_area_level_2', 'postal_town') || '';
    const state = pick('administrative_area_level_1') || '';

    res.json({
      formattedAddress: first.formatted_address,
      area,
      city,
      state,
      source: 'google-geocoding',
    });
  } catch {
    res.json({ formattedAddress: '', city: '', area: '', state: '', source: 'coords-only' });
  }
});

app.get('/api/stats', (_req, res) => {
  const db = loadDb();
  const activeDonors = db.donors.filter((d) => d.isActive);
  const availableDonors = activeDonors.filter((d) => d.availability === 'Available');
  const activeRequests = db.requests.filter((r) =>
    ['Pending', 'Matched', 'In Progress'].includes(r.status),
  );
  const fulfilledRequests = db.requests.filter(
    (r) => r.status === 'Fulfilled' || r.status === 'Closed',
  );
  const acceptedConnections = db.responses.filter((resp) => resp.status === 'Accepted').length;

  const bloodGroupCounts = BLOOD_GROUPS.map((bg) => ({
    bloodGroup: bg,
    totalDonors: activeDonors.filter((d) => d.bloodGroup === bg).length,
    availableDonors: availableDonors.filter((d) => d.bloodGroup === bg).length,
    openRequests: activeRequests.filter((r) => r.bloodGroup === bg).length,
  }));

  res.json({
    isDemonstrationData: db.seededDemo,
    registeredDonors: activeDonors.length,
    availableDonors: availableDonors.length,
    bloodRequests: db.requests.length,
    successfulConnections: Math.max(acceptedConnections, fulfilledRequests.length),
    activeRequests: activeRequests.length,
    fulfilledRequests: fulfilledRequests.length,
    bloodGroupCounts,
  });
});

// ============================================================
// AUTHENTICATION
// ============================================================
app.get('/api/auth/admin-status', (_req, res) => {
  const db = loadDb();
  const envConfigured = getEnvAdminConfig() !== null;
  const dbAdminExists = db.users.some((u) => u.role === 'admin');
  res.json({
    configured: envConfigured || dbAdminExists,
    envOverride: envConfigured,
  });
});

app.post('/api/auth/setup-admin', (req, res) => {
  const db = loadDb();
  const envConfigured = getEnvAdminConfig() !== null;
  const dbAdminExists = db.users.some((u) => u.role === 'admin');
  if (envConfigured || dbAdminExists) {
    res.status(409).json({
      error: 'Administrator account is already configured. Please sign in with your administrator credentials.',
    });
    return;
  }

  const fullName = cleanStr(req.body?.fullName, 100);
  const email = cleanStr(req.body?.email, 120).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (fullName.length < 2) {
    res.status(400).json({ error: 'Please enter the administrator full name.' });
    return;
  }
  if (!EMAIL_RE.test(email)) {
    res.status(400).json({ error: 'Please enter a valid administrator email address.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Administrator password must be at least 8 characters.' });
    return;
  }
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const { salt, hash } = hashPassword(password);
  const adminUser: UserRecord = {
    id: `USR-ADMIN-${Date.now()}`,
    fullName,
    email,
    mobile: '',
    city: 'Central Desk',
    state: 'Coordination HQ',
    role: 'admin',
    passwordSalt: salt,
    passwordHash: hash,
    createdAt: new Date().toISOString(),
  };

  db.users.push(adminUser);
  appendActivity(db, adminUser.fullName, 'admin', 'Completed initial administrator account setup', adminUser.id);
  saveDb(db);

  const token = signSessionToken({ userId: adminUser.id, role: 'admin', email: adminUser.email });
  setSessionCookie(res, token);
  res.status(201).json({ token, user: sanitizeUser(adminUser) });
});

app.post('/api/auth/register', (req, res) => {
  const fullName = cleanStr(req.body?.fullName, 100);
  const email = cleanStr(req.body?.email, 120).toLowerCase();
  const mobile = cleanStr(req.body?.mobile, 24);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';
  const city = cleanStr(req.body?.city, 80);
  const state = cleanStr(req.body?.state, 80);
  const requestedRole = cleanStr(req.body?.role, 20).toLowerCase();

  // Security: disallow self-assigning administrator role via public registration
  if (requestedRole !== 'donor' && requestedRole !== 'requester') {
    res.status(400).json({ error: 'Please select Donor or Requester as your account role.' });
    return;
  }
  if (fullName.length < 2) {
    res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    return;
  }
  if (!EMAIL_RE.test(email)) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  if (!PHONE_RE.test(mobile)) {
    res.status(400).json({ error: 'Please provide a valid mobile number.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }
  if (password !== confirmPassword) {
    res.status(400).json({ error: 'Passwords do not match.' });
    return;
  }
  if (!city || !state) {
    res.status(400).json({ error: 'Please provide both city and state.' });
    return;
  }

  const db = loadDb();
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'An account with this email address already exists.' });
    return;
  }

  const { salt, hash } = hashPassword(password);
  const newUser: UserRecord = {
    id: `USR-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    fullName,
    email,
    mobile,
    city,
    state,
    role: requestedRole,
    passwordSalt: salt,
    passwordHash: hash,
    createdAt: new Date().toISOString(),
  };

  db.users.push(newUser);
  appendActivity(db, newUser.fullName, newUser.role, `Registered new ${newUser.role} account`, newUser.id);
  saveDb(db);

  const token = signSessionToken({ userId: newUser.id, role: newUser.role, email: newUser.email });
  setSessionCookie(res, token);
  res.status(201).json({ token, user: sanitizeUser(newUser) });
});

app.post('/api/auth/login', (req, res) => {
  const email = cleanStr(req.body?.email, 120).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!EMAIL_RE.test(email) || !password) {
    res.status(400).json({ error: 'Please enter a valid email address and password.' });
    return;
  }

  // Optional env-configured admin takes precedence
  const envAdmin = getEnvAdminConfig();
  if (envAdmin && email === envAdmin.email) {
    if (!verifyPlainSecretTimingSafe(password, envAdmin.password)) {
      res.status(401).json({ error: 'Invalid email address or password.' });
      return;
    }
    const adminUser: SafeUser = {
      id: 'USR-ENV-ADMIN',
      fullName: 'Platform Administrator',
      email: envAdmin.email,
      mobile: '',
      city: 'Central Desk',
      state: 'Coordination HQ',
      role: 'admin',
      createdAt: new Date().toISOString(),
    };
    const token = signSessionToken({ userId: adminUser.id, role: 'admin', email: adminUser.email });
    setSessionCookie(res, token);
    res.json({ token, user: adminUser });
    return;
  }

  const db = loadDb();
  const user = db.users.find((u) => u.email.toLowerCase() === email && !u.isDemo);
  if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email address or password.' });
    return;
  }

  const token = signSessionToken({ userId: user.id, role: user.role, email: user.email });
  setSessionCookie(res, token);
  res.json({ token, user: sanitizeUser(user) });
});

app.post('/api/auth/demo', (req, res) => {
  const role = cleanStr(req.body?.role, 20).toLowerCase();
  if (role !== 'donor' && role !== 'requester') {
    res.status(400).json({ error: 'Demo preview is available for Donor and Requester roles only.' });
    return;
  }
  const db = loadDb();
  const targetId = role === 'donor' ? 'USR-DEMO-DONOR' : 'USR-DEMO-REQ';
  const user = db.users.find((u) => u.id === targetId);
  if (!user) {
    res.status(404).json({ error: 'Demo account is unavailable.' });
    return;
  }
  const token = signSessionToken({ userId: user.id, role: user.role, email: user.email });
  setSessionCookie(res, token);
  res.json({ token, user: sanitizeUser(user) });
});

app.post('/api/auth/forgot-password', (req, res) => {
  const email = cleanStr(req.body?.email, 120).toLowerCase();
  if (!EMAIL_RE.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  // Safe non-enumerating response (no real SMTP server attached in this demo environment)
  res.json({
    message:
      'If an account matches this email, password reset instructions have been queued. In this demonstration environment without an email server, please register a new account or contact the platform administrator.',
  });
});

app.post('/api/auth/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', attachUser, (req: AuthedRequest, res) => {
  if (!req.authUser) {
    res.json({ user: null, donorProfile: null });
    return;
  }
  const db = loadDb();
  const donorProfile = db.donors.find((d) => d.userId === req.authUser!.id) || null;
  res.json({ user: req.authUser, donorProfile });
});

app.patch('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  if (user.id === 'USR-ENV-ADMIN') {
    res.status(400).json({
      error: 'Environment-managed administrator details are configured via server secrets.',
    });
    return;
  }

  const fullName = cleanStr(req.body?.fullName, 100);
  const mobile = cleanStr(req.body?.mobile, 24);
  const city = cleanStr(req.body?.city, 80);
  const state = cleanStr(req.body?.state, 80);

  if (fullName.length < 2) {
    res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    return;
  }
  if (mobile && !PHONE_RE.test(mobile)) {
    res.status(400).json({ error: 'Please provide a valid mobile number.' });
    return;
  }
  if (!city || !state) {
    res.status(400).json({ error: 'Please provide both city and state.' });
    return;
  }

  const db = loadDb();
  const record = db.users.find((u) => u.id === user.id);
  if (!record) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  record.fullName = fullName;
  if (mobile) record.mobile = mobile;
  record.city = city;
  record.state = state;

  // Keep linked donor profile and request/response display names synchronized
  const donor = db.donors.find((d) => d.userId === user.id);
  if (donor) {
    donor.fullName = fullName;
    if (mobile) donor.mobile = mobile;
    donor.city = city;
    donor.state = state;
    donor.lastUpdatedAt = new Date().toISOString();
  }
  for (const reqItem of db.requests) {
    if (reqItem.requesterId === user.id) {
      reqItem.requesterName = fullName;
    }
  }
  for (const resp of db.responses) {
    if (resp.donorUserId === user.id) {
      resp.donorName = fullName;
      resp.donorCity = city;
    }
  }

  appendActivity(db, fullName, record.role, 'Updated account profile details', record.id);
  saveDb(db);
  res.json({ user: sanitizeUser(record), donorProfile: donor || null });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  if (user.id === 'USR-ENV-ADMIN' || user.isDemo) {
    res.status(400).json({
      error: 'Password changes are disabled for demo and environment-managed accounts.',
    });
    return;
  }

  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

  if (!currentPassword) {
    res.status(400).json({ error: 'Please enter your current password.' });
    return;
  }
  if (newPassword.length < 8) {
    res.status(400).json({ error: 'New password must be at least 8 characters long.' });
    return;
  }
  if (newPassword !== confirmPassword) {
    res.status(400).json({ error: 'New passwords do not match.' });
    return;
  }

  const db = loadDb();
  const record = db.users.find((u) => u.id === user.id);
  if (!record || !verifyPassword(currentPassword, record.passwordSalt, record.passwordHash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }

  const { salt, hash } = hashPassword(newPassword);
  record.passwordSalt = salt;
  record.passwordHash = hash;
  appendActivity(db, record.fullName, record.role, 'Updated account password', record.id);
  saveDb(db);
  res.json({ ok: true, message: 'Password updated successfully.' });
});

// ============================================================
// DONORS (Privacy-protected public discovery + donor profile CRUD)
// ============================================================
app.get('/api/donors', (req, res) => {
  const db = loadDb();
  const group = cleanStr(req.query.bloodGroup, 6);
  const city = cleanStr(req.query.city, 80).toLowerCase();
  const availability = cleanStr(req.query.availability, 40);
  const q = cleanStr(req.query.q, 80).toLowerCase();
  const includeCompatible = req.query.includeCompatible === 'true';

  let items = db.donors.filter((d) => d.isActive);

  if (group && isBloodGroup(group)) {
    if (includeCompatible) {
      items = items.filter((d) => canDonorSupportRecipient(d.bloodGroup, group));
    } else {
      items = items.filter((d) => d.bloodGroup === group);
    }
  }
  if (city) {
    items = items.filter((d) => d.city.toLowerCase().includes(city) || d.state.toLowerCase().includes(city));
  }
  if (availability && VALID_AVAILABILITIES.includes(availability as AvailabilityStatus)) {
    items = items.filter((d) => d.availability === availability);
  }
  if (q) {
    items = items.filter(
      (d) =>
        d.id.toLowerCase().includes(q) ||
        d.city.toLowerCase().includes(q) ||
        d.area.toLowerCase().includes(q) ||
        d.bloodGroup.toLowerCase().includes(q) ||
        maskDonorName(d.fullName).toLowerCase().includes(q),
    );
  }

  // Sort: exact match > Available > verified > recent
  items.sort((a, b) => {
    if (group && isBloodGroup(group)) {
      const aExact = a.bloodGroup === group ? 1 : 0;
      const bExact = b.bloodGroup === group ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
    }
    const aAvail = a.availability === 'Available' ? 1 : 0;
    const bAvail = b.availability === 'Available' ? 1 : 0;
    if (aAvail !== bAvail) return bAvail - aAvail;
    if (a.verifiedByCoordinator !== b.verifiedByCoordinator) {
      return a.verifiedByCoordinator ? -1 : 1;
    }
    return b.completedConnections - a.completedConnections;
  });

  const cities = Array.from(new Set(db.donors.filter((d) => d.isActive).map((d) => d.city))).sort();

  res.json({
    donors: items.map((d) =>
      toPublicDonor(
        d,
        group && isBloodGroup(group)
          ? d.bloodGroup === group
            ? 'exact'
            : 'compatible'
          : undefined,
      ),
    ),
    cities,
  });
});

app.get('/api/donors/me', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const profile = db.donors.find((d) => d.userId === req.authUser!.id) || null;
  res.json({ donor: profile });
});

function upsertDonorProfile(req: AuthedRequest, res: Response): void {
  const user = req.authUser!;
  const fullName = cleanStr(req.body?.fullName, 100);
  const ageNum = Number(req.body?.age);
  const bloodGroup = req.body?.bloodGroup;
  const gender = cleanStr(req.body?.gender, 30);
  const mobile = cleanStr(req.body?.mobile, 24);
  const email = cleanStr(req.body?.email, 120).toLowerCase();
  const city = cleanStr(req.body?.city, 80);
  const area = cleanStr(req.body?.area, 100);
  const state = cleanStr(req.body?.state, 80);
  const availability = cleanStr(req.body?.availability, 40) as AvailabilityStatus;
  const preferredContact = cleanStr(req.body?.preferredContact, 30) as PreferredContact;

  if (fullName.length < 2) {
    res.status(400).json({ error: 'Please enter your full name.' });
    return;
  }
  if (!Number.isInteger(ageNum) || ageNum < 18 || ageNum > 65) {
    res.status(400).json({ error: 'Registered donor age must be between 18 and 65 years.' });
    return;
  }
  if (!isBloodGroup(bloodGroup)) {
    res.status(400).json({ error: 'Please select a valid blood group.' });
    return;
  }
  if (!PHONE_RE.test(mobile)) {
    res.status(400).json({ error: 'Please enter a valid mobile number.' });
    return;
  }
  if (!EMAIL_RE.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (!city || !area || !state) {
    res.status(400).json({ error: 'Please fill in your city, area, and state.' });
    return;
  }
  if (!VALID_AVAILABILITIES.includes(availability)) {
    res.status(400).json({ error: 'Please select a valid availability status.' });
    return;
  }
  if (!VALID_CONTACTS.includes(preferredContact)) {
    res.status(400).json({ error: 'Please select a preferred contact method.' });
    return;
  }

  const db = loadDb();
  const existing = db.donors.find((d) => d.userId === user.id);
  const now = new Date().toISOString();

  // Keep owning user profile & response history synchronized
  const ownerUser = db.users.find((u) => u.id === user.id);
  if (ownerUser) {
    ownerUser.fullName = fullName;
    ownerUser.mobile = mobile;
    ownerUser.city = city;
    ownerUser.state = state;
  }
  for (const resp of db.responses) {
    if (resp.donorUserId === user.id) {
      resp.donorName = fullName;
      resp.donorBloodGroup = bloodGroup;
      resp.donorCity = city;
    }
  }

  if (existing) {
    existing.fullName = fullName;
    existing.age = ageNum;
    existing.bloodGroup = bloodGroup;
    existing.gender = gender || undefined;
    existing.mobile = mobile;
    existing.email = email;
    existing.city = city;
    existing.area = area;
    existing.state = state;
    existing.availability = availability;
    existing.preferredContact = preferredContact;
    existing.isActive = true;
    existing.lastUpdatedAt = now;
    appendActivity(db, user.fullName, user.role, `Updated donor profile ${existing.id}`, existing.id);
    saveDb(db);
    res.json({ donor: existing, created: false });
    return;
  }

  const newDonor: DonorRecord = {
    id: nextId(db, 'donor'),
    userId: user.id,
    fullName,
    age: ageNum,
    bloodGroup,
    gender: gender || undefined,
    mobile,
    email,
    city,
    area,
    state,
    availability,
    preferredContact,
    verifiedByCoordinator: false,
    isActive: true,
    totalResponses: 0,
    completedConnections: 0,
    lastUpdatedAt: now,
    createdAt: now,
    isDemo: user.isDemo,
  };

  db.donors.push(newDonor);
  appendActivity(db, user.fullName, user.role, `Registered donor profile ${newDonor.id} (${bloodGroup})`, newDonor.id);
  saveDb(db);
  res.status(201).json({ donor: newDonor, created: true });
}

app.post('/api/donors', requireAuth, upsertDonorProfile);
app.put('/api/donors/me', requireAuth, upsertDonorProfile);

app.patch('/api/donors/me/availability', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const existing = db.donors.find((d) => d.userId === req.authUser!.id);
  if (!existing) {
    res.status(404).json({ error: 'Donor profile not found. Please complete donor registration first.' });
    return;
  }
  const availability = req.body?.availability;
  const isActive = typeof req.body?.isActive === 'boolean' ? req.body.isActive : existing.isActive;

  if (availability !== undefined && !VALID_AVAILABILITIES.includes(availability as AvailabilityStatus)) {
    res.status(400).json({ error: 'Invalid availability status.' });
    return;
  }
  if (availability !== undefined) {
    existing.availability = availability as AvailabilityStatus;
  }
  existing.isActive = isActive;
  existing.lastUpdatedAt = new Date().toISOString();

  appendActivity(
    db,
    req.authUser!.fullName,
    req.authUser!.role,
    isActive
      ? `Updated donor availability to ${existing.availability}`
      : `Deactivated donor listing ${existing.id}`,
    existing.id,
  );
  saveDb(db);
  res.json({ donor: existing });
});

// ============================================================
// BLOOD REQUESTS & COORDINATION RESPONSES
// ============================================================
app.get('/api/requests', attachUser, (req: AuthedRequest, res) => {
  const db = loadDb();
  const group = cleanStr(req.query.bloodGroup, 6);
  const urgency = cleanStr(req.query.urgency, 20);
  const status = cleanStr(req.query.status, 30);
  const city = cleanStr(req.query.city, 80).toLowerCase();
  const q = cleanStr(req.query.q, 80).toLowerCase();

  let items = [...db.requests];
  if (group && isBloodGroup(group)) {
    items = items.filter((r) => r.bloodGroup === group);
  }
  if (urgency && VALID_URGENCIES.includes(urgency as RequestUrgency)) {
    items = items.filter((r) => r.urgency === urgency);
  }
  if (status && VALID_STATUSES.includes(status as RequestStatus)) {
    items = items.filter((r) => r.status === status);
  }
  if (city) {
    items = items.filter((r) => r.hospitalCity.toLowerCase().includes(city));
  }
  if (q) {
    items = items.filter(
      (r) =>
        r.id.toLowerCase().includes(q) ||
        r.hospitalName.toLowerCase().includes(q) ||
        r.hospitalCity.toLowerCase().includes(q) ||
        r.patientReferenceName.toLowerCase().includes(q) ||
        r.bloodGroup.toLowerCase().includes(q),
    );
  }

  const urgencyRank: Record<RequestUrgency, number> = { Emergency: 3, Urgent: 2, Normal: 1 };
  const activeRank = (st: RequestStatus) =>
    ['Pending', 'Matched', 'In Progress'].includes(st) ? 1 : 0;

  items.sort((a, b) => {
    const ar = activeRank(a.status);
    const br = activeRank(b.status);
    if (ar !== br) return br - ar;
    if (urgencyRank[a.urgency] !== urgencyRank[b.urgency]) {
      return urgencyRank[b.urgency] - urgencyRank[a.urgency];
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  const user = req.authUser;
  const formatted = items.map((r) => {
    const resps = db.responses.filter((resp) => resp.requestId === r.id);
    const accepted = resps.filter((resp) => resp.status === 'Accepted');
    const canSeeContact = Boolean(
      user &&
        (user.role === 'admin' ||
          user.id === r.requesterId ||
          accepted.some((resp) => resp.donorUserId === user.id)),
    );
    return formatPublicRequest(r, resps.length, accepted.length, canSeeContact);
  });

  const cities = Array.from(new Set(db.requests.map((r) => r.hospitalCity))).sort();
  res.json({ requests: formatted, cities });
});

app.get('/api/requests/mine', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const user = req.authUser!;
  const myRequests = db.requests
    .filter((r) => r.requesterId === user.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const enriched = myRequests.map((r) => {
    const resps = db.responses
      .filter((resp) => resp.requestId === r.id)
      .map((resp) => {
        const donor = db.donors.find((d) => d.id === resp.donorId);
        // Only reveal donor direct contact after explicit Accepted response
        const reveal = resp.status === 'Accepted' && donor;
        return {
          ...resp,
          donorContact: reveal
            ? {
                mobile: donor.mobile,
                email: donor.email,
                preferredContact: donor.preferredContact,
                area: donor.area,
              }
            : null,
        };
      });
    const accepted = resps.filter((x) => x.status === 'Accepted').length;
    return {
      ...formatPublicRequest(r, resps.length, accepted, true),
      responses: resps,
    };
  });

  res.json({ requests: enriched });
});

app.get('/api/requests/:id', attachUser, (req: AuthedRequest, res) => {
  const db = loadDb();
  const request = db.requests.find((r) => r.id === req.params.id);
  if (!request) {
    res.status(404).json({ error: 'Blood request not found.' });
    return;
  }

  const user = req.authUser;
  const isOwner = Boolean(user && user.id === request.requesterId);
  const isAdmin = Boolean(user && user.role === 'admin');
  const rawResponses = db.responses.filter((resp) => resp.requestId === request.id);
  const acceptedForUser = Boolean(
    user && rawResponses.some((resp) => resp.donorUserId === user.id && resp.status === 'Accepted'),
  );
  const canSeeRequesterContact = isOwner || isAdmin || acceptedForUser;

  const responses = rawResponses.map((resp) => {
    const donor = db.donors.find((d) => d.id === resp.donorId);
    const isThisDonor = Boolean(user && resp.donorUserId === user.id);
    const revealDonorContact = Boolean(
      donor && (isAdmin || isThisDonor || (isOwner && resp.status === 'Accepted')),
    );
    return {
      id: resp.id,
      requestId: resp.requestId,
      donorId: resp.donorId,
      donorName: isAdmin || isOwner || isThisDonor ? resp.donorName : maskDonorName(resp.donorName),
      donorBloodGroup: resp.donorBloodGroup,
      donorCity: resp.donorCity,
      status: resp.status,
      note: resp.note,
      respondedAt: resp.respondedAt,
      updatedAt: resp.updatedAt,
      isMine: isThisDonor,
      donorContact: revealDonorContact
        ? {
            mobile: donor!.mobile,
            email: donor!.email,
            preferredContact: donor!.preferredContact,
            area: donor!.area,
          }
        : null,
    };
  });

  // Matching available donors for coordination discovery (always privacy-masked!)
  const respondedIds = new Set(rawResponses.map((x) => x.donorId));
  const matchingDonors = db.donors
    .filter(
      (d) =>
        d.isActive &&
        d.availability === 'Available' &&
        canDonorSupportRecipient(d.bloodGroup, request.bloodGroup),
    )
    .sort((a, b) => {
      const aExact = a.bloodGroup === request.bloodGroup ? 1 : 0;
      const bExact = b.bloodGroup === request.bloodGroup ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      const aCity = a.city.toLowerCase() === request.hospitalCity.toLowerCase() ? 1 : 0;
      const bCity = b.city.toLowerCase() === request.hospitalCity.toLowerCase() ? 1 : 0;
      if (aCity !== bCity) return bCity - aCity;
      return b.completedConnections - a.completedConnections;
    })
    .slice(0, 12)
    .map((d) => ({
      ...toPublicDonor(d, d.bloodGroup === request.bloodGroup ? 'exact' : 'compatible'),
      alreadyResponded: respondedIds.has(d.id),
    }));

  res.json({
    request: formatPublicRequest(
      request,
      rawResponses.length,
      rawResponses.filter((x) => x.status === 'Accepted').length,
      canSeeRequesterContact,
    ),
    responses,
    matchingDonors,
    permissions: {
      canManage: isOwner || isAdmin,
      canInvite: isOwner || isAdmin,
      canSeeRequesterContact,
    },
  });
});

app.post('/api/requests', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const patientReferenceName = cleanStr(req.body?.patientReferenceName, 120);
  const bloodGroup = req.body?.bloodGroup;
  const unitsRequired = Number(req.body?.unitsRequired);
  const hospitalName = cleanStr(req.body?.hospitalName, 140);
  const hospitalCity = cleanStr(req.body?.hospitalCity, 80);
  const hospitalLocation = cleanStr(req.body?.hospitalLocation, 160);
  const requiredDate = cleanStr(req.body?.requiredDate, 20);
  const description = cleanStr(req.body?.description, 800);
  const requesterContactPhone = cleanStr(req.body?.requesterContactPhone, 24);
  const requesterContactEmail = cleanStr(req.body?.requesterContactEmail, 120).toLowerCase();
  const urgency = cleanStr(req.body?.urgency, 20) as RequestUrgency;

  if (patientReferenceName.length < 2) {
    res.status(400).json({ error: 'Please provide a patient reference name or identifier.' });
    return;
  }
  if (!isBloodGroup(bloodGroup)) {
    res.status(400).json({ error: 'Please select a valid required blood group.' });
    return;
  }
  if (!Number.isInteger(unitsRequired) || unitsRequired < 1 || unitsRequired > 15) {
    res.status(400).json({ error: 'Required units must be a whole number between 1 and 15.' });
    return;
  }
  if (!hospitalName || !hospitalCity || !hospitalLocation) {
    res.status(400).json({ error: 'Please provide hospital name, city, and specific location.' });
    return;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(requiredDate)) {
    res.status(400).json({ error: 'Please select a valid required date.' });
    return;
  }
  if (description.length < 10) {
    res.status(400).json({ error: 'Please add a short coordination description (at least 10 characters).' });
    return;
  }
  if (!PHONE_RE.test(requesterContactPhone) || !EMAIL_RE.test(requesterContactEmail)) {
    res.status(400).json({ error: 'Please provide valid requester phone and email contact details.' });
    return;
  }
  if (!VALID_URGENCIES.includes(urgency)) {
    res.status(400).json({ error: 'Please select a valid request urgency level.' });
    return;
  }

  const db = loadDb();

  // Duplicate request prevention (active request with same patient ref, blood group, hospital, date)
  const duplicate = db.requests.find(
    (r) =>
      ['Pending', 'Matched', 'In Progress'].includes(r.status) &&
      r.patientReferenceName.toLowerCase() === patientReferenceName.toLowerCase() &&
      r.bloodGroup === bloodGroup &&
      r.hospitalName.toLowerCase() === hospitalName.toLowerCase() &&
      r.requiredDate === requiredDate,
  );
  if (duplicate) {
    res.status(409).json({
      error: `A matching active request (${duplicate.id}) already exists for this patient reference, blood group, hospital, and date.`,
      existingRequestId: duplicate.id,
    });
    return;
  }

  const now = new Date().toISOString();
  const newRequest: BloodRequestRecord = {
    id: nextId(db, 'request'),
    requesterId: user.id,
    requesterName: user.fullName,
    patientReferenceName,
    bloodGroup,
    unitsRequired,
    hospitalName,
    hospitalCity,
    hospitalLocation,
    requiredDate,
    description,
    requesterContactPhone,
    requesterContactEmail,
    urgency,
    status: 'Pending',
    createdAt: now,
    updatedAt: now,
    isDemo: user.isDemo,
  };

  db.requests.push(newRequest);
  appendActivity(
    db,
    user.fullName,
    user.role,
    `Created ${urgency} blood request ${newRequest.id} (${bloodGroup}, ${unitsRequired}u) in ${hospitalCity}`,
    newRequest.id,
  );
  saveDb(db);

  const matchingCount = db.donors.filter(
    (d) =>
      d.isActive &&
      d.availability === 'Available' &&
      canDonorSupportRecipient(d.bloodGroup, bloodGroup),
  ).length;

  res.status(201).json({
    request: formatPublicRequest(newRequest, 0, 0, true),
    matchingAvailableDonors: matchingCount,
  });
});

app.patch('/api/requests/:id/status', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const request = db.requests.find((r) => r.id === req.params.id);
  if (!request) {
    res.status(404).json({ error: 'Blood request not found.' });
    return;
  }
  const user = req.authUser!;
  if (user.role !== 'admin' && request.requesterId !== user.id) {
    res.status(403).json({ error: 'Only the request creator or an administrator can update status.' });
    return;
  }
  const status = cleanStr(req.body?.status, 30) as RequestStatus;
  if (!VALID_STATUSES.includes(status)) {
    res.status(400).json({ error: 'Invalid request status.' });
    return;
  }

  request.status = status;
  request.updatedAt = new Date().toISOString();

  if (status === 'Fulfilled') {
    const acceptedDonors = db.responses.filter(
      (resp) => resp.requestId === request.id && resp.status === 'Accepted',
    );
    for (const resp of acceptedDonors) {
      const donor = db.donors.find((d) => d.id === resp.donorId);
      if (donor) donor.completedConnections += 1;
    }
  }

  appendActivity(db, user.fullName, user.role, `Updated ${request.id} status to ${status}`, request.id);
  saveDb(db);
  res.json({ request });
});

app.delete('/api/requests/:id', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const idx = db.requests.findIndex((r) => r.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Blood request not found.' });
    return;
  }
  const target = db.requests[idx];
  const user = req.authUser!;
  if (user.role !== 'admin' && target.requesterId !== user.id) {
    res.status(403).json({ error: 'Only the request creator or an administrator can delete this request.' });
    return;
  }
  db.requests.splice(idx, 1);
  db.responses = db.responses.filter((r) => r.requestId !== target.id);
  appendActivity(db, user.fullName, user.role, `Deleted blood request ${target.id}`, target.id);
  saveDb(db);
  res.json({ ok: true });
});

app.post('/api/requests/:id/invite/:donorId', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const request = db.requests.find((r) => r.id === req.params.id);
  if (!request) {
    res.status(404).json({ error: 'Blood request not found.' });
    return;
  }
  const user = req.authUser!;
  if (user.role !== 'admin' && request.requesterId !== user.id) {
    res.status(403).json({ error: 'Only the requester or an administrator can invite donors.' });
    return;
  }
  const donor = db.donors.find((d) => d.id === req.params.donorId && d.isActive);
  if (!donor) {
    res.status(404).json({ error: 'Active donor not found.' });
    return;
  }
  const existing = db.responses.find((r) => r.requestId === request.id && r.donorId === donor.id);
  if (existing) {
    res.status(409).json({ error: 'This donor already has a coordination entry on this request.' });
    return;
  }
  const now = new Date().toISOString();
  const invite = {
    id: nextId(db, 'response'),
    requestId: request.id,
    donorId: donor.id,
    donorUserId: donor.userId,
    donorName: donor.fullName,
    donorBloodGroup: donor.bloodGroup,
    donorCity: donor.city,
    status: 'Invited' as const,
    note: cleanStr(req.body?.note, 260) || 'Invited to coordinate with the hospital blood bank desk.',
    respondedAt: now,
    updatedAt: now,
  };
  db.responses.push(invite);
  appendActivity(db, user.fullName, user.role, `Invited donor ${donor.id} to ${request.id}`, request.id);
  saveDb(db);
  res.status(201).json({ response: invite });
});

app.post('/api/requests/:id/respond', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const user = req.authUser!;
  const donor = db.donors.find((d) => d.userId === user.id && d.isActive);
  if (!donor) {
    res.status(400).json({
      error: 'Please complete your donor registration profile before responding to blood requests.',
    });
    return;
  }
  const request = db.requests.find((r) => r.id === req.params.id);
  if (!request) {
    res.status(404).json({ error: 'Blood request not found.' });
    return;
  }
  if (['Closed', 'Cancelled', 'Fulfilled'].includes(request.status)) {
    res.status(400).json({ error: 'This blood request is no longer accepting donor responses.' });
    return;
  }

  const decision = cleanStr(req.body?.status, 20);
  if (decision !== 'Accepted' && decision !== 'Declined') {
    res.status(400).json({ error: 'Response status must be Accepted or Declined.' });
    return;
  }
  const note = cleanStr(req.body?.note, 300);
  const now = new Date().toISOString();

  let entry = db.responses.find((r) => r.requestId === request.id && r.donorId === donor.id);
  if (entry) {
    entry.status = decision;
    entry.note = note;
    entry.updatedAt = now;
  } else {
    entry = {
      id: nextId(db, 'response'),
      requestId: request.id,
      donorId: donor.id,
      donorUserId: user.id,
      donorName: donor.fullName,
      donorBloodGroup: donor.bloodGroup,
      donorCity: donor.city,
      status: decision,
      note,
      respondedAt: now,
      updatedAt: now,
    };
    db.responses.push(entry);
    donor.totalResponses += 1;
  }

  if (decision === 'Accepted' && request.status === 'Pending') {
    request.status = 'Matched';
    request.updatedAt = now;
  }

  appendActivity(
    db,
    donor.fullName,
    'donor',
    `${decision} blood request ${request.id} (${request.bloodGroup})`,
    request.id,
  );
  saveDb(db);

  res.json({
    response: entry,
    requestStatus: request.status,
    requesterContact:
      decision === 'Accepted'
        ? {
            name: request.requesterName,
            phone: request.requesterContactPhone,
            email: request.requesterContactEmail,
          }
        : null,
  });
});

app.get('/api/responses/mine', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const user = req.authUser!;
  const donor = db.donors.find((d) => d.userId === user.id) || null;
  if (!donor) {
    res.json({ donor: null, responses: [], matchingRequests: [] });
    return;
  }

  const myResponses = db.responses
    .filter((r) => r.donorId === donor.id)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .map((resp) => {
      const reqItem = db.requests.find((x) => x.id === resp.requestId);
      return {
        ...resp,
        request: reqItem
          ? formatPublicRequest(reqItem, 0, 0, resp.status === 'Accepted')
          : null,
      };
    });

  const compatibleRecipients = getCompatibleRecipientGroups(donor.bloodGroup);
  const matchingRequests = db.requests
    .filter(
      (r) =>
        ['Pending', 'Matched', 'In Progress'].includes(r.status) &&
        compatibleRecipients.includes(r.bloodGroup),
    )
    .sort((a, b) => {
      const aExact = a.bloodGroup === donor.bloodGroup ? 1 : 0;
      const bExact = b.bloodGroup === donor.bloodGroup ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      const uRank: Record<RequestUrgency, number> = { Emergency: 3, Urgent: 2, Normal: 1 };
      return uRank[b.urgency] - uRank[a.urgency];
    })
    .map((r) => {
      const existingResp = db.responses.find((x) => x.requestId === r.id && x.donorId === donor.id);
      const resps = db.responses.filter((x) => x.requestId === r.id);
      const accepted = resps.filter((x) => x.status === 'Accepted').length;
      return {
        ...formatPublicRequest(r, resps.length, accepted, existingResp?.status === 'Accepted'),
        matchType: r.bloodGroup === donor.bloodGroup ? 'exact' : 'compatible',
        myResponse: existingResp || null,
      };
    });

  res.json({ donor, responses: myResponses, matchingRequests });
});

// ============================================================
// CONTACT INQUIRIES
// ============================================================
app.post('/api/contact', (req, res) => {
  const name = cleanStr(req.body?.name, 100);
  const email = cleanStr(req.body?.email, 120).toLowerCase();
  const subject = cleanStr(req.body?.subject, 140);
  const message = cleanStr(req.body?.message, 1200);

  if (name.length < 2) {
    res.status(400).json({ error: 'Please enter your name.' });
    return;
  }
  if (!EMAIL_RE.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (subject.length < 3 || message.length < 10) {
    res.status(400).json({ error: 'Please enter a subject and message (at least 10 characters).' });
    return;
  }

  const db = loadDb();
  const entry = {
    id: nextId(db, 'message'),
    name,
    email,
    subject,
    message,
    resolved: false,
    createdAt: new Date().toISOString(),
  };
  db.messages.unshift(entry);
  appendActivity(db, name, 'visitor', `Submitted contact inquiry: ${subject}`, entry.id);
  saveDb(db);
  res.status(201).json({ id: entry.id, message: 'Thank you for reaching out. Your inquiry has been logged.' });
});

// ============================================================
// ADMIN DASHBOARD (Protected strictly for role === 'admin')
// ============================================================
app.get('/api/admin/overview', requireRole(['admin']), (_req, res) => {
  const db = loadDb();
  const bloodGroupDistribution = BLOOD_GROUPS.map((bg) => ({
    bloodGroup: bg,
    donors: db.donors.filter((d) => d.isActive && d.bloodGroup === bg).length,
    available: db.donors.filter(
      (d) => d.isActive && d.availability === 'Available' && d.bloodGroup === bg,
    ).length,
    requests: db.requests.filter((r) => r.bloodGroup === bg).length,
  }));

  const statusDistribution = VALID_STATUSES.map((st) => ({
    status: st,
    count: db.requests.filter((r) => r.status === st).length,
  })).filter((x) => x.count > 0);

  const urgencyDistribution = VALID_URGENCIES.map((urg) => ({
    urgency: urg,
    count: db.requests.filter((r) => r.urgency === urg).length,
  }));

  res.json({
    summary: {
      totalUsers: db.users.length,
      totalDonors: db.donors.length,
      availableDonors: db.donors.filter((d) => d.isActive && d.availability === 'Available').length,
      totalRequests: db.requests.length,
      activeRequests: db.requests.filter((r) =>
        ['Pending', 'Matched', 'In Progress'].includes(r.status),
      ).length,
      fulfilledRequests: db.requests.filter((r) =>
        ['Fulfilled', 'Closed'].includes(r.status),
      ).length,
      totalResponses: db.responses.length,
      acceptedResponses: db.responses.filter((r) => r.status === 'Accepted').length,
      openMessages: db.messages.filter((m) => !m.resolved).length,
    },
    analytics: {
      bloodGroupDistribution,
      statusDistribution,
      urgencyDistribution,
    },
    users: db.users.map(sanitizeUser),
    donors: db.donors,
    requests: db.requests.map((r) => {
      const resps = db.responses.filter((x) => x.requestId === r.id);
      return {
        ...r,
        responseCount: resps.length,
        acceptedCount: resps.filter((x) => x.status === 'Accepted').length,
      };
    }),
    messages: db.messages,
    activityLog: db.activityLog.slice(0, 25),
  });
});

app.patch('/api/admin/donors/:id/verify', requireRole(['admin']), (req: AuthedRequest, res) => {
  const db = loadDb();
  const donor = db.donors.find((d) => d.id === req.params.id);
  if (!donor) {
    res.status(404).json({ error: 'Donor not found.' });
    return;
  }
  const verified = Boolean(req.body?.verified);
  donor.verifiedByCoordinator = verified;
  donor.lastUpdatedAt = new Date().toISOString();
  appendActivity(
    db,
    req.authUser!.fullName,
    'admin',
    `${verified ? 'Verified' : 'Unverified'} donor coordination profile ${donor.id}`,
    donor.id,
  );
  saveDb(db);
  res.json({ donor });
});

app.patch('/api/admin/messages/:id', requireRole(['admin']), (req: AuthedRequest, res) => {
  const db = loadDb();
  const msg = db.messages.find((m) => m.id === req.params.id);
  if (!msg) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }
  msg.resolved = Boolean(req.body?.resolved);
  appendActivity(
    db,
    req.authUser!.fullName,
    'admin',
    `Marked inquiry ${msg.id} as ${msg.resolved ? 'resolved' : 'open'}`,
    msg.id,
  );
  saveDb(db);
  res.json({ message: msg });
});

// Unknown /api routes return clean JSON 404
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// ============================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC SERVING
// ============================================================
async function startServer() {
  // Ensure database is initialized & seeded cleanly on startup
  loadDb();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output missing. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DonorLoop server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start DonorLoop server:', err);
  process.exit(1);
});
