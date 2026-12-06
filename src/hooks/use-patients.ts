import { useCallback, useMemo, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';

import {
  createPatientRepository,
  type CreatePatientInput,
  type Patient,
  type PatientSortOrder,
  type UpdatePatientInput,
} from '@/database';

export function usePatientRepository() {
  const db = useSQLiteContext();
  return useMemo(() => createPatientRepository(db), [db]);
}

export function usePatients() {
  const repository = usePatientRepository();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const loadPatients = useCallback(
    async (search?: string, sortOrder: PatientSortOrder = 'name') => {
      try {
        setLoading(true);
        setError(null);
        const data = await repository.list(search, sortOrder);
        setPatients(data);
      } catch (err) {
        const normalizedError =
          err instanceof Error ? err : new Error('Erro ao carregar pacientes.');
        setError(normalizedError);
        console.error('Erro ao carregar pacientes:', err);
      } finally {
        setLoading(false);
      }
    },
    [repository]
  );

  const createPatient = useCallback(
    async (input: CreatePatientInput) => {
      const created = await repository.create(input);
      setPatients((prev) =>
        [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
      );
      return created;
    },
    [repository]
  );

  const updatePatient = useCallback(
    async (id: number, input: UpdatePatientInput) => {
      const updated = await repository.update(id, input);
      if (updated) {
        setPatients((prev) =>
          prev
            .map((p) => (p.id === id ? updated : p))
            .sort((a, b) => a.name.localeCompare(b.name))
        );
      }
      return updated;
    },
    [repository]
  );

  const deletePatient = useCallback(
    async (id: number) => {
      await repository.delete(id);
      setPatients((prev) => prev.filter((p) => p.id !== id));
    },
    [repository]
  );

  return {
    patients,
    loading,
    error,
    loadPatients,
    createPatient,
    updatePatient,
    deletePatient,
    getPatientById: repository.findById,
  };
}
