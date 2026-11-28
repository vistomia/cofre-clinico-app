export { DATABASE_NAME, getDatabase, initializeDatabase } from './database';
export { MIGRATIONS, runMigrations, type Migration } from './migrations';
export {
  createAlbumRepository,
  type AlbumRepository,
} from './repositories/album-repository';
export {
  createPatientRepository,
  type PatientRepository,
} from './repositories/patient-repository';
export {
  createPhotoRepository,
  type PhotoRepository,
} from './repositories/photo-repository';
export type { Album } from './types/album';
export type {
  CreatePatientInput,
  Patient,
  UpdatePatientInput,
} from './types/patient';
export type { Photo } from './types/photo';
