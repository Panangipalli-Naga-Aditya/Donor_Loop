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

export type PageRoute =
  | 'home'
  | 'about'
  | 'how-it-works'
  | 'find-donors'
  | 'blood-requests'
  | 'request-blood'
  | 'donor-register'
  | 'map-finder'
  | 'messages'
  | 'contact'
  | 'auth'
  | 'dashboard'
  | 'privacy'
  | 'terms'
  | 'disclaimer';

export interface SafeUser {
  id: string;
  fullName: string;
  email: string;
  mobile: string;
  city: string;
  state: string;
  address?: string;
  lat?: number | null;
  lng?: number | null;
  role: UserRole;
  createdAt: string;
  isDemo?: boolean;
}

export interface DonorProfile {
  id: string;
  userId: string;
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
  ownerId?: string;
  displayName: string;
  bloodGroup: BloodGroup;
  city: string;
  district: string;
  state: string;
  address?: string;
  lat?: number | null;
  lng?: number | null;
  mobile?: string;
  email?: string;
  availability: AvailabilityStatus;
  preferredContact: PreferredContact;
  verifiedByCoordinator: boolean;
  completedConnections: number;
  lastUpdatedAt: string;
  isDemo?: boolean;
  matchType?: 'exact' | 'compatible';
  alreadyResponded?: boolean;
}

export interface BloodRequestItem {
  id: string;
  requesterId: string;
  requesterName: string;
  patientReferenceName: string;
  bloodGroup: BloodGroup;
  unitsRequired: number;
  hospitalName: string;
  hospitalCity: string;
  hospitalLocation: string;
  lat?: number | null;
  lng?: number | null;
  requiredDate: string;
  description: string;
  requesterContactPhone: string | null;
  requesterContactEmail: string | null;
  urgency: RequestUrgency;
  status: RequestStatus;
  responseCount: number;
  acceptedCount: number;
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
  matchType?: 'exact' | 'compatible';
  myResponse?: DonorResponseItem | null;
  responses?: DonorResponseItem[];
}

export interface DonorResponseItem {
  id: string;
  requestId: string;
  donorId: string;
  donorOwnerId?: string;
  donorName: string;
  donorBloodGroup: BloodGroup;
  donorCity: string;
  status: ResponseStatus;
  note: string;
  respondedAt: string;
  updatedAt: string;
  isMine?: boolean;
  donorContact?: {
    mobile: string;
    email: string;
    preferredContact: PreferredContact;
    area: string;
  } | null;
  request?: BloodRequestItem | null;
}

export interface LiveLocationItem {
  userId: string;
  requestId: string;
  role: 'donor' | 'requester';
  displayName: string;
  lat: number;
  lng: number;
  accuracy: number;
  heading: number;
  speed: number;
  isSharing: boolean;
  updatedAt: string;
}

export interface PlatformStats {
  isDemonstrationData: boolean;
  registeredDonors: number;
  availableDonors: number;
  bloodRequests: number;
  successfulConnections: number;
  activeRequests: number;
  fulfilledRequests: number;
  bloodGroupCounts: Array<{
    bloodGroup: BloodGroup;
    totalDonors: number;
    availableDonors: number;
    openRequests: number;
  }>;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  resolved: boolean;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityId?: string;
  timestamp: string;
}

export interface ChatParticipantMeta {
  uid: string;
  name: string;
  role: 'donor' | 'requester' | 'admin';
  bloodGroup?: BloodGroup;
  refId?: string;
  isDemo?: boolean;
}

export interface ChatThreadItem {
  id: string;
  participantIds: string[];
  participantMeta: Record<string, ChatParticipantMeta>;
  wrappedKeys: Record<string, { epk: string; iv: string; ct: string }>;
  subject: string;
  bloodGroup?: string;
  messageCount: number;
  lastSenderId: string;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageItem {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  ciphertext: string;
  iv: string;
  decryptedText?: string;
  decryptionFailed?: boolean;
  createdAt: string;
}

export interface MapRouteTarget {
  donorId?: string;
  requestId?: string;
  donorAddress?: string;
  requesterAddress?: string;
  donorCoords?: { lat: number; lng: number } | null;
  requesterCoords?: { lat: number; lng: number } | null;
  bloodGroup?: BloodGroup;
}
