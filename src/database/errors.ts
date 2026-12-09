/**
 * Lançado quando já existe outro paciente ativo com o mesmo ID (prontuário).
 * A unicidade é garantida pelo banco (índice único), então vale mesmo em
 * disputas entre telas.
 */
export class DuplicateMedicalRecordError extends Error {
  readonly medicalRecord: string;
  readonly existingPatientName: string | null;

  constructor(medicalRecord: string, existingPatientName: string | null = null) {
    super(
      existingPatientName
        ? `O ID ${medicalRecord} já está em uso pelo paciente ${existingPatientName}.`
        : `O ID ${medicalRecord} já está em uso por outro paciente.`
    );
    // Mantém `instanceof` confiável mesmo quando a classe é transpilada.
    Object.setPrototypeOf(this, DuplicateMedicalRecordError.prototype);
    this.name = 'DuplicateMedicalRecordError';
    this.medicalRecord = medicalRecord;
    this.existingPatientName = existingPatientName;
  }
}

export function isDuplicateMedicalRecordError(
  error: unknown
): error is DuplicateMedicalRecordError {
  return (
    error instanceof DuplicateMedicalRecordError ||
    (error instanceof Error && error.name === 'DuplicateMedicalRecordError')
  );
}

export function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Error && /UNIQUE constraint failed/i.test(error.message);
}
