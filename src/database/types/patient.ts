export interface Patient {
  id: number;
  name: string;
  medicalRecord: string;
  phone: string | null;
  dob: string | null;
  sector: string | null;
  diagnosis: string | null;
  notes: string | null;
  avatarUri: string | null;
  consent: boolean;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
  lastActivityAt: string;
}

export interface CreatePatientInput {
  name: string;
  medicalRecord: string;
  phone?: string | null;
  dob?: string | null;
  sector?: string | null;
  diagnosis?: string | null;
  notes?: string | null;
  avatarUri?: string | null;
  consent: boolean;
  isFavorite?: boolean;
}

export type UpdatePatientInput = Partial<CreatePatientInput>;

export interface PatientRow {
  id: number;
  name: string;
  medical_record: string;
  phone?: string | null;
  dob: string | null;
  sector: string | null;
  diagnosis: string | null;
  notes: string | null;
  avatar_uri: string | null;
  consent: number;
  is_favorite?: number;
  created_at: string;
  updated_at: string;
  last_activity_at?: string | null;
}

export type PatientSortOrder = 'name' | 'recent';
