import type { BloodGroup } from './types.ts';

export const BLOOD_GROUPS: BloodGroup[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

/**
 * Standard red blood cell (RBC) compatibility reference used ONLY for
 * initial coordination discovery. Final compatibility testing and
 * transfusion decisions must always be confirmed by qualified healthcare
 * professionals and licensed blood banks.
 */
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

export function getCompatibleRecipientGroups(donorGroup: BloodGroup): BloodGroup[] {
  return BLOOD_GROUPS.filter((needed) => canDonorSupportRecipient(donorGroup, needed));
}
