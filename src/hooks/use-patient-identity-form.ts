import { useCallback, useEffect, useState } from 'react';

import { usePatientRepository } from '@/hooks/use-patients';
import {
  calculateAge,
  getBirthDateIssue,
  medicalRecordKey,
  parseAgeInput,
  parseBirthDate,
  type BirthDateIssue,
} from '@/utils/patient-identity';

export interface PatientIdentityValues {
  medicalRecord: string;
  name: string;
  /** Idade digitada. Ignorada enquanto houver data de nascimento válida. */
  ageText: string;
  dob: string;
}

export type MedicalRecordStatus =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'available' }
  | { state: 'taken'; patientName: string };

export interface PatientIdentityFormOptions {
  /** Paciente sendo editado: o próprio ID dele não conta como duplicado. */
  excludePatientId?: number;
  /** Quando verdadeiro, o formulário só é válido com idade (digitada ou pela data de nascimento). */
  requireAge?: boolean;
  /** Oferece o próximo ID livre como sugestão (fluxos de cadastro). */
  suggestRecord?: boolean;
  initial?: Partial<PatientIdentityValues>;
}

export interface PatientIdentityErrors {
  medicalRecord?: string;
  age?: string;
  dob?: string;
}

const RECORD_CHECK_DELAY_MS = 250;

const EMPTY_VALUES: PatientIdentityValues = {
  medicalRecord: '',
  name: '',
  ageText: '',
  dob: '',
};

const DOB_MESSAGES: Record<BirthDateIssue, string> = {
  incomplete: 'Complete a data no formato dd/mm/aaaa.',
  invalid: 'Data inválida. Use o formato dd/mm/aaaa.',
  future: 'A data de nascimento não pode ser no futuro.',
  too_old: 'Data de nascimento inválida.',
};

interface RecordCheck {
  key: string;
  takenBy: string | null;
}

/**
 * Estado e regras do bloco "identificação" do paciente: ID (prontuário) único,
 * nome, idade e data de nascimento. Compartilhado pelo cadastro, pelo cadastro
 * rápido da câmera e pela edição, para as três telas validarem do mesmo jeito.
 *
 * A verificação de ID aqui é só feedback imediato; quem garante a unicidade é
 * o índice único do banco (ver repositório de pacientes).
 */
export function usePatientIdentityForm(options: PatientIdentityFormOptions = {}) {
  const { excludePatientId, requireAge = true, suggestRecord = false, initial } = options;
  const repository = usePatientRepository();

  const [values, setValues] = useState<PatientIdentityValues>({ ...EMPTY_VALUES, ...initial });
  const [dobTouched, setDobTouched] = useState(false);
  const [check, setCheck] = useState<RecordCheck | null>(null);
  const [suggestedRecord, setSuggestedRecord] = useState<string | null>(null);
  const [suggestionNonce, setSuggestionNonce] = useState(0);

  const recordKey = medicalRecordKey(values.medicalRecord);

  // Verifica se o ID já existe (com debounce, ignorando respostas atrasadas).
  useEffect(() => {
    if (!recordKey) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const existing = await repository.findByMedicalRecord(recordKey, excludePatientId);
        if (!cancelled) setCheck({ key: recordKey, takenBy: existing?.name ?? null });
      } catch {
        // Falha de leitura não deve travar o cadastro: o banco ainda barra duplicatas.
        if (!cancelled) setCheck({ key: recordKey, takenBy: null });
      }
    }, RECORD_CHECK_DELAY_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [excludePatientId, recordKey, repository]);

  // Próximo ID livre, para o botão de sugestão.
  useEffect(() => {
    if (!suggestRecord) return;

    let cancelled = false;
    repository
      .suggestNextMedicalRecord()
      .then((next) => {
        if (!cancelled) setSuggestedRecord(next);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [repository, suggestRecord, suggestionNonce]);

  const setField = useCallback(
    <K extends keyof PatientIdentityValues>(field: K, value: PatientIdentityValues[K]) => {
      setValues((current) => ({ ...current, [field]: value }));
    },
    []
  );

  const reset = useCallback((nextInitial?: Partial<PatientIdentityValues>) => {
    setValues({ ...EMPTY_VALUES, ...nextInitial });
    setDobTouched(false);
    setCheck(null);
    setSuggestionNonce((current) => current + 1);
  }, []);

  /** Marca o ID como ocupado quando o banco recusa a gravação (disputa entre telas). */
  const reportDuplicateRecord = useCallback((medicalRecord: string, patientName: string | null) => {
    setCheck({ key: medicalRecordKey(medicalRecord), takenBy: patientName ?? 'outro paciente' });
    setSuggestionNonce((current) => current + 1);
  }, []);

  const recordStatus: MedicalRecordStatus = !recordKey
    ? { state: 'idle' }
    : check?.key !== recordKey
      ? { state: 'checking' }
      : check.takenBy !== null
        ? { state: 'taken', patientName: check.takenBy }
        : { state: 'available' };

  const dobIssue = getBirthDateIssue(values.dob);
  const parsedDob = dobIssue === null ? parseBirthDate(values.dob) : null;
  const derivedAge = parsedDob ? calculateAge(parsedDob) : null;
  const manualAge = parseAgeInput(values.ageText);
  const age = derivedAge ?? manualAge;
  const hasInvalidAgeText =
    derivedAge === null && values.ageText.trim().length > 0 && manualAge === null;

  const errors: PatientIdentityErrors = {};
  if (recordStatus.state === 'taken') {
    errors.medicalRecord = `Este ID já pertence a ${recordStatus.patientName}. Use outro ID.`;
  }
  if (hasInvalidAgeText) {
    errors.age = 'Informe a idade em anos, de 0 a 130.';
  }
  if (dobIssue && (dobIssue !== 'incomplete' || dobTouched)) {
    errors.dob = DOB_MESSAGES[dobIssue];
  }

  const isValid =
    values.name.trim().length > 0 &&
    recordKey.length > 0 &&
    recordStatus.state !== 'taken' &&
    dobIssue === null &&
    !hasInvalidAgeText &&
    (!requireAge || age !== null);

  return {
    values,
    setMedicalRecord: (value: string) => setField('medicalRecord', value),
    setName: (value: string) => setField('name', value),
    setAgeText: (value: string) => setField('ageText', value.replace(/\D/g, '').slice(0, 3)),
    setDob: (value: string) => setField('dob', value),
    touchDob: () => setDobTouched(true),
    reset,
    reportDuplicateRecord,
    recordStatus,
    suggestedRecord,
    /** Idade calculada pela data de nascimento; quando existe, o campo de idade fica travado. */
    derivedAge,
    /** Idade final a gravar: da data de nascimento ou a digitada. */
    age,
    requireAge,
    errors,
    isValid,
  };
}

export type PatientIdentityForm = ReturnType<typeof usePatientIdentityForm>;
