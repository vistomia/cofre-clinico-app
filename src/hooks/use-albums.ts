import { useMemo } from 'react';
import { useSQLiteContext } from 'expo-sqlite';

import { createAlbumRepository } from '@/database';

export function useAlbumRepository() {
  const db = useSQLiteContext();
  return useMemo(() => createAlbumRepository(db), [db]);
}
