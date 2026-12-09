import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { OutlinedTextField } from '@/components/ui/outlined-text-field';
import type { PatientIdentityForm } from '@/hooks/use-patient-identity-form';
import { useTheme } from '@/hooks/use-theme';
import { MAX_MEDICAL_RECORD_LENGTH, formatBirthDateInput } from '@/utils/patient-identity';

interface PatientIdentityFieldsProps {
  form: PatientIdentityForm;
  disabled?: boolean;
  /** Cor atrás do rótulo flutuante, quando o formulário não está sobre o fundo padrão. */
  surfaceBackgroundColor?: string;
  autoFocusField?: 'medicalRecord' | 'name';
}

/**
 * ID (prontuário) único, nome, idade e data de nascimento. Se a data de
 * nascimento for válida, a idade é calculada a partir dela e o campo trava.
 */
export function PatientIdentityFields({
  form,
  disabled = false,
  surfaceBackgroundColor,
  autoFocusField,
}: PatientIdentityFieldsProps) {
  const theme = useTheme();
  const { values, errors, recordStatus, suggestedRecord, derivedAge } = form;

  const showSuggestion =
    suggestedRecord !== null &&
    !disabled &&
    (values.medicalRecord.trim().length === 0 || recordStatus.state === 'taken') &&
    values.medicalRecord.trim() !== suggestedRecord;

  return (
    <View style={styles.container}>
      <View>
        <OutlinedTextField
          label="ID do paciente (prontuário)"
          required
          value={values.medicalRecord}
          onChangeText={form.setMedicalRecord}
          keyboardType="numeric"
          autoCorrect={false}
          maxLength={MAX_MEDICAL_RECORD_LENGTH}
          returnKeyType="next"
          editable={!disabled}
          autoFocus={autoFocusField === 'medicalRecord'}
          surfaceBackgroundColor={surfaceBackgroundColor}
          errorText={errors.medicalRecord}
          helperText="Identificador único. Não pode se repetir entre pacientes."
          accessibilityLabel="ID do paciente"
        />

        <View style={styles.statusRow}>
          {recordStatus.state === 'checking' && (
            <>
              <ActivityIndicator size="small" color={theme.textSecondary} />
              <ThemedText type="small" style={{ color: theme.textSecondary }}>
                Verificando ID…
              </ThemedText>
            </>
          )}
          {recordStatus.state === 'available' && (
            <>
              <AppIcon name="checkmark.circle" size={16} color={theme.primary} />
              <ThemedText type="small" style={{ color: theme.primary }}>
                ID disponível
              </ThemedText>
            </>
          )}
          {showSuggestion && (
            <Pressable
              onPress={() => form.setMedicalRecord(suggestedRecord ?? '')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Usar o próximo ID disponível, ${suggestedRecord}`}
              style={({ pressed }) => [styles.suggestion, pressed && styles.pressed]}
            >
              <AppIcon name="plus" size={14} color={theme.primary} />
              <ThemedText type="smallBold" style={{ color: theme.primary }}>
                Usar próximo ID: {suggestedRecord}
              </ThemedText>
            </Pressable>
          )}
        </View>
      </View>

      <OutlinedTextField
        label="Nome completo"
        required
        value={values.name}
        onChangeText={form.setName}
        autoCapitalize="words"
        returnKeyType="next"
        editable={!disabled}
        autoFocus={autoFocusField === 'name'}
        surfaceBackgroundColor={surfaceBackgroundColor}
      />

      <OutlinedTextField
        label="Idade (anos)"
        required={form.requireAge}
        value={derivedAge !== null ? String(derivedAge) : values.ageText}
        onChangeText={form.setAgeText}
        keyboardType="number-pad"
        maxLength={3}
        returnKeyType="next"
        editable={!disabled && derivedAge === null}
        surfaceBackgroundColor={surfaceBackgroundColor}
        errorText={errors.age}
        helperText={
          derivedAge !== null ? 'Calculada pela data de nascimento.' : undefined
        }
      />

      <OutlinedTextField
        label="Data de nascimento"
        leadingIcon="calendar"
        value={values.dob}
        onChangeText={(text) => form.setDob(formatBirthDateInput(text))}
        onBlur={form.touchDob}
        keyboardType="numeric"
        maxLength={10}
        returnKeyType="next"
        editable={!disabled}
        surfaceBackgroundColor={surfaceBackgroundColor}
        errorText={errors.dob}
        helperText="Opcional. Mantém a idade sempre atualizada."
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
    marginHorizontal: 14,
    minHeight: 20,
  },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pressed: {
    opacity: 0.6,
  },
});
