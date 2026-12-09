/**
 * Regras puras do histórico de fotos de um paciente: datas e agrupamento por dia.
 */

export type HistoryOrder = 'oldest_first' | 'newest_first';

export interface DatedPhoto {
  id: number;
  createdAt: string;
}

export interface PhotoDaySection<T extends DatedPhoto> {
  /** Dia local no formato aaaa-mm-dd. */
  key: string;
  label: string;
  /** Dias decorridos desde a primeira foto do histórico exibido (0 no primeiro dia). */
  daysFromFirst: number;
  photos: T[];
}

/** O SQLite grava `datetime('now')` em UTC como "aaaa-mm-dd hh:mm:ss". */
export function parseSqliteDate(value: string): Date {
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? new Date(0) : parsed;
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function localDayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function diffInDays(later: Date, earlier: Date): number {
  // Math.round absorve a hora a mais/a menos do horário de verão.
  return Math.round((startOfLocalDay(later).getTime() - startOfLocalDay(earlier).getTime()) / 86_400_000);
}

export function formatDayLabel(date: Date, now: Date = new Date()): string {
  const diff = diffInDays(now, date);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Ontem';

  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatDaysFromFirst(days: number): string {
  if (days === 0) return 'Primeiro registro';
  return days === 1 ? '1 dia depois' : `${days} dias depois`;
}

/**
 * Ordena por data de captura (desempate pelo id, que cresce na ordem de
 * inserção) e agrupa por dia local.
 */
export function groupPhotosByDay<T extends DatedPhoto>(
  photos: T[],
  order: HistoryOrder = 'oldest_first',
  now: Date = new Date()
): PhotoDaySection<T>[] {
  if (photos.length === 0) return [];

  const ascending = [...photos].sort(
    (a, b) =>
      parseSqliteDate(a.createdAt).getTime() - parseSqliteDate(b.createdAt).getTime() ||
      a.id - b.id
  );
  const firstDay = parseSqliteDate(ascending[0].createdAt);

  const sections: PhotoDaySection<T>[] = [];
  for (const photo of ascending) {
    const date = parseSqliteDate(photo.createdAt);
    const key = localDayKey(date);
    const last = sections[sections.length - 1];

    if (last && last.key === key) {
      last.photos.push(photo);
    } else {
      sections.push({
        key,
        label: formatDayLabel(date, now),
        daysFromFirst: diffInDays(date, firstDay),
        photos: [photo],
      });
    }
  }

  if (order === 'newest_first') {
    sections.reverse();
    for (const section of sections) section.photos.reverse();
  }

  return sections;
}
