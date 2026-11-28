export interface Album {
  id: number;
  patientId: number;
  name: string;
  description: string | null;
  createdAt: string;
  photoCount: number;
}

export interface UpdateAlbumInput {
  name?: string;
  description?: string | null;
}

export interface AlbumRow {
  id: number;
  patient_id: number;
  name: string;
  description: string | null;
  created_at: string;
  photo_count?: number;
}
