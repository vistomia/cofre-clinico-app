export interface Patient {
  id: number;
  name: string;
  /** ID único do paciente (prontuário). Não se repete entre pacientes ativos. */
  medicalRecord: string;
  /** Idade informada no cadastro. Com `dob` válida, use `getPatientAge` para a idade atual. */
  age: number | null;
  phone: string | null;
  dob: string | null;
  sector: string | null;
  diagnosis: string | null;
  notes: string | null;
  avatarUri: string | null;
  consent: boolean;
  isFavorite: boolean;
  /** Quantidade de lesões (álbuns ativos) vinculadas ao paciente. */
  lesionCount: number;
  lesionNames: string[];
  createdAt: string;
  updatedAt: string;
  lastActivityAt: string;
}

/** Lesão informada já no cadastro; vira um álbum vinculado ao paciente. */
export interface NewLesionInput {
  name: string;
  description?: string | null;
}

export interface CreatePatientInput {
  name: string;
  medicalRecord: string;
  age?: number | null;
  phone?: string | null;
  dob?: string | null;
  sector?: string | null;
  diagnosis?: string | null;
  notes?: string | null;
  avatarUri?: string | null;
  consent: boolean;
  isFavorite?: boolean;
  /** Criadas na mesma transação do paciente: ou grava tudo, ou nada. */
  lesions?: NewLesionInput[];
}

export type UpdatePatientInput = Partial<Omit<CreatePatientInput, 'lesions'>>;

export interface PatientRow {
  id: number;
  name: string;
  medical_record: string;
  age?: number | null;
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
  lesion_count?: number | null;
  /** Nomes das lesões separados por LESION_NAME_SEPARATOR. */
  lesion_names?: string | null;
}

export type PatientSortOrder = 'name' | 'recent';
