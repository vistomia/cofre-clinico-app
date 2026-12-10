import type { SQLiteDatabase } from 'expo-sqlite';

const TUTORIAL_COMPLETED_KEY = 'tutorial_completed';

type TutorialCompletionListener = (completed: boolean) => void;

const listeners = new Set<TutorialCompletionListener>();

export function subscribeTutorialCompletion(listener: TutorialCompletionListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyTutorialCompletion(completed: boolean): void {
  for (const listener of listeners) {
    listener(completed);
  }
}

export async function hasCompletedTutorial(db: SQLiteDatabase): Promise<boolean> {
  try {
    const row = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM app_settings WHERE key = ?',
      [TUTORIAL_COMPLETED_KEY]
    );
    return row?.value === 'true';
  } catch (error) {
    console.error('Erro ao verificar status do tutorial:', error);
    return false;
  }
}

export async function markTutorialCompleted(db: SQLiteDatabase): Promise<void> {
  try {
    await db.runAsync(
      `INSERT INTO app_settings (key, value)
       VALUES (?, 'true')
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [TUTORIAL_COMPLETED_KEY]
    );
  } catch (error) {
    console.error('Erro ao salvar conclusão do tutorial:', error);
  } finally {
    notifyTutorialCompletion(true);
  }
}

export async function resetTutorialStatus(db: SQLiteDatabase): Promise<void> {
  try {
    await db.runAsync('DELETE FROM app_settings WHERE key = ?', [TUTORIAL_COMPLETED_KEY]);
  } catch (error) {
    console.error('Erro ao redefinir status do tutorial:', error);
  } finally {
    notifyTutorialCompletion(false);
  }
}
