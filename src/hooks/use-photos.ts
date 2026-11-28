import { useMemo } from 'react';
import { useSQLiteContext } from 'expo-sqlite';

import { createPhotoRepository } from '@/database';

export function usePhotoRepository() {
  const db = useSQLiteContext();
  return useMemo(() => createPhotoRepository(db), [db]);
}
