import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ActivityLogRecord,
  BloodRequestRecord,
  DatabaseSchema,
  DonorRecord,
  DonorResponseRecord,
  PublicDonor,
  SafeUser,
  UserRecord,
} from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'donorloop.json');

if (!DB_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid database file path resolution');
}

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86400000).toISOString();
}

function isoDaysAhead(days: number): string {
  const d = new Date(Date.now() + days * 86400000);
  return d.toISOString().slice(0, 10);
}

function buildDemoSeed(): DatabaseSchema {
  // Demo user records use unusable random hashes so nobody can log in with a hardcoded password;
  // judges/users access demo donor or requester views safely via the server-scoped /api/auth/demo route.
  const lockedHash = () => ({
    salt: crypto.randomBytes(16).toString('hex'),
    hash: crypto.randomBytes(64).toString('hex'),
  });

  const demoUsers: UserRecord[] = [
    {
      id: 'USR-DEMO-DONOR',
      fullName: 'Priya Sharma',
      email: 'priya.demo@donorloop.example',
      mobile: '+91 98480 11201',
      city: 'Hyderabad',
      state: 'Telangana',
      role: 'donor',
      passwordSalt: lockedHash().salt,
      passwordHash: lockedHash().hash,
      createdAt: isoDaysAgo(62),
      isDemo: true,
    },
    {
      id: 'USR-DEMO-REQ',
      fullName: 'Rohan Kulkarni',
      email: 'rohan.demo@donorloop.example',
      mobile: '+91 98480 22304',
      city: 'Hyderabad',
      state: 'Telangana',
      role: 'requester',
      passwordSalt: lockedHash().salt,
      passwordHash: lockedHash().hash,
      createdAt: isoDaysAgo(48),
      isDemo: true,
    },
  ];

  const donorSeeds: Array<Omit<DonorRecord, 'totalResponses' | 'completedConnections' | 'lastUpdatedAt' | 'createdAt' | 'isDemo'>> = [
    {
      id: 'DNR-2026-1001',
      userId: 'USR-DEMO-DONOR',
      fullName: 'Priya Sharma',
      age: 26,
      bloodGroup: 'O+',
      gender: 'Female',
      mobile: '+91 98480 11201',
      email: 'priya.demo@donorloop.example',
      city: 'Hyderabad',
      area: 'Gachibowli',
      state: 'Telangana',
      availability: 'Available',
      preferredContact: 'WhatsApp',
      verifiedByCoordinator: true,
      isActive: true,
    },
    {
      id: 'DNR-2026-1002',
      userId: 'USR-SEED-1002',
      fullName: 'Arjun Nair',
      age: 29,
      bloodGroup: 'O-',
      gender: 'Male',
      mobile: '+91 98450 31102',
      email: 'arjun.nair@donorloop.example',
      city: 'Hyderabad',
      area: 'Madhapur',
      state: 'Telangana',
      availability: 'Available',
      preferredContact: 'Phone Call',
      verifiedByCoordinator: true,
      isActive: true,
    },
    {
      id: 'DNR-2026-1003',
      userId: 'USR-SEED-1003',
      fullName: 'Ananya Reddy',
      age: 24,
      bloodGroup: 'A+',
      gender: 'Female',
      mobile: '+91 98481 44510',
      email: 'ananya.r@donorloop.example',
      city: 'Visakhapatnam',
      area: 'MVP Colony',
      state: 'Andhra Pradesh',
      availability: 'Available',
      preferredContact: 'SMS',
      verifiedByCoordinator: true,
      isActive: true,
    },
    {
      id: 'DNR-2026-1004',
      userId: 'USR-SEED-1004',
      fullName: 'Karthik Rao',
      age: 32,
      bloodGroup: 'B+',
      gender: 'Male',
      mobile: '+91 98850 55219',
      email: 'karthik.rao@donorloop.example',
      city: 'Bengaluru',
      area: 'Indiranagar',
      state: 'Karnataka',
      availability: 'Available',
      preferredContact: 'WhatsApp',
      verifiedByCoordinator: true,
      isActive: true,
    },
    {
      id: 'DNR-2026-1005',
      userId: 'USR-SEED-1005',
      fullName: 'Meera Iyer',
      age: 28,
      bloodGroup: 'AB+',
      gender: 'Female',
      mobile: '+91 98401 66712',
      email: 'meera.iyer@donorloop.example',
      city: 'Chennai',
      area: 'Adyar',
      state: 'Tamil Nadu',
      availability: 'Available',
      preferredContact: 'Email',
      verifiedByCoordinator: true,
      isActive: true,
    },
    {
      id: 'DNR-2026-1006',
      userId: 'USR-SEED-1006',
      fullName: 'Vikram Deshmukh',
      age: 35,
      bloodGroup: 'A-',
      gender: 'Male',
      mobile: '+91 98220 77831',
      email: 'vikram.d@donorloop.example',
      city: 'Pune',
      area: 'Kothrud',
      state: 'Maharashtra',
      availability: 'Available',
      preferredContact: 'Phone Call',
      verifiedByCoordinator: false,
      isActive: true,
    },
    {
      id: 'DNR-2026-1007',
      userId: 'USR-SEED-1007',
      fullName: 'Sneha Menon',
      age: 27,
      bloodGroup: 'B-',
      gender: 'Female',
      mobile: '+91 98201 88940',
      email: 'sneha.m@donorloop.example',
      city: 'Mumbai',
      area: 'Bandra West',
      state: 'Maharashtra',
      availability: 'Available',
      preferredContact: 'WhatsApp',
      verifiedByCoordinator: true,
      isActive: true,
    },
    {
      id: 'DNR-2026-1008',
      userId: 'USR-SEED-1008',
      fullName: 'Siddharth Verma',
      age: 31,
      bloodGroup: 'AB-',
      gender: 'Male',
      mobile: '+91 98490 99015',
      email: 'siddharth.v@donorloop.example',
      city: 'Hyderabad',
      area: 'Banjara Hills',
      state: 'Telangana',
      availability: 'Available',
      preferredContact: 'Email',
      verifiedByCoordinator: true,
      isActive: true,
    },
    {
      id: 'DNR-2026-1009',
      userId: 'USR-SEED-1009',
      fullName: 'Divya Krishnan',
      age: 23,
      bloodGroup: 'O+',
      gender: 'Female',
      mobile: '+91 98409 12456',
      email: 'divya.k@donorloop.example',
      city: 'Chennai',
      area: 'Velachery',
      state: 'Tamil Nadu',
      availability: 'Temporarily Unavailable',
      preferredContact: 'SMS',
      verifiedByCoordinator: true,
      isActive: true,
    },
    {
      id: 'DNR-2026-1010',
      userId: 'USR-SEED-1010',
      fullName: 'Aditya Joshi',
      age: 30,
      bloodGroup: 'B+',
      gender: 'Male',
      mobile: '+91 98230 23567',
      email: 'aditya.j@donorloop.example',
      city: 'Pune',
      area: 'Baner',
      state: 'Maharashtra',
      availability: 'Available',
      preferredContact: 'Phone Call',
      verifiedByCoordinator: true,
      isActive: true,
    },
    {
      id: 'DNR-2026-1011',
      userId: 'USR-SEED-1011',
      fullName: 'Nandini Gupta',
      age: 25,
      bloodGroup: 'A+',
      gender: 'Female',
      mobile: '+91 98451 34678',
      email: 'nandini.g@donorloop.example',
      city: 'Bengaluru',
      area: 'Koramangala',
      state: 'Karnataka',
      availability: 'Available',
      preferredContact: 'WhatsApp',
      verifiedByCoordinator: false,
      isActive: true,
    },
    {
      id: 'DNR-2026-1012',
      userId: 'USR-SEED-1012',
      fullName: 'Pranav Chawla',
      age: 34,
      bloodGroup: 'O-',
      gender: 'Male',
      mobile: '+91 98211 45789',
      email: 'pranav.c@donorloop.example',
      city: 'Visakhapatnam',
      area: 'Rushikonda',
      state: 'Andhra Pradesh',
      availability: 'Available',
      preferredContact: 'Phone Call',
      verifiedByCoordinator: true,
      isActive: true,
    },
    {
      id: 'DNR-2026-1013',
      userId: 'USR-SEED-1013',
      fullName: 'Kavya Prasad',
      age: 29,
      bloodGroup: 'A+',
      gender: 'Female',
      mobile: '+91 98485 56890',
      email: 'kavya.p@donorloop.example',
      city: 'Hyderabad',
      area: 'Jubilee Hills',
      state: 'Telangana',
      availability: 'Temporarily Unavailable',
      preferredContact: 'Email',
      verifiedByCoordinator: true,
      isActive: true,
    },
    {
      id: 'DNR-2026-1014',
      userId: 'USR-SEED-1014',
      fullName: 'Harsha Vardhan',
      age: 27,
      bloodGroup: 'B+',
      gender: 'Male',
      mobile: '+91 98489 67901',
      email: 'harsha.v@donorloop.example',
      city: 'Visakhapatnam',
      area: 'Seethammadhara',
      state: 'Andhra Pradesh',
      availability: 'Available',
      preferredContact: 'WhatsApp',
      verifiedByCoordinator: true,
      isActive: true,
    },
  ];

  const donors: DonorRecord[] = donorSeeds.map((d, i) => ({
    ...d,
    totalResponses: (i % 4) + 1,
    completedConnections: i % 3 === 0 ? 2 : i % 2 === 0 ? 1 : 0,
    lastUpdatedAt: isoDaysAgo(i * 2 + 1),
    createdAt: isoDaysAgo(90 - i * 4),
    isDemo: true,
  }));

  const requests: BloodRequestRecord[] = [
    {
      id: 'REQ-2026-1001',
      requesterId: 'USR-DEMO-REQ',
      requesterName: 'Rohan Kulkarni',
      patientReferenceName: 'Patient Ref #H-402 (Scheduled Cardiac Procedure)',
      bloodGroup: 'O+',
      unitsRequired: 2,
      hospitalName: 'Carewell Multi-Specialty Hospital',
      hospitalCity: 'Hyderabad',
      hospitalLocation: 'Hitech City Main Road, Blood Bank Wing B',
      requiredDate: isoDaysAhead(1),
      description: 'Two units of O+ whole blood requested for planned surgery coordination. Please check in directly with the hospital blood bank desk.',
      requesterContactPhone: '+91 98480 22304',
      requesterContactEmail: 'rohan.demo@donorloop.example',
      urgency: 'Emergency',
      status: 'Matched',
      createdAt: isoDaysAgo(1),
      updatedAt: isoDaysAgo(0),
      isDemo: true,
    },
    {
      id: 'REQ-2026-1002',
      requesterId: 'USR-DEMO-REQ',
      requesterName: 'Rohan Kulkarni',
      patientReferenceName: 'Patient Ref #V-119 (Orthopedic Support)',
      bloodGroup: 'A+',
      unitsRequired: 1,
      hospitalName: 'Coastal City Medical Center',
      hospitalCity: 'Visakhapatnam',
      hospitalLocation: 'Health City, Floor 2 Transfusion Desk',
      requiredDate: isoDaysAhead(3),
      description: 'Coordinating one replacement donor unit for upcoming orthopedic care. Medical eligibility screening will be handled by the blood bank.',
      requesterContactPhone: '+91 98480 22304',
      requesterContactEmail: 'rohan.demo@donorloop.example',
      urgency: 'Urgent',
      status: 'Pending',
      createdAt: isoDaysAgo(2),
      updatedAt: isoDaysAgo(2),
      isDemo: true,
    },
    {
      id: 'REQ-2026-1003',
      requesterId: 'USR-SEED-REQ-3',
      requesterName: 'Deepa Subramanian',
      patientReferenceName: 'Patient Ref #C-288 (Trauma Unit)',
      bloodGroup: 'O-',
      unitsRequired: 2,
      hospitalName: 'Metro General Hospital',
      hospitalCity: 'Hyderabad',
      hospitalLocation: 'Somajiguda Circle, 24x7 Blood Centre',
      requiredDate: isoDaysAhead(0),
      description: 'Urgent coordination needed for O- donors able to visit the hospital blood bank for screening today.',
      requesterContactPhone: '+91 98491 77412',
      requesterContactEmail: 'deepa.s@donorloop.example',
      urgency: 'Emergency',
      status: 'In Progress',
      createdAt: isoDaysAgo(0),
      updatedAt: isoDaysAgo(0),
      isDemo: true,
    },
    {
      id: 'REQ-2026-1004',
      requesterId: 'USR-SEED-REQ-4',
      requesterName: 'Sameer Desai',
      patientReferenceName: 'Patient Ref #B-510 (Thalassemia Care)',
      bloodGroup: 'B+',
      unitsRequired: 2,
      hospitalName: 'Greenfield Teaching Hospital',
      hospitalCity: 'Bengaluru',
      hospitalLocation: 'Indiranagar 100ft Road, Donor Hall',
      requiredDate: isoDaysAhead(5),
      description: 'Regular monthly transfusion support request coordinated in advance with the hospital blood bank team.',
      requesterContactPhone: '+91 98455 88321',
      requesterContactEmail: 'sameer.d@donorloop.example',
      urgency: 'Normal',
      status: 'Pending',
      createdAt: isoDaysAgo(3),
      updatedAt: isoDaysAgo(3),
      isDemo: true,
    },
    {
      id: 'REQ-2026-1005',
      requesterId: 'USR-SEED-REQ-5',
      requesterName: 'Shruti Banerjee',
      patientReferenceName: 'Patient Ref #P-142 (Maternity Wing)',
      bloodGroup: 'A-',
      unitsRequired: 1,
      hospitalName: 'Deccan Valley Hospital',
      hospitalCity: 'Pune',
      hospitalLocation: 'Kothrud Depot Road, Ground Floor Blood Bank',
      requiredDate: isoDaysAhead(2),
      description: 'Standby donor coordination requested for maternity ward precaution.',
      requesterContactPhone: '+91 98229 33418',
      requesterContactEmail: 'shruti.b@donorloop.example',
      urgency: 'Urgent',
      status: 'Pending',
      createdAt: isoDaysAgo(4),
      updatedAt: isoDaysAgo(4),
      isDemo: true,
    },
    {
      id: 'REQ-2026-1006',
      requesterId: 'USR-DEMO-REQ',
      requesterName: 'Rohan Kulkarni',
      patientReferenceName: 'Patient Ref #M-774 (Post-Op Recovery)',
      bloodGroup: 'B-',
      unitsRequired: 1,
      hospitalName: 'Harborview Medical Institute',
      hospitalCity: 'Mumbai',
      hospitalLocation: 'Bandra Reclamation, Blood Centre',
      requiredDate: isoDaysAgo(4),
      description: 'Coordinated replacement unit successfully completed with blood bank confirmation.',
      requesterContactPhone: '+91 98480 22304',
      requesterContactEmail: 'rohan.demo@donorloop.example',
      urgency: 'Urgent',
      status: 'Fulfilled',
      createdAt: isoDaysAgo(10),
      updatedAt: isoDaysAgo(4),
      isDemo: true,
    },
    {
      id: 'REQ-2026-1007',
      requesterId: 'USR-SEED-REQ-7',
      requesterName: 'Ramesh Sundaram',
      patientReferenceName: 'Patient Ref #CH-305 (Oncology Support)',
      bloodGroup: 'AB+',
      unitsRequired: 2,
      hospitalName: 'Bayshore Health Sciences',
      hospitalCity: 'Chennai',
      hospitalLocation: 'Adyar Canal Road, Block C Blood Bank',
      requiredDate: isoDaysAgo(9),
      description: 'Two units coordinated through community donor response tracking and closed after hospital confirmation.',
      requesterContactPhone: '+91 98402 44109',
      requesterContactEmail: 'ramesh.s@donorloop.example',
      urgency: 'Normal',
      status: 'Closed',
      createdAt: isoDaysAgo(16),
      updatedAt: isoDaysAgo(8),
      isDemo: true,
    },
    {
      id: 'REQ-2026-1008',
      requesterId: 'USR-SEED-REQ-8',
      requesterName: 'Neha Malhotra',
      patientReferenceName: 'Patient Ref #H-912 (Elective Care)',
      bloodGroup: 'AB-',
      unitsRequired: 1,
      hospitalName: 'Apex Lifeline Hospital',
      hospitalCity: 'Hyderabad',
      hospitalLocation: 'Banjara Hills Road No. 12',
      requiredDate: isoDaysAhead(7),
      description: 'Advance request for rare AB- donor coordination. Contact hospital desk before visiting.',
      requesterContactPhone: '+91 98499 66102',
      requesterContactEmail: 'neha.m@donorloop.example',
      urgency: 'Normal',
      status: 'Matched',
      createdAt: isoDaysAgo(5),
      updatedAt: isoDaysAgo(1),
      isDemo: true,
    },
  ];

  const responses: DonorResponseRecord[] = [
    {
      id: 'RSP-2026-1001',
      requestId: 'REQ-2026-1001',
      donorId: 'DNR-2026-1001',
      donorUserId: 'USR-DEMO-DONOR',
      donorName: 'Priya Sharma',
      donorBloodGroup: 'O+',
      donorCity: 'Hyderabad',
      status: 'Accepted',
      note: 'Available to visit the blood bank tomorrow morning between 9:30 AM and 11:30 AM.',
      respondedAt: isoDaysAgo(0),
      updatedAt: isoDaysAgo(0),
    },
    {
      id: 'RSP-2026-1002',
      requestId: 'REQ-2026-1003',
      donorId: 'DNR-2026-1002',
      donorUserId: 'USR-SEED-1002',
      donorName: 'Arjun Nair',
      donorBloodGroup: 'O-',
      donorCity: 'Hyderabad',
      status: 'Accepted',
      note: 'Leaving shortly to reach the Somajiguda blood centre desk for eligibility screening.',
      respondedAt: isoDaysAgo(0),
      updatedAt: isoDaysAgo(0),
    },
    {
      id: 'RSP-2026-1003',
      requestId: 'REQ-2026-1006',
      donorId: 'DNR-2026-1007',
      donorUserId: 'USR-SEED-1007',
      donorName: 'Sneha Menon',
      donorBloodGroup: 'B-',
      donorCity: 'Mumbai',
      status: 'Accepted',
      note: 'Completed check-in with Bandra Reclamation blood centre staff.',
      respondedAt: isoDaysAgo(5),
      updatedAt: isoDaysAgo(4),
    },
    {
      id: 'RSP-2026-1004',
      requestId: 'REQ-2026-1007',
      donorId: 'DNR-2026-1005',
      donorUserId: 'USR-SEED-1005',
      donorName: 'Meera Iyer',
      donorBloodGroup: 'AB+',
      donorCity: 'Chennai',
      status: 'Accepted',
      note: 'Coordinated directly with Block C blood bank coordinator.',
      respondedAt: isoDaysAgo(10),
      updatedAt: isoDaysAgo(9),
    },
    {
      id: 'RSP-2026-1005',
      requestId: 'REQ-2026-1008',
      donorId: 'DNR-2026-1008',
      donorUserId: 'USR-SEED-1008',
      donorName: 'Siddharth Verma',
      donorBloodGroup: 'AB-',
      donorCity: 'Hyderabad',
      status: 'Accepted',
      note: 'Can coordinate next week once hospital schedule is confirmed.',
      respondedAt: isoDaysAgo(1),
      updatedAt: isoDaysAgo(1),
    },
    {
      id: 'RSP-2026-1006',
      requestId: 'REQ-2026-1002',
      donorId: 'DNR-2026-1001',
      donorUserId: 'USR-DEMO-DONOR',
      donorName: 'Priya Sharma',
      donorBloodGroup: 'O+',
      donorCity: 'Hyderabad',
      status: 'Declined',
      note: 'Located in Hyderabad this week; unable to travel to Visakhapatnam.',
      respondedAt: isoDaysAgo(1),
      updatedAt: isoDaysAgo(1),
    },
  ];

  const activityLog: ActivityLogRecord[] = [
    {
      id: 'ACT-1',
      actorName: 'Priya Sharma',
      actorRole: 'donor',
      action: 'Accepted coordination request REQ-2026-1001 (O+)',
      entityId: 'REQ-2026-1001',
      timestamp: isoDaysAgo(0),
    },
    {
      id: 'ACT-2',
      actorName: 'Arjun Nair',
      actorRole: 'donor',
      action: 'Accepted emergency request REQ-2026-1003 (O-)',
      entityId: 'REQ-2026-1003',
      timestamp: isoDaysAgo(0),
    },
    {
      id: 'ACT-3',
      actorName: 'Rohan Kulkarni',
      actorRole: 'requester',
      action: 'Created blood request REQ-2026-1001 at Carewell Hospital',
      entityId: 'REQ-2026-1001',
      timestamp: isoDaysAgo(1),
    },
    {
      id: 'ACT-4',
      actorName: 'Rohan Kulkarni',
      actorRole: 'requester',
      action: 'Marked REQ-2026-1006 as Fulfilled',
      entityId: 'REQ-2026-1006',
      timestamp: isoDaysAgo(4),
    },
  ];

  return {
    version: 1,
    seededDemo: true,
    counters: {
      donor: 1014,
      request: 1008,
      response: 1006,
      message: 1001,
    },
    users: demoUsers,
    donors,
    requests,
    responses,
    messages: [
      {
        id: 'MSG-2026-1001',
        name: 'Campus Blood Drive Volunteer Desk',
        email: 'drive.demo@donorloop.example',
        subject: 'Coordinating annual college donor awareness camp',
        message: 'Sample demonstration inquiry: We would like to register 40 student volunteers for structured coordination awareness.',
        resolved: false,
        createdAt: isoDaysAgo(2),
      },
    ],
    activityLog,
  };
}

