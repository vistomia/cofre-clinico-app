import { useCallback, useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ClinicalCamera } from '@/components/clinical-camera';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon } from '@/components/ui/app-icon';
import { OutlinedTextField } from '@/components/ui/outlined-text-field';
import { Spacing } from '@/constants/theme';
import { usePatientRepository } from '@/hooks/use-patients';
import { useTheme } from '@/hooks/use-theme';
import { eliminarFoto, salvarAvatarPaciente } from '@/services/storage';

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

function formatPhoneNumber(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 13);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  return `+${digits.slice(0, 2)} (${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`;
}

export default function NewPatientScreen() {
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  const patientRepository = usePatientRepository();

  const [name, setName] = useState('');
  const [medicalRecord, setMedicalRecord] = useState('');
  const [phone, setPhone] = useState('');
  const [dob, setDob] = useState('');
  const [sector, setSector] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [notes, setNotes] = useState('');
  const [consent, setConsent] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [avatarTempUri, setAvatarTempUri] = useState<string | null>(null);
  const [isCameraVisible, setIsCameraVisible] = useState(false);

  const avatarTempUriRef = useRef<string | null>(null);
  const savedAvatarRef = useRef(false);

  useEffect(() => {
    avatarTempUriRef.current = avatarTempUri;
  }, [avatarTempUri]);

  useEffect(() => {
    return () => {
      if (!savedAvatarRef.current && avatarTempUriRef.current) {
        void eliminarFoto(avatarTempUriRef.current).catch(() => undefined);
      }
    };
  }, []);

  const handleAvatarCaptured = useCallback((tempUri: string) => {
    const previous = avatarTempUriRef.current;
    setAvatarTempUri(tempUri);
    setIsCameraVisible(false);
    if (previous && previous !== tempUri) {
      void eliminarFoto(previous).catch(() => undefined);
    }
  }, []);

  const isFormValid =
    name.trim().length > 0 && medicalRecord.trim().length > 0 && consent === true;

  const handleSave = async () => {
    if (!isFormValid || isSaving) return;

    try {
      setIsSaving(true);
      let persistedAvatarUri: string | null = null;
      if (avatarTempUri) {
        persistedAvatarUri = await salvarAvatarPaciente(avatarTempUri);
        savedAvatarRef.current = true;
      }

      await patientRepository.create({
        name,
        medicalRecord,
        phone,
        dob,
        sector,
        diagnosis,
        notes,
        avatarUri: persistedAvatarUri,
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
              onPress={() => setIsCameraVisible(true)}
              disabled={isSaving}
              style={({ pressed }) => [
                styles.avatarCircle,
                { backgroundColor: theme.secondary },
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={
                avatarTempUri ? 'Alterar foto do contato' : 'Adicionar foto do contato'
              }
            >
              {avatarTempUri ? (
                <Image
                  source={{ uri: avatarTempUri }}
                  style={styles.avatarImage}
                  contentFit="cover"
                />
              ) : (
                <AppIcon name="camera.fill" size={30} color={theme.primary} />
              )}
            </Pressable>
            <Pressable
              onPress={() => setIsCameraVisible(true)}
              disabled={isSaving}
              hitSlop={8}
              style={({ pressed }) => [pressed && styles.pressed]}
            >
              <ThemedText type="small" style={[styles.avatarLabel, { color: theme.personName }]}>
                {avatarTempUri ? 'Alterar foto' : 'Adicionar foto'}
              </ThemedText>
            </Pressable>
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
              label="Telefone"
              leadingIcon="phone"
              value={phone}
              onChangeText={(text) => setPhone(formatPhoneNumber(text))}
              keyboardType="phone-pad"
              maxLength={19}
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

      {/* Câmera para foto do contato */}
      <Modal
        visible={isCameraVisible}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setIsCameraVisible(false)}
      >
        <GestureHandlerRootView style={styles.flex}>
          <ClinicalCamera
            caption="Foto do contato"
            onClose={() => setIsCameraVisible(false)}
            onPhotoCaptured={handleAvatarCaptured}
          />
        </GestureHandlerRootView>
      </Modal>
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
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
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
