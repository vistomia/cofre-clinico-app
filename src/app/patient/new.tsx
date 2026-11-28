import { useState } from 'react';
import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { usePatientRepository } from '@/hooks/use-patients';
import { useTheme } from '@/hooks/use-theme';

function formatBirthDate(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);

  if (digits.length <= 2) {
    return digits;
  }

  if (digits.length <= 4) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }

  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export default function NewPatientScreen() {
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  const patientRepository = usePatientRepository();

  // Estados do formulário
  const [name, setName] = useState('');
  const [medicalRecord, setMedicalRecord] = useState('');
  const [dob, setDob] = useState('');
  const [sector, setSector] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [notes, setNotes] = useState('');
  const [consent, setConsent] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Validação (Nome, Prontuário e Consentimento LGPD são obrigatórios)
  const isFormValid = 
    name.trim().length > 0 && 
    medicalRecord.trim().length > 0 && 
    consent === true;

  const handleSave = async () => {
    if (!isFormValid || isSaving) return;

    try {
      setIsSaving(true);
      await patientRepository.create({
        name,
        medicalRecord,
        dob,
        sector,
        diagnosis,
        notes,
        consent,
      });
      router.back();
    } catch (error) {
      console.error('Erro ao salvar paciente:', error);
      Alert.alert('Erro', 'Não foi possível salvar o paciente. Tente novamente.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ThemedView style={styles.screenWrapper}>
      <ScrollView
        style={[styles.scrollView, { backgroundColor: theme.background }]}
        contentContainerStyle={[
          styles.contentContainer, 
          { paddingTop: safeAreaInsets.top + Spacing.four, paddingBottom: safeAreaInsets.bottom + 120 }
        ]}
      >
        <ThemedView style={styles.header}>
          <ThemedText type="title">Novo Paciente</ThemedText>
        </ThemedView>

        {/* Avatar / Foto do Rosto */}
        <ThemedView style={styles.avatarSection}>
          <Pressable style={[styles.avatarCircle, { backgroundColor: theme.text ? `${theme.text}10` : '#fff' }]}>
            <SymbolView name="camera.fill" size={32} tintColor={theme.text ? `${theme.text}60` : '#8e8e93'} />
          </Pressable>
          <ThemedText style={styles.avatarLabel} type="default">Adicionar Foto</ThemedText>
        </ThemedView>

        <ThemedView style={styles.formContainer}>
          <ThemedView style={styles.inputGroup}>
            <ThemedText type="smallBold" style={styles.label}>
              Nome Completo <ThemedText style={styles.requiredAsterisk}>*</ThemedText>
            </ThemedText>
            <ThemedView style={[styles.inputWrapper, { backgroundColor: theme.text ? `${theme.text}10` : '#f2f2f7' }]}>
              <SymbolView name="person" size={20} tintColor={theme.text ? `${theme.text}60` : '#8e8e93'} />
              <TextInput
                style={[styles.input, { color: theme.text }]}
                placeholder="Ex: João da Silva"
                placeholderTextColor={theme.text ? `${theme.text}60` : '#8e8e93'}
                value={name}
                onChangeText={setName}
              />
            </ThemedView>
          </ThemedView>

          <ThemedView style={styles.row}>
            <ThemedView style={[styles.inputGroup, { flex: 1 }]}>
              <ThemedText type="smallBold" style={styles.label}>
                Prontuário <ThemedText style={styles.requiredAsterisk}>*</ThemedText>
              </ThemedText>
              <ThemedView style={[styles.inputWrapper, { backgroundColor: theme.text ? `${theme.text}10` : '#f2f2f7' }]}>
                <SymbolView name="doc.text" size={20} tintColor={theme.text ? `${theme.text}60` : '#8e8e93'} />
                <TextInput
                  style={[styles.input, { color: theme.text }]}
                  placeholder="Ex: 123456"
                  placeholderTextColor={theme.text ? `${theme.text}60` : '#8e8e93'}
                  value={medicalRecord}
                  onChangeText={setMedicalRecord}
                  keyboardType="numeric"
                />
              </ThemedView>
            </ThemedView>

            <ThemedView style={[styles.inputGroup, { flex: 1 }]}>
              <ThemedText type="smallBold" style={styles.label}>Data de Nasc.</ThemedText>
              <ThemedView style={[styles.inputWrapper, { backgroundColor: theme.text ? `${theme.text}10` : '#f2f2f7' }]}>
                <SymbolView name="calendar" size={20} tintColor={theme.text ? `${theme.text}60` : '#8e8e93'} />
                <TextInput
                  style={[styles.input, { color: theme.text }]}
                  placeholder="DD/MM/AAAA"
                  placeholderTextColor={theme.text ? `${theme.text}60` : '#8e8e93'}
                  value={dob}
                  onChangeText={(text) => setDob(formatBirthDate(text))}
                  keyboardType="numeric"
                  maxLength={10}
                />
              </ThemedView>
            </ThemedView>
          </ThemedView>
          <ThemedView style={styles.inputGroup}>
            <ThemedText type="smallBold" style={styles.label}>Setor / Leito</ThemedText>
            <ThemedView style={[styles.inputWrapper, { backgroundColor: theme.text ? `${theme.text}10` : '#f2f2f7' }]}>
              <SymbolView name="bed.double" size={20} tintColor={theme.text ? `${theme.text}60` : '#8e8e93'} />
              <TextInput
                style={[styles.input, { color: theme.text }]}
                placeholder="Ex: UTI 2 - Leito 04"
                placeholderTextColor={theme.text ? `${theme.text}60` : '#8e8e93'}
                value={sector}
                onChangeText={setSector}
              />
            </ThemedView>
          </ThemedView>

          <ThemedView style={styles.inputGroup}>
            <ThemedText type="smallBold" style={styles.label}>Diagnóstico Principal</ThemedText>
            <ThemedView style={[styles.inputWrapper, { backgroundColor: theme.text ? `${theme.text}10` : '#f2f2f7' }]}>
              <SymbolView name="cross.case" size={20} tintColor={theme.text ? `${theme.text}60` : '#8e8e93'} />
              <TextInput
                style={[styles.input, { color: theme.text }]}
                placeholder="Ex: Pé Diabético"
                placeholderTextColor={theme.text ? `${theme.text}60` : '#8e8e93'}
                value={diagnosis}
                onChangeText={setDiagnosis}
              />
            </ThemedView>
          </ThemedView>

          <ThemedView style={styles.inputGroup}>
            <ThemedText type="smallBold" style={styles.label}>Observações Iniciais</ThemedText>
            <ThemedView style={[styles.inputAreaWrapper, { backgroundColor: theme.text ? `${theme.text}10` : '#f2f2f7' }]}>
              <TextInput
                style={[styles.textArea, { color: theme.text }]}
                placeholder="Comorbidades, alergias, restrições..."
                placeholderTextColor={theme.text ? `${theme.text}60` : '#8e8e93'}
                value={notes}
                onChangeText={setNotes}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
              />
            </ThemedView>
          </ThemedView>

          {/* TERMO DE CONSENTIMENTO (LGPD) */}
          <Pressable 
            style={[styles.consentBox, { backgroundColor: consent ? '#0a7ea415' : (theme.text ? `${theme.text}05` : '#f9f9f9'), borderColor: consent ? '#0a7ea4' : (theme.text ? `${theme.text}20` : '#e5e5ea') }]}
            onPress={() => setConsent(!consent)}
          >
            <SymbolView 
              name={consent ? "checkmark.square.fill" : "square"} 
              size={24} 
              tintColor={consent ? "#0a7ea4" : (theme.text ? `${theme.text}60` : '#8e8e93')} 
            />
            <ThemedText style={styles.consentText}>
              Confirmo que o paciente (ou responsável) foi informado e consentiu com o registro fotográfico de suas lesões exclusivamente para acompanhamento clínico. <ThemedText style={styles.requiredAsterisk}>*</ThemedText>
            </ThemedText>
          </Pressable>

        </ThemedView>
      </ScrollView>

      {/* Botão Flutuante de Salvar */}
      <Pressable 
        onPress={handleSave}
        disabled={!isFormValid || isSaving}
        style={({ pressed }) => [
          styles.saveButton,
          { bottom: safeAreaInsets.bottom + Spacing.four },
          { backgroundColor: isFormValid && !isSaving ? '#0a7ea4' : (theme.text ? `${theme.text}30` : '#d1d1d6') },
          pressed && isFormValid && !isSaving && styles.saveButtonPressed
        ]}
      >
        <SymbolView name="checkmark" size={24} tintColor="#ffffff" />
        <ThemedText style={styles.saveButtonText}>
          {isSaving ? 'Salvando...' : 'Salvar Paciente'}
        </ThemedText>
      </Pressable>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screenWrapper: { flex: 1 },
  scrollView: { flex: 1 },
  contentContainer: { paddingHorizontal: Spacing.four },
  header: { marginBottom: Spacing.two },
  
  // Avatar
  avatarSection: { alignItems: 'center', marginBottom: Spacing.six, gap: Spacing.two },
  avatarCircle: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center' },
  avatarLabel: { fontSize: 14, opacity: 0.7 },

  formContainer: { gap: Spacing.four },
  sectionTitle: { fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.5 },
  row: { flexDirection: 'row', gap: Spacing.three },
  
  inputGroup: { gap: Spacing.two },
  label: { fontSize: 15, opacity: 0.9, marginLeft: 4 },
  requiredAsterisk: { color: '#ef4444' },
  
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Platform.OS === 'ios' ? 12 : 8,
    gap: Spacing.three,
  },
  input: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 0,
  },
  
  inputAreaWrapper: {
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  textArea: {
    fontSize: 16,
    minHeight: 80,
  },

  // Consentimento
  consentBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: Spacing.four,
    borderRadius: Spacing.three,
    borderWidth: 1,
    gap: Spacing.three,
    marginTop: Spacing.two,
  },
  consentText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    opacity: 0.9,
  },
  
  saveButton: {
    position: 'absolute',
    left: Spacing.four,
    right: Spacing.four,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.four,
    paddingVertical: Spacing.four,
    gap: Spacing.two,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 4.65 },
      android: { elevation: 6 },
    }),
  },
  saveButtonPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.9,
  },
  saveButtonText: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '600',
  },
});