/**
 * Regras puras (sem dependência de React ou do banco) para identificação de
 * pacientes: ID (prontuário), idade, data de nascimento e busca.
 */

export const MAX_PATIENT_AGE = 130;
export const MAX_MEDICAL_RECORD_LENGTH = 32;
export const MAX_LESIONS_PER_REGISTRATION = 10;

const MIN_BIRTH_YEAR = 1890;

// ---------------------------------------------------------------------------
// ID (prontuário)
// ---------------------------------------------------------------------------

export function normalizeMedicalRecord(value: string): string {
  return value.trim();
}

/** Chave usada para comparar IDs: sem espaços nas pontas e sem diferenciar maiúsculas. */
export function medicalRecordKey(value: string): string {
  return normalizeMedicalRecord(value).toLowerCase();
}

// ---------------------------------------------------------------------------
// Data de nascimento (dd/mm/aaaa)
// ---------------------------------------------------------------------------

export function formatBirthDateInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);

  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** Converte "dd/mm/aaaa" em Date local. Retorna null se não for uma data real. */
export function parseBirthDate(value: string | null | undefined): Date | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((value ?? '').trim());
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (year < MIN_BIRTH_YEAR) return null;

  const date = new Date(year, month - 1, day);
  const isRealDate =
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;

  return isRealDate ? date : null;
}

export function calculateAge(birthDate: Date, today: Date = new Date()): number {
  let age = today.getFullYear() - birthDate.getFullYear();
  const hadBirthdayThisYear =
    today.getMonth() > birthDate.getMonth() ||
    (today.getMonth() === birthDate.getMonth() && today.getDate() >= birthDate.getDate());

  if (!hadBirthdayThisYear) age -= 1;
  return age;
}

export type BirthDateIssue = 'incomplete' | 'invalid' | 'future' | 'too_old';

/** Retorna o problema da data digitada, ou null se estiver vazia ou válida. */
export function getBirthDateIssue(
  value: string,
  today: Date = new Date()
): BirthDateIssue | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length < 10) return 'incomplete';

  const parsed = parseBirthDate(trimmed);
  if (!parsed) return 'invalid';
  if (parsed.getTime() > today.getTime()) return 'future';
  if (calculateAge(parsed, today) > MAX_PATIENT_AGE) return 'too_old';
  return null;
}

// ---------------------------------------------------------------------------
// Idade
// ---------------------------------------------------------------------------

/** Aceita apenas inteiros de 0 a MAX_PATIENT_AGE. Retorna null para vazio/inválido. */
export function parseAgeInput(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d{1,3}$/.test(trimmed)) return null;

  const age = Number(trimmed);
  return age >= 0 && age <= MAX_PATIENT_AGE ? age : null;
}

export function isValidAge(value: number | null | undefined): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_PATIENT_AGE
  );
}

/**
 * Idade atual do paciente. Se houver data de nascimento válida ela prevalece
 * (mantém a idade sempre atualizada); senão usa a idade informada no cadastro.
 */
export function getPatientAge(
  patient: { dob: string | null; age: number | null },
  today: Date = new Date()
): number | null {
  const birthDate = parseBirthDate(patient.dob);
  if (birthDate && getBirthDateIssue(patient.dob ?? '', today) === null) {
    return calculateAge(birthDate, today);
  }

  return isValidAge(patient.age) ? patient.age : null;
}

export function formatAge(age: number | null): string {
  if (age === null) return '';
  if (age === 0) return 'menos de 1 ano';
  return age === 1 ? '1 ano' : `${age} anos`;
}

// ---------------------------------------------------------------------------
// Busca rápida
// ---------------------------------------------------------------------------

/** Minúsculas e sem acentos, para que "joao" encontre "João". */
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export interface SearchablePatient {
  name: string;
  medicalRecord: string;
  lesionNames: string[];
}

export interface PatientSearchHit<T extends SearchablePatient> {
  patient: T;
  /** Nome da lesão que casou com a busca, quando o paciente foi achado por ela. */
  matchedLesion: string | null;
}

// Quanto menor, mais relevante.
const RANK_EXACT_RECORD = 0;
const RANK_RECORD_PREFIX = 1;
const RANK_NAME_WORD_PREFIX = 2;
const RANK_NAME_CONTAINS = 3;
const RANK_RECORD_CONTAINS = 4;
const RANK_LESION = 5;

function rankToken(
  token: string,
  record: string,
  name: string,
  lesions: string[]
): number | null {
  if (record === token) return RANK_EXACT_RECORD;
  if (record.startsWith(token)) return RANK_RECORD_PREFIX;
  if (name.split(/\s+/).some((word) => word.startsWith(token))) return RANK_NAME_WORD_PREFIX;
  if (name.includes(token)) return RANK_NAME_CONTAINS;
  if (record.includes(token)) return RANK_RECORD_CONTAINS;
  if (lesions.some((lesion) => lesion.includes(token))) return RANK_LESION;
  return null;
}

/**
 * Busca por nome, ID e nome das lesões, sem diferenciar acentos/maiúsculas.
 * Cada palavra digitada precisa casar com algum campo ("maria sacral" acha a
 * Maria que tem uma lesão sacral). Resultados ordenados por relevância e,
 * em empate, por nome.
 */
export function searchPatients<T extends SearchablePatient>(
  patients: T[],
  query: string
): PatientSearchHit<T>[] {
  const tokens = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return patients.map((patient) => ({ patient, matchedLesion: null }));
  }

  const scored: { hit: PatientSearchHit<T>; rank: number; nameKey: string }[] = [];

  for (const patient of patients) {
    const name = normalizeSearchText(patient.name);
    const record = normalizeSearchText(patient.medicalRecord);
    const lesions = patient.lesionNames.map(normalizeSearchText);

    let worstRank = -1;
    let allTokensMatched = true;
    for (const token of tokens) {
      const rank = rankToken(token, record, name, lesions);
      if (rank === null) {
        allTokensMatched = false;
        break;
      }
      worstRank = Math.max(worstRank, rank);
    }
    if (!allTokensMatched) continue;

    // Só destaca a lesão quando ela foi necessária para o paciente aparecer.
    let matchedLesion: string | null = null;
    if (worstRank === RANK_LESION) {
      const lesionToken = tokens.find((token) => rankToken(token, record, name, []) === null);
      const index = lesions.findIndex((lesion) => lesion.includes(lesionToken ?? tokens[0]));
      matchedLesion = index >= 0 ? patient.lesionNames[index] : null;
    }

    scored.push({ hit: { patient, matchedLesion }, rank: worstRank, nameKey: name });
  }

  scored.sort((a, b) => a.rank - b.rank || a.nameKey.localeCompare(b.nameKey));
  return scored.map((entry) => entry.hit);
}
