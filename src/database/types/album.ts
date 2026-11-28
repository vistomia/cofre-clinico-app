export interface Album {
  id: number;
  patientId: number;
  name: string;
  createdAt: string;
  photoCount: number;
}

export interface AlbumRow {
  id: number;
  patient_id: number;
  name: string;
  created_at: string;
  photo_count?: number;
}
