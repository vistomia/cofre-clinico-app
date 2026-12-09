export { DATABASE_NAME, getDatabase, initializeDatabase } from './database';
export {
  DuplicateMedicalRecordError,
  isDuplicateMedicalRecordError,
} from './errors';
export { MIGRATIONS, runMigrations, type Migration } from './migrations';
export {
  createAlbumRepository,
  type AlbumRepository,
} from './repositories/album-repository';
export {
  createPatientRepository,
  mapRowToPatient,
  type PatientRepository,
} from './repositories/patient-repository';
export {
  createPhotoAnnotationRepository,
  type PhotoAnnotationRepository,
} from './repositories/photo-annotation-repository';
export {
  createPhotoRepository,
  type PhotoRepository,
} from './repositories/photo-repository';
export { createTrashRepository, type TrashRepository } from './repositories/trash-repository';
export type { Album } from './types/album';
export type {
  CreatePatientInput,
  NewLesionInput,
  Patient,
  PatientSortOrder,
  UpdatePatientInput,
} from './types/patient';
export type { PatientHistoryPhoto, Photo } from './types/photo';
export type { TrashItem, TrashItemType } from './types/trash';
export type {
  CreatePhotoAnnotationInput,
  PhotoAnnotation,
  UpdatePhotoAnnotationInput,
} from './types/photo-annotation';
