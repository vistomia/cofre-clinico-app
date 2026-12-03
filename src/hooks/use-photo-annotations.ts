import { useMemo } from 'react';
import { useSQLiteContext } from 'expo-sqlite';

import { createPhotoAnnotationRepository } from '@/database';

export function usePhotoAnnotationRepository() {
  const db = useSQLiteContext();
  return useMemo(() => createPhotoAnnotationRepository(db), [db]);
}
