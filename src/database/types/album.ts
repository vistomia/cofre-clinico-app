export interface Album {
  id: number;
  patientId: number;
  name: string;
  description: string | null;
  anatomicalSite: string | null;
  laterality: LesionLaterality;
  status: LesionStatus;
  createdAt: string;
  photoCount: number;
}

export type LesionLaterality = 'unspecified' | 'left' | 'right' | 'bilateral' | 'not_applicable';

export type LesionStatus = 'monitoring' | 'healed' | 'closed';

export interface LesionDetailsInput {
  anatomicalSite?: string | null;
  laterality?: LesionLaterality;
  status?: LesionStatus;
}

export interface UpdateAlbumInput extends LesionDetailsInput {
  name?: string;
  description?: string | null;
}

export interface AlbumRow {
  id: number;
  patient_id: number;
  name: string;
  description: string | null;
  anatomical_site: string | null;
  laterality: LesionLaterality | null;
  status: LesionStatus | null;
  created_at: string;
  photo_count?: number;
}

export function getLesionLateralityLabel(laterality: LesionLaterality): string {
  switch (laterality) {
    case 'left':
      return 'Esquerda';
    case 'right':
      return 'Direita';
    case 'bilateral':
      return 'Bilateral';
    case 'not_applicable':
      return 'Não se aplica';
    default:
      return 'Não informada';
  }
}

export function getLesionStatusLabel(status: LesionStatus): string {
  switch (status) {
    case 'healed':
      return 'Cicatrizada';
    case 'closed':
      return 'Encerrada';
    default:
      return 'Em acompanhamento';
  }
}
