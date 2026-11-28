export interface Album {
  id: number;
  patientId: number;
  createdAt: string;
  photoCount: number;
}

export interface AlbumRow {
  id: number;
  patient_id: number;
  created_at: string;
  photo_count?: number;
}
