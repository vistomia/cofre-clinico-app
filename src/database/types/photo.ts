export interface Photo {
  id: number;
  albumId: number;
  uri: string;
  description: string | null;
  woundSize: string | null;
  width: number | null;
  height: number | null;
  fileSize: number | null;
  cameraInfo: string | null;
  createdAt: string;
}

export interface PhotoRow {
  id: number;
  album_id: number;
  uri: string;
  description: string | null;
  wound_size: string | null;
  width: number | null;
  height: number | null;
  file_size: number | null;
  camera_info: string | null;
  created_at: string;
}

export interface CreatePhotoMetadata {
  description?: string | null;
  woundSize?: string | null;
  width?: number | null;
  height?: number | null;
  fileSize?: number | null;
  cameraInfo?: string | null;
}

export interface UpdatePhotoDetailsInput {
  description?: string | null;
  woundSize?: string | null;
}
