import { useState } from 'react';
import { useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon } from '@/components/ui/app-icon';
import { OutlinedTextField } from '@/components/ui/outlined-text-field';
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

  const [name, setName] = useState('');
  const [medicalRecord, setMedicalRecord] = useState('');
  const [dob, setDob] = useState('');
  const [sector, setSector] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [notes, setNotes] = useState('');
  const [consent, setConsent] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const isFormValid =
    name.trim().length > 0 && medicalRecord.trim().length > 0 && consent === true;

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
        isFavorite,
      });
      router.back();
    } catch (error) {
      console.error('Erro ao salvar contato:', error);
      Alert.alert('Erro', 'Não foi possível salvar o contato. Tente novamente.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ThemedView style={[styles.screenWrapper, { backgroundColor: theme.background }]}>
      {/* Barra superior baseada em b.jpeg: Fechar, Título, Favorito e Salvar */}
      <View
        style={[
          styles.topBar,
          {
            paddingTop: safeAreaInsets.top + 8,
            backgroundColor: theme.background,
            borderBottomColor: theme.secondary,
          },
        ]}
      >
        <View style={styles.topBarLeft}>
          <Pressable
            onPress={() => router.back()}
            disabled={isSaving}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Fechar"
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <AppIcon name="xmark" size={22} color={theme.text} />
          </Pressable>

          <ThemedText style={[styles.topBarTitle, { color: theme.text }]} numberOfLines={1}>
            Novo contato
          </ThemedText>
        </View>

        <View style={styles.topBarRight}>
          <Pressable
            onPress={() => setIsFavorite((current) => !current)}
            disabled={isSaving}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={
              isFavorite ? 'Remover dos favoritos' : 'Marcar como favorito'
            }
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <AppIcon
              name={isFavorite ? 'star.fill' : 'star'}
              size={22}
              color={isFavorite ? theme.primary : `${theme.primary}80`}
            />
          </Pressable>

          <Pressable
            onPress={handleSave}
            disabled={!isFormValid || isSaving}
            accessibilityRole="button"
            accessibilityLabel="Salvar contato"
            style={({ pressed }) => [
              styles.savePillButton,
              { backgroundColor: theme.primary },
              (!isFormValid || isSaving) && styles.savePillDisabled,
              pressed && isFormValid && !isSaving && styles.pressed,
            ]}
          >
            {isSaving ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <ThemedText style={styles.savePillText}>Salvar</ThemedText>
            )}
          </Pressable>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.contentContainer,
            { paddingBottom: safeAreaInsets.bottom + Spacing.six },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Avatar */}
          <View style={styles.avatarSection}>
            <Pressable
              style={({ pressed }) => [
                styles.avatarCircle,
                { backgroundColor: theme.secondary },
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Adicionar foto do contato"
            >
              <AppIcon name="camera.fill" size={30} color={theme.primary} />
            </Pressable>
            <ThemedText type="small" style={[styles.avatarLabel, { color: theme.personName }]}>
              Adicionar foto
            </ThemedText>
          </View>

          {/* Campos limpos com rótulo flutuante na borda */}
          <View style={styles.formContainer}>
            <OutlinedTextField
              label="Nome completo"
              required
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
              returnKeyType="next"
              editable={!isSaving}
            />

            <OutlinedTextField
              label="Prontuário"
              required
              value={medicalRecord}
              onChangeText={setMedicalRecord}
              keyboardType="numeric"
              returnKeyType="next"
              editable={!isSaving}
            />

            <OutlinedTextField
              label="Data de nascimento"
              leadingIcon="calendar"
              value={dob}
              onChangeText={(text) => setDob(formatBirthDate(text))}
              keyboardType="numeric"
              maxLength={10}
              returnKeyType="next"
              editable={!isSaving}
            />

            <OutlinedTextField
              label="Setor / Leito"
              value={sector}
              onChangeText={setSector}
              returnKeyType="next"
              editable={!isSaving}
            />

            <OutlinedTextField
              label="Diagnóstico principal"
              value={diagnosis}
              onChangeText={setDiagnosis}
              returnKeyType="next"
              editable={!isSaving}
            />

            <OutlinedTextField
              label="Observações iniciais"
              value={notes}
              onChangeText={setNotes}
              multiline
              numberOfLines={4}
              editable={!isSaving}
            />

            {/* Termo de Consentimento LGPD */}
            <Pressable
              style={({ pressed }) => [
                styles.consentBox,
                {
                  backgroundColor: consent ? theme.secondary : theme.background,
                  borderColor: consent ? theme.primary : `${theme.personName}75`,
                  borderWidth: consent ? 1.5 : 1,
                },
                pressed && styles.pressed,
              ]}
              onPress={() => setConsent((current) => !current)}
              disabled={isSaving}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: consent }}
            >
              <AppIcon
                name={consent ? 'checkmark.square.fill' : 'square'}
                size={22}
                color={consent ? theme.primary : theme.personName}
              />
              <ThemedText type="small" style={[styles.consentText, { color: theme.text }]}>
                Confirmo que o paciente (ou responsável) consentiu com o registro fotográfico
                clínico (LGPD). <ThemedText style={styles.requiredAsterisk}>*</ThemedText>
              </ThemedText>
            </Pressable>

            {/* Botão Salvar no final do formulário */}
            <Pressable
              onPress={handleSave}
              disabled={!isFormValid || isSaving}
              accessibilityRole="button"
              accessibilityLabel="Salvar contato"
              style={({ pressed }) => [
                styles.bottomSaveButton,
                { backgroundColor: theme.primary },
                (!isFormValid || isSaving) && styles.savePillDisabled,
                pressed && isFormValid && !isSaving && styles.pressed,
              ]}
            >
              {isSaving ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <>
                  <AppIcon name="checkmark" size={20} color="#ffffff" />
                  <ThemedText style={styles.bottomSaveButtonText}>Salvar contato</ThemedText>
                </>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screenWrapper: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  topBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  topBarTitle: {
    fontSize: 20,
    fontWeight: '600',
  },
  topBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savePillButton: {
    minWidth: 84,
    height: 38,
    paddingHorizontal: 20,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savePillDisabled: {
    opacity: 0.42,
  },
  savePillText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  contentContainer: {
    paddingHorizontal: 20,
    paddingTop: Spacing.four,
  },
  avatarSection: {
    alignItems: 'center',
    marginBottom: Spacing.four,
    gap: Spacing.two,
  },
  avatarCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  formContainer: {
    gap: 14,
  },
  consentBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 14,
    borderRadius: 8,
    gap: 12,
    marginTop: 6,
  },
  consentText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },
  requiredAsterisk: {
    color: '#d94343',
  },
  bottomSaveButton: {
    marginTop: Spacing.two,
    height: 52,
    borderRadius: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  bottomSaveButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.72,
  },
});