let cachedDb: DatabaseSchema | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadDb(): DatabaseSchema {
  if (cachedDb) return cachedDb;
  ensureDataDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseSchema;
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.donors) && Array.isArray(parsed.requests)) {
        cachedDb = parsed;
        return cachedDb;
      }
    } catch {
      // Corrupt file fallback — recreate clean seeded state
    }
  }
  const fresh = buildDemoSeed();
  saveDb(fresh);
  return fresh;
}

export function saveDb(db: DatabaseSchema): void {
  ensureDataDir();
  cachedDb = db;
  const tmpFile = path.resolve(DATA_DIR, `donorloop.${process.pid}.${Date.now()}.tmp`);
  if (!tmpFile.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid temp file path');
  }
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function sanitizeUser(user: UserRecord): SafeUser {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    mobile: user.mobile,
    city: user.city,
    state: user.state,
    role: user.role,
    createdAt: user.createdAt,
    isDemo: user.isDemo,
  };
}

export function maskDonorName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return parts[0] || 'Donor';
  const last = parts[parts.length - 1];
  return `${parts[0]} ${last.charAt(0).toUpperCase()}.`;
}

export function toPublicDonor(donor: DonorRecord, matchType?: 'exact' | 'compatible'): PublicDonor {
  return {
    id: donor.id,
    displayName: maskDonorName(donor.fullName),
    bloodGroup: donor.bloodGroup,
    city: donor.city,
    district: donor.area, // neighborhood / district only, no street address
    state: donor.state,
    availability: donor.availability,
    preferredContact: donor.preferredContact,
    verifiedByCoordinator: donor.verifiedByCoordinator,
    completedConnections: donor.completedConnections,
    lastUpdatedAt: donor.lastUpdatedAt,
    isDemo: donor.isDemo,
    matchType,
  };
}

export function nextId(db: DatabaseSchema, kind: 'donor' | 'request' | 'response' | 'message'): string {
  db.counters[kind] += 1;
  const prefix =
    kind === 'donor' ? 'DNR' : kind === 'request' ? 'REQ' : kind === 'response' ? 'RSP' : 'MSG';
  return `${prefix}-2026-${db.counters[kind]}`;
}

export function appendActivity(
  db: DatabaseSchema,
  actorName: string,
  actorRole: string,
  action: string,
  entityId?: string,
): void {
  const entry: ActivityLogRecord = {
    id: `ACT-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    actorName,
    actorRole,
    action: action.slice(0, 220),
    entityId,
    timestamp: new Date().toISOString(),
  };
  db.activityLog.unshift(entry);
  if (db.activityLog.length > 100) {
    db.activityLog = db.activityLog.slice(0, 100);
  }
}
