export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';

export type UserRole = 'donor' | 'requester' | 'admin';

export type AvailabilityStatus = 'Available' | 'Temporarily Unavailable';

export type PreferredContact = 'Phone Call' | 'SMS' | 'Email' | 'WhatsApp';

export type RequestUrgency = 'Normal' | 'Urgent' | 'Emergency';

export type RequestStatus =
  | 'Pending'
  | 'Matched'
  | 'In Progress'
  | 'Fulfilled'
  | 'Closed'
  | 'Cancelled';

export type ResponseStatus = 'Invited' | 'Accepted' | 'Declined';

export interface UserRecord {
  id: string;
  fullName: string;
  email: string;
  mobile: string;
  city: string;
  state: string;
  role: UserRole;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface SafeUser {
  id: string;
  fullName: string;
  email: string;
  mobile: string;
  city: string;
  state: string;
  role: UserRole;
  createdAt: string;
  isDemo?: boolean;
}

export interface DonorRecord {
  id: string; // e.g., DNR-2026-1001
  userId: string;
  fullName: string;
  age: number;
  bloodGroup: BloodGroup;
  gender?: string;
  mobile: string;
  email: string;
  city: string;
  area: string;
  state: string;
  availability: AvailabilityStatus;
  preferredContact: PreferredContact;
  verifiedByCoordinator: boolean;
  isActive: boolean;
  totalResponses: number;
  completedConnections: number;
  lastUpdatedAt: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface PublicDonor {
  id: string;
  displayName: string;
  bloodGroup: BloodGroup;
  city: string;
  district: string;
  state: string;
  availability: AvailabilityStatus;
  preferredContact: PreferredContact;
  verifiedByCoordinator: boolean;
  completedConnections: number;
  lastUpdatedAt: string;
  isDemo?: boolean;
  matchType?: 'exact' | 'compatible';
}

export interface BloodRequestRecord {
  id: string; // e.g., REQ-2026-1001
  requesterId: string;
  requesterName: string;
  patientReferenceName: string;
  bloodGroup: BloodGroup;
  unitsRequired: number;
  hospitalName: string;
  hospitalCity: string;
  hospitalLocation: string;
  requiredDate: string;
  description: string;
  requesterContactPhone: string;
  requesterContactEmail: string;
  urgency: RequestUrgency;
  status: RequestStatus;
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
}

export interface DonorResponseRecord {
  id: string; // e.g., RSP-2026-1001
  requestId: string;
  donorId: string;
  donorUserId: string;
  donorName: string;
  donorBloodGroup: BloodGroup;
  donorCity: string;
  status: ResponseStatus;
  note: string;
  respondedAt: string;
  updatedAt: string;
}

export interface ContactMessageRecord {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  resolved: boolean;
  createdAt: string;
}

export interface ActivityLogRecord {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityId?: string;
  timestamp: string;
}

export interface DatabaseSchema {
  version: number;
  seededDemo: boolean;
  counters: {
    donor: number;
    request: number;
    response: number;
    message: number;
  };
  users: UserRecord[];
  donors: DonorRecord[];
  requests: BloodRequestRecord[];
  responses: DonorResponseRecord[];
  messages: ContactMessageRecord[];
  activityLog: ActivityLogRecord[];
}
