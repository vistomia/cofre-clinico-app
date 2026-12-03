export interface PhotoAnnotation {
  id: number;
  photoId: number;
  name: string;
  measurement: string;
  /** Coordenada horizontal normalizada [0..1] relativa à área real da imagem. */
  x: number;
  /** Coordenada vertical normalizada [0..1] relativa à área real da imagem. */
  y: number;
  /** Álbum vinculado opcional aberto ao tocar na marcação. */
  linkedAlbumId: number | null;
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
  linked_album_id?: number | null;
  created_at: string;
  updated_at: string;
}

export interface CreatePhotoAnnotationInput {
  photoId: number;
  name: string;
  measurement: string;
  x: number;
  y: number;
  linkedAlbumId?: number | null;
}

export interface UpdatePhotoAnnotationInput {
  name: string;
  measurement: string;
  x?: number;
  y?: number;
  linkedAlbumId?: number | null;
}
