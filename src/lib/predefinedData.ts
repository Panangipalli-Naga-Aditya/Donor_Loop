import type {
  AvailabilityStatus,
  BloodGroup,
  BloodRequestItem,
  PreferredContact,
  PublicDonor,
  RequestStatus,
  RequestUrgency,
} from '../types';

export interface PredefinedDonorRecord {
  id: string;
  ownerId: string;
  displayName: string;
  fullName: string;
  age: number;
  bloodGroup: BloodGroup;
  address: string;
  district: string;
  city: string;
  state: string;
  mobile: string;
  email: string;
  availability: AvailabilityStatus;
  preferredContact: PreferredContact;
  completedConnections: number;
  verifiedByCoordinator: boolean;
}

export interface PredefinedRequestRecord {
  id: string;
  requesterId: string;
  requesterName: string;
  patientReferenceName: string;
  bloodGroup: BloodGroup;
  unitsRequired: number;
  hospitalName: string;
  hospitalLocation: string;
  hospitalCity: string;
  hospitalState: string;
  requiredDateOffsetDays: number;
  description: string;
  requesterContactPhone: string;
  requesterContactEmail: string;
  urgency: RequestUrgency;
  status: RequestStatus;
  responseCount: number;
  acceptedCount: number;
}

/**
 * Fictional demonstration roster covering all 8 blood groups, including 3 active A+ donors
 * so the 3D Blood Bank Vault, Map Finder, and Encrypted Chat work immediately.
 * Street addresses are real neighborhood-style strings resolved live by Google Maps Platform.
 */
