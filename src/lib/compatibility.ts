import type { BloodGroup, RequestStatus, RequestUrgency } from '../types';

export const BLOOD_GROUPS: BloodGroup[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export const REQUEST_STATUSES: RequestStatus[] = [
  'Pending',
  'Matched',
  'In Progress',
  'Fulfilled',
  'Closed',
  'Cancelled',
];

export const COMPATIBLE_DONORS_INFO: Record<BloodGroup, { receivesFrom: string; note: string }> = {
  'O-': { receivesFrom: 'O-', note: 'Universal red-cell donor group' },
  'O+': { receivesFrom: 'O+, O-', note: 'Most commonly requested group' },
  'A-': { receivesFrom: 'A-, O-', note: 'Rare Rh-negative group' },
  'A+': { receivesFrom: 'A+, A-, O+, O-', note: 'Widely compatible group' },
  'B-': { receivesFrom: 'B-, O-', note: 'Rare Rh-negative group' },
  'B+': { receivesFrom: 'B+, B-, O+, O-', note: 'High demand in regional drives' },
  'AB-': { receivesFrom: 'AB-, A-, B-, O-', note: 'Rarest ABO/Rh group' },
  'AB+': { receivesFrom: 'All groups', note: 'Universal red-cell recipient group' },
};

export const COMPATIBLE_DONOR_MAP: Record<BloodGroup, BloodGroup[]> = {
  'O-': ['O-'],
  'O+': ['O+', 'O-'],
  'A-': ['A-', 'O-'],
  'A+': ['A+', 'A-', 'O+', 'O-'],
  'B-': ['B-', 'O-'],
  'B+': ['B+', 'B-', 'O+', 'O-'],
  'AB-': ['AB-', 'A-', 'B-', 'O-'],
  'AB+': ['AB+', 'AB-', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-'],
};

export function canDonorSupportRecipient(donorGroup: BloodGroup, neededGroup: BloodGroup): boolean {
  const compatible = COMPATIBLE_DONOR_MAP[neededGroup];
  if (!compatible) return false;
  return compatible.includes(donorGroup);
}

export function getStatusStyle(status: RequestStatus): {
  text: string;
  bg: string;
  border: string;
} {
  switch (status) {
    case 'Pending':
      return { text: 'text-[#92400E]', bg: 'bg-[#FFF7ED]', border: 'border-[#FED7AA]' };
    case 'Matched':
      return { text: 'text-[#4C1D95]', bg: 'bg-[#F5F3FF]', border: 'border-[#DDD6FE]' };
    case 'In Progress':
      return { text: 'text-[#9F1239]', bg: 'bg-[#FFF1F2]', border: 'border-[#FECDD3]' };
    case 'Fulfilled':
    case 'Closed':
      return { text: 'text-[#166534]', bg: 'bg-[#F0FDF4]', border: 'border-[#BBF7D0]' };
    case 'Cancelled':
      return { text: 'text-[#4B4453]', bg: 'bg-[#F8F6F9]', border: 'border-[#E6E0EA]' };
  }
}

export function getUrgencyStyle(urgency: RequestUrgency): {
  text: string;
  bg: string;
  border: string;
} {
  switch (urgency) {
    case 'Emergency':
      return { text: 'text-[#9F1239]', bg: 'bg-[#FFF1F2]', border: 'border-[#FDA4AF]' };
    case 'Urgent':
      return { text: 'text-[#92400E]', bg: 'bg-[#FFF7ED]', border: 'border-[#FDBA74]' };
    case 'Normal':
      return { text: 'text-[#3E3548]', bg: 'bg-[#F8F4F6]', border: 'border-[#E6DCE2]' };
  }
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return formatShortDate(iso);
}

export const ASSETS = {
  heroDrop3d: '/src/assets/images/hero_ruby_drop_3d_1797655645665.jpg',
  editorialPavilion: '/src/assets/images/premium_editorial_care_1797655646387.jpg',
  heroLoop: '/src/assets/images/hero_donorloop_1797654930036.jpg',
  aboutCommunity: '/src/assets/images/about_community_1797654932020.jpg',
  coordinationVisual: '/src/assets/images/coordination_visual_1797654931124.jpg',
  avatarPriya: '/src/assets/images/avatar_priya_1797654932750.jpg',
  avatarArjun: '/src/assets/images/avatar_arjun_1797654931967.jpg',
  avatarKavita: '/src/assets/images/avatar_kavita_1797654931543.jpg',
};
