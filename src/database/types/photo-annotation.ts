export interface PhotoAnnotation {
  id: number;
  photoId: number;
  name: string;
  measurement: string;
  /** Coordenada horizontal normalizada [0..1] relativa à área real da imagem. */
  x: number;
  /** Coordenada vertical normalizada [0..1] relativa à área real da imagem. */
  y: number;
  createdAt: string;
  updatedAt: string;
}

export interface PhotoAnnotationRow {
  id: number;
  photo_id: number;
  name: string;
  measurement: string;
  x: number;
  y: number;
  created_at: string;
  updated_at: string;
}

export interface CreatePhotoAnnotationInput {
  photoId: number;
  name: string;
  measurement: string;
  x: number;
  y: number;
}

export interface UpdatePhotoAnnotationInput {
  name: string;
  measurement: string;
  x?: number;
  y?: number;
}