export const PREDEFINED_DONORS: PredefinedDonorRecord[] = [
  {
    id: 'DNR-DEMO-101',
    ownerId: 'demo-donor-101',
    displayName: 'Priya S.',
    fullName: 'Priya Sharma',
    age: 28,
    bloodGroup: 'A+',
    address: 'Road No. 12, Banjara Hills, Hyderabad, Telangana 500034',
    district: 'Banjara Hills',
    city: 'Hyderabad',
    state: 'Telangana',
    mobile: '+91 98480 11201',
    email: 'priya.sharma@donorloop.example',
    availability: 'Available',
    preferredContact: 'WhatsApp',
    completedConnections: 4,
    verifiedByCoordinator: true,
  },
  {
    id: 'DNR-DEMO-102',
    ownerId: 'demo-donor-102',
    displayName: 'Arjun N.',
    fullName: 'Arjun Nair',
    age: 26,
    bloodGroup: 'A+',
    address: 'Ayyappa Society Main Road, Madhapur, Hyderabad, Telangana 500081',
    district: 'Madhapur',
    city: 'Hyderabad',
    state: 'Telangana',
    mobile: '+91 98480 11202',
    email: 'arjun.nair@donorloop.example',
    availability: 'Available',
    preferredContact: 'Phone Call',
    completedConnections: 3,
    verifiedByCoordinator: true,
  },
  {
    id: 'DNR-DEMO-103',
    ownerId: 'demo-donor-103',
    displayName: 'Ananya R.',
    fullName: 'Ananya Rao',
    age: 24,
    bloodGroup: 'A+',
    address: 'Sector 4, MVP Colony, Visakhapatnam, Andhra Pradesh 530017',
    district: 'MVP Colony',
    city: 'Visakhapatnam',
    state: 'Andhra Pradesh',
    mobile: '+91 98480 11203',
    email: 'ananya.rao@donorloop.example',
    availability: 'Available',
    preferredContact: 'SMS',
    completedConnections: 2,
    verifiedByCoordinator: true,
  },
  {
    id: 'DNR-DEMO-104',
    ownerId: 'demo-donor-104',
    displayName: 'Rohan K.',
    fullName: 'Rohan Kulkarni',
    age: 31,
    bloodGroup: 'A-',
    address: 'Paud Road, Kothrud, Pune, Maharashtra 411038',
    district: 'Kothrud',
    city: 'Pune',
    state: 'Maharashtra',
    mobile: '+91 98480 11204',
    email: 'rohan.kulkarni@donorloop.example',
    availability: 'Available',
    preferredContact: 'Phone Call',
    completedConnections: 5,
    verifiedByCoordinator: true,
  },
  {
    id: 'DNR-DEMO-105',
    ownerId: 'demo-donor-105',
    displayName: 'Karthik R.',
    fullName: 'Karthik Reddy',
    age: 29,
    bloodGroup: 'B+',
    address: '100 Feet Road, Indiranagar, Bengaluru, Karnataka 560038',
    district: 'Indiranagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    mobile: '+91 98480 11205',
    email: 'karthik.reddy@donorloop.example',
    availability: 'Available',
    preferredContact: 'WhatsApp',
    completedConnections: 3,
    verifiedByCoordinator: true,
  },
  {
    id: 'DNR-DEMO-106',
    ownerId: 'demo-donor-106',
    displayName: 'Sneha M.',
    fullName: 'Sneha Menon',
    age: 27,
    bloodGroup: 'B+',
    address: '80 Feet Road, Koramangala 4th Block, Bengaluru, Karnataka 560034',
    district: 'Koramangala',
    city: 'Bengaluru',
    state: 'Karnataka',
    mobile: '+91 98480 11206',
    email: 'sneha.menon@donorloop.example',
    availability: 'Available',
    preferredContact: 'Email',
    completedConnections: 2,
    verifiedByCoordinator: true,
  },
  {
    id: 'DNR-DEMO-107',
    ownerId: 'demo-donor-107',
    displayName: 'Vikram D.',
    fullName: 'Vikram Desai',
    age: 34,
    bloodGroup: 'B-',
    address: 'Road No. 36, Jubilee Hills, Hyderabad, Telangana 500033',
    district: 'Jubilee Hills',
    city: 'Hyderabad',
    state: 'Telangana',
    mobile: '+91 98480 11207',
    email: 'vikram.desai@donorloop.example',
    availability: 'Available',
    preferredContact: 'Phone Call',
    completedConnections: 1,
    verifiedByCoordinator: true,
  },
  {
    id: 'DNR-DEMO-108',
    ownerId: 'demo-donor-108',
    displayName: 'Meera I.',
    fullName: 'Meera Iyer',
    age: 30,
    bloodGroup: 'AB+',
    address: 'Lattice Bridge Road, Adyar, Chennai, Tamil Nadu 600020',
    district: 'Adyar',
    city: 'Chennai',
    state: 'Tamil Nadu',
    mobile: '+91 98480 11208',
    email: 'meera.iyer@donorloop.example',
    availability: 'Available',
    preferredContact: 'Email',
    completedConnections: 4,
    verifiedByCoordinator: true,
  },
  {
    id: 'DNR-DEMO-109',
    ownerId: 'demo-donor-109',
    displayName: 'Kabir V.',
    fullName: 'Kabir Verma',
    age: 32,
    bloodGroup: 'AB-',
    address: 'Cyber Towers Road, HITEC City, Hyderabad, Telangana 500081',
    district: 'HITEC City',
    city: 'Hyderabad',
    state: 'Telangana',
    mobile: '+91 98480 11209',
    email: 'kabir.verma@donorloop.example',
    availability: 'Temporarily Unavailable',
    preferredContact: 'SMS',
    completedConnections: 2,
    verifiedByCoordinator: true,
  },
  {
    id: 'DNR-DEMO-110',
    ownerId: 'demo-donor-110',
    displayName: 'Neha K.',
    fullName: 'Neha Kapoor',
    age: 25,
    bloodGroup: 'O+',
    address: 'Financial District Road, Gachibowli, Hyderabad, Telangana 500032',
    district: 'Gachibowli',
    city: 'Hyderabad',
    state: 'Telangana',
    mobile: '+91 98480 11210',
    email: 'neha.kapoor@donorloop.example',
    availability: 'Available',
    preferredContact: 'WhatsApp',
    completedConnections: 6,
    verifiedByCoordinator: true,
  },
  {
    id: 'DNR-DEMO-111',
    ownerId: 'demo-donor-111',
    displayName: 'Siddharth B.',
    fullName: 'Siddharth Bose',
    age: 33,
    bloodGroup: 'O+',
    address: 'Banjara Hills Road No. 1, Panjagutta, Hyderabad, Telangana 500082',
    district: 'Panjagutta',
    city: 'Hyderabad',
    state: 'Telangana',
    mobile: '+91 98480 11211',
    email: 'siddharth.bose@donorloop.example',
    availability: 'Available',
    preferredContact: 'Phone Call',
    completedConnections: 3,
    verifiedByCoordinator: true,
  },
  {
    id: 'DNR-DEMO-112',
    ownerId: 'demo-donor-112',
    displayName: 'Divya K.',
    fullName: 'Divya Krishnan',
    age: 27,
    bloodGroup: 'O-',
    address: 'North Usman Road, T. Nagar, Chennai, Tamil Nadu 600017',
    district: 'T. Nagar',
    city: 'Chennai',
    state: 'Tamil Nadu',
    mobile: '+91 98480 11212',
    email: 'divya.krishnan@donorloop.example',
    availability: 'Available',
    preferredContact: 'WhatsApp',
    completedConnections: 5,
    verifiedByCoordinator: true,
  },
];

export const PREDEFINED_REQUESTS: PredefinedRequestRecord[] = [
  {
    id: 'REQ-DEMO-201',
    requesterId: 'demo-req-201',
    requesterName: 'Rahul Verma',
    patientReferenceName: 'Patient Ref #H-402 (A+ Surgical Support)',
    bloodGroup: 'A+',
    unitsRequired: 2,
    hospitalName: 'Apollo Hospitals Jubilee Hills',
    hospitalLocation: 'Road No. 72, Film Nagar, Jubilee Hills, Hyderabad, Telangana 500033',
    hospitalCity: 'Hyderabad',
    hospitalState: 'Telangana',
    requiredDateOffsetDays: 1,
    description:
      'Coordinating three potential A+ donors for a planned cardiac procedure at the licensed hospital blood centre.',
    requesterContactPhone: '+91 90001 44101',
    requesterContactEmail: 'rahul.verma@donorloop.example',
    urgency: 'Emergency',
    status: 'Matched',
    responseCount: 3,
    acceptedCount: 3,
  },
  {
    id: 'REQ-DEMO-202',
    requesterId: 'demo-req-202',
    requesterName: 'Sunita Rao',
    patientReferenceName: 'Patient Ref #H-518 (O- Backup)',
    bloodGroup: 'O-',
    unitsRequired: 2,
    hospitalName: 'Yashoda Hospitals Somajiguda',
    hospitalLocation: 'Raj Bhavan Road, Somajiguda, Hyderabad, Telangana 500082',
    hospitalCity: 'Hyderabad',
    hospitalState: 'Telangana',
    requiredDateOffsetDays: 1,
    description:
      'Urgent standby coordination requested for trauma ward blood bank screening desk.',
    requesterContactPhone: '+91 90001 44102',
    requesterContactEmail: 'sunita.rao@donorloop.example',
    urgency: 'Emergency',
    status: 'Pending',
    responseCount: 1,
    acceptedCount: 0,
  },
  {
    id: 'REQ-DEMO-203',
    requesterId: 'demo-req-203',
    requesterName: 'Harish Gupta',
    patientReferenceName: 'Patient Ref #B-118 (B+ Oncology)',
    bloodGroup: 'B+',
    unitsRequired: 1,
    hospitalName: 'Manipal Hospital Old Airport Road',
    hospitalLocation: '98 HAL Old Airport Road, Kodihalli, Bengaluru, Karnataka 560017',
    hospitalCity: 'Bengaluru',
    hospitalState: 'Karnataka',
    requiredDateOffsetDays: 2,
    description:
      'Coordinating donor arrival window between 10:00 AM and 3:00 PM at Tower A Blood Centre.',
    requesterContactPhone: '+91 90001 44103',
    requesterContactEmail: 'harish.gupta@donorloop.example',
    urgency: 'Urgent',
    status: 'In Progress',
    responseCount: 2,
    acceptedCount: 1,
  },
  {
    id: 'REQ-DEMO-204',
    requesterId: 'demo-req-204',
    requesterName: 'Lakshmi Narayanan',
    patientReferenceName: 'Patient Ref #C-881 (AB+ Support)',
    bloodGroup: 'AB+',
    unitsRequired: 1,
    hospitalName: 'Apollo Main Hospital Greams Road',
    hospitalLocation: '21 Greams Lane, Off Greams Road, Chennai, Tamil Nadu 600006',
    hospitalCity: 'Chennai',
    hospitalState: 'Tamil Nadu',
    requiredDateOffsetDays: 3,
    description:
      'Scheduled support coordination. On-site blood bank staff perform all compatibility testing.',
    requesterContactPhone: '+91 90001 44104',
    requesterContactEmail: 'lakshmi.n@donorloop.example',
    urgency: 'Normal',
    status: 'Pending',
    responseCount: 1,
    acceptedCount: 0,
  },
  {
    id: 'REQ-DEMO-205',
    requesterId: 'demo-req-205',
    requesterName: 'Pooja Joshi',
    patientReferenceName: 'Patient Ref #P-204 (A- Planned)',
    bloodGroup: 'A-',
    unitsRequired: 1,
    hospitalName: 'Sahyadri Super Speciality Hospital Deccan',
    hospitalLocation: 'Plot 30-C, Erandwane, Karve Road, Pune, Maharashtra 411004',
    hospitalCity: 'Pune',
    hospitalState: 'Maharashtra',
    requiredDateOffsetDays: 2,
    description:
      'Coordinating an A- donor visit for morning screening at Deccan blood bank counter.',
    requesterContactPhone: '+91 90001 44105',
    requesterContactEmail: 'pooja.joshi@donorloop.example',
    urgency: 'Urgent',
    status: 'Matched',
    responseCount: 1,
    acceptedCount: 1,
  },
  {
    id: 'REQ-DEMO-206',
    requesterId: 'demo-req-206',
    requesterName: 'Manoj Kumar',
    patientReferenceName: 'Patient Ref #H-712 (O+ Replacement)',
    bloodGroup: 'O+',
    unitsRequired: 2,
    hospitalName: 'KIMS Hospitals Kondapur',
    hospitalLocation: '1-112/86, Survey No. 55/EE, Kondapur, Hyderabad, Telangana 500084',
    hospitalCity: 'Hyderabad',
    hospitalState: 'Telangana',
    requiredDateOffsetDays: 4,
    description:
      'Replacement unit coordination for post-operative care. Contact requester via encrypted chat before visiting.',
    requesterContactPhone: '+91 90001 44106',
    requesterContactEmail: 'manoj.kumar@donorloop.example',
    urgency: 'Normal',
    status: 'Pending',
    responseCount: 2,
    acceptedCount: 1,
  },
];

function futureDateIso(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

export function getPredefinedPublicDonors(): PublicDonor[] {
  const nowIso = new Date().toISOString();
  return PREDEFINED_DONORS.map((d) => ({
    id: d.id,
    ownerId: d.ownerId,
    displayName: d.fullName,
    bloodGroup: d.bloodGroup,
    city: d.city,
    district: d.district,
    state: d.state,
    availability: d.availability,
    preferredContact: d.preferredContact,
    verifiedByCoordinator: d.verifiedByCoordinator,
    completedConnections: d.completedConnections,
    lastUpdatedAt: nowIso,
    isDemo: true,
    address: d.address,
    mobile: d.mobile,
    email: d.email,
  }));
}

export function getPredefinedBloodRequests(): BloodRequestItem[] {
  const nowIso = new Date().toISOString();
  return PREDEFINED_REQUESTS.map((r) => ({
    id: r.id,
    requesterId: r.requesterId,
    requesterName: r.requesterName,
    patientReferenceName: r.patientReferenceName,
    bloodGroup: r.bloodGroup,
    unitsRequired: r.unitsRequired,
    hospitalName: r.hospitalName,
    hospitalCity: r.hospitalCity,
    hospitalLocation: r.hospitalLocation,
    requiredDate: futureDateIso(r.requiredDateOffsetDays),
    description: r.description,
    requesterContactPhone: r.requesterContactPhone,
    requesterContactEmail: r.requesterContactEmail,
    urgency: r.urgency,
    status: r.status,
    responseCount: r.responseCount,
    acceptedCount: r.acceptedCount,
    createdAt: nowIso,
    updatedAt: nowIso,
    isDemo: true,
  }));
}
