import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/app-icon';
import { AppPalette, Spacing } from '@/constants/theme';
import { evaluatePdfPassword, PDF_PASSWORD_MIN_LENGTH } from '@/services/share-photo';

export type ShareExportInitialStep = 'choose' | 'pdf';

export interface ShareExportModalProps {
  visible: boolean;
  photoCount: number;
  initialStep?: ShareExportInitialStep;
  isWorking: boolean;
  onClose: () => void;
  onShareImages: () => void;
  onShareProtectedPdf: (password: string) => void;
}

interface ShareExportModalContentProps {
  photoCount: number;
  initialStep: ShareExportInitialStep;
  isWorking: boolean;
  onClose: () => void;
  onShareImages: () => void;
  onShareProtectedPdf: (password: string) => void;
}

function ShareExportModalContent({
  photoCount,
  initialStep,
  isWorking,
  onClose,
  onShareImages,
  onShareProtectedPdf,
}: ShareExportModalContentProps) {
  const safeAreaInsets = useSafeAreaInsets();
  const [step, setStep] = useState<ShareExportInitialStep>(initialStep);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const trimmedPassword = password.trim();
  const passwordPolicy = evaluatePdfPassword(password);
  const passwordsMatch = password.length > 0 && password === confirmPassword;
  const canSubmitPdf = passwordPolicy.isValid && passwordsMatch && !isWorking;

  const isSingular = photoCount <= 1;
  const chooseTitle = isSingular ? 'Compartilhar imagem' : `Compartilhar ${photoCount} imagens`;

  const handleClose = () => {
    if (isWorking) return;
    onClose();
  };

  return (
    <KeyboardAvoidingView
      style={styles.backdrop}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />

      <View
        style={[
          styles.sheet,
          { paddingBottom: Math.max(safeAreaInsets.bottom, Spacing.three) + 8 },
        ]}
      >
          <View style={styles.handle} />

          {/* Cabeçalho */}
          <View style={styles.header}>
            {step === 'pdf' && initialStep === 'choose' && (
              <Pressable
                onPress={() => setStep('choose')}
                disabled={isWorking}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Voltar para opções de compartilhamento"
                style={({ pressed }) => [styles.headerIconButton, pressed && styles.pressed]}
              >
                <AppIcon name="chevron.left" size={20} color={AppPalette.primary} />
              </Pressable>
            )}

            <Text style={styles.title} numberOfLines={1}>
              {step === 'pdf' ? 'PDF protegido por senha' : chooseTitle}
            </Text>

            <Pressable
              onPress={handleClose}
              disabled={isWorking}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Fechar"
              style={({ pressed }) => [styles.headerIconButton, pressed && styles.pressed]}
            >
              <AppIcon name="xmark" size={16} color={AppPalette.primary} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
          >
            {step === 'choose' ? (
              <View style={styles.optionsList}>
                <Pressable
                  onPress={() => setStep('pdf')}
                  disabled={isWorking}
                  accessibilityRole="button"
                  accessibilityLabel="Compartilhar como PDF protegido por senha"
                  style={({ pressed }) => [
                    styles.optionCard,
                    styles.optionCardFeatured,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={[styles.optionIconWrap, styles.optionIconWrapFeatured]}>
                    <AppIcon name="lock.fill" size={20} color="#ffffff" />
                  </View>

                  <View style={styles.optionContent}>
                    <View style={styles.optionTitleRow}>
                      <Text style={styles.optionTitle}>PDF protegido por senha</Text>
                      <View style={styles.badgePill}>
                        <Text style={styles.badgePillText}>AES-128</Text>
                      </View>
                    </View>
                    <Text style={styles.optionDescription}>
                      {isSingular
                        ? 'Gera um PDF criptografado com a foto e dados clínicos.'
                        : `Reúne as ${photoCount} imagens em um único PDF criptografado.`}
                    </Text>
                  </View>

                  <AppIcon name="chevron.right" size={18} color={AppPalette.primary} />
                </Pressable>

                <Pressable
                  onPress={onShareImages}
                  disabled={isWorking}
                  accessibilityRole="button"
                  accessibilityLabel="Compartilhar imagem original"
                  style={({ pressed }) => [styles.optionCard, pressed && styles.pressed]}
                >
                  <View style={styles.optionIconWrap}>
                    <AppIcon name="square.and.arrow.up" size={19} color={AppPalette.primary} />
                  </View>

                  <View style={styles.optionContent}>
                    <Text style={styles.optionTitle}>
                      {isSingular ? 'Imagem original (JPG)' : `Imagens originais (${photoCount} JPG)`}
                    </Text>
                    <Text style={styles.optionDescription}>
                      {isSingular
                        ? 'Compartilha a imagem sem metadados EXIF/GPS diretamente com outro aplicativo.'
                        : `Compartilha as ${photoCount} imagens sem metadados EXIF/GPS com outro aplicativo.`}
                    </Text>
                  </View>

                  {isWorking ? (
                    <ActivityIndicator size="small" color={AppPalette.primary} />
                  ) : (
                    <AppIcon name="chevron.right" size={18} color={AppPalette.primary} />
                  )}
                </Pressable>
              </View>
            ) : (
              <View style={styles.pdfForm}>
                <View style={styles.infoBanner}>
                  <AppIcon name="checkmark.shield.fill" size={16} color={AppPalette.primary} />
                  <Text style={styles.infoBannerText}>
                    {isSingular
                      ? '1 foto será criptografada em PDF (AES-128).'
                      : `${photoCount} fotos serão reunidas e criptografadas em um único PDF (AES-128).`}{' '}
                    Informe a senha ao destinatário por outro canal.
                  </Text>
                </View>

                <View style={styles.fieldGroup}>
                  <View style={styles.fieldLabelRow}>
                    <Text style={styles.fieldLabel}>Senha do PDF</Text>
                    {password.length > 0 && (
                      <Text style={passwordPolicy.isValid ? styles.statusSuccess : styles.statusError}>
                        {passwordPolicy.isValid ? 'Senha forte' : 'Senha incompleta'}
                      </Text>
                    )}
                  </View>

                  <View style={styles.inputRow}>
                    <TextInput
                      value={password}
                      onChangeText={setPassword}
                      placeholder={`Mín. ${PDF_PASSWORD_MIN_LENGTH} caracteres (letras e números)`}
                      placeholderTextColor="#7a9390"
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!isWorking}
                      style={styles.input}
                      autoFocus
                    />
                    <Pressable
                      onPress={() => setShowPassword((prev) => !prev)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      style={({ pressed }) => [styles.eyeButton, pressed && styles.pressed]}
                    >
                      <AppIcon
                        name={showPassword ? 'eye.slash' : 'eye'}
                        size={18}
                        color={AppPalette.primary}
                      />
                    </Pressable>
                  </View>

                  <View style={styles.policyRow}>
                    <View
                      style={[
                        styles.policyChip,
                        passwordPolicy.hasMinLength && styles.policyChipOk,
                      ]}
                    >
                      <AppIcon
                        name={passwordPolicy.hasMinLength ? 'checkmark.circle' : 'info.circle'}
                        size={12}
                        color={passwordPolicy.hasMinLength ? AppPalette.primary : AppPalette.textSecondary}
                      />
                      <Text
                        style={[
                          styles.policyChipText,
                          passwordPolicy.hasMinLength && styles.policyChipTextOk,
                        ]}
                      >
                        Mín. {PDF_PASSWORD_MIN_LENGTH} caracteres
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.policyChip,
                        passwordPolicy.hasLetter && styles.policyChipOk,
                      ]}
                    >
                      <AppIcon
                        name={passwordPolicy.hasLetter ? 'checkmark.circle' : 'info.circle'}
                        size={12}
                        color={passwordPolicy.hasLetter ? AppPalette.primary : AppPalette.textSecondary}
                      />
                      <Text
                        style={[
                          styles.policyChipText,
                          passwordPolicy.hasLetter && styles.policyChipTextOk,
                        ]}
                      >
                        Letras
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.policyChip,
                        passwordPolicy.hasNumber && styles.policyChipOk,
                      ]}
                    >
                      <AppIcon
                        name={passwordPolicy.hasNumber ? 'checkmark.circle' : 'info.circle'}
                        size={12}
                        color={passwordPolicy.hasNumber ? AppPalette.primary : AppPalette.textSecondary}
                      />
                      <Text
                        style={[
                          styles.policyChipText,
                          passwordPolicy.hasNumber && styles.policyChipTextOk,
                        ]}
                      >
                        Números
                      </Text>
                    </View>
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <View style={styles.fieldLabelRow}>
                    <Text style={styles.fieldLabel}>Confirmar senha</Text>
                    {confirmPassword.length > 0 && (
                      <Text style={passwordsMatch ? styles.statusSuccess : styles.statusError}>
                        {passwordsMatch ? 'Senhas iguais' : 'Senhas diferentes'}
                      </Text>
                    )}
                  </View>

                  <View style={styles.inputRow}>
                    <TextInput
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      placeholder="Repita a senha do PDF"
                      placeholderTextColor="#7a9390"
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!isWorking}
                      style={styles.input}
                      returnKeyType="done"
                      onSubmitEditing={() => {
                        if (canSubmitPdf) {
                          onShareProtectedPdf(trimmedPassword);
                        }
                      }}
                    />
                  </View>
                </View>

                <Pressable
                  onPress={() => onShareProtectedPdf(trimmedPassword)}
                  disabled={!canSubmitPdf}
                  accessibilityRole="button"
                  accessibilityLabel="Gerar e compartilhar PDF protegido"
                  style={({ pressed }) => [
                    styles.submitButton,
                    !canSubmitPdf && styles.submitButtonDisabled,
                    pressed && canSubmitPdf && styles.pressed,
                  ]}
                >
                  {isWorking ? (
                    <>
                      <ActivityIndicator size="small" color="#ffffff" />
                      <Text style={styles.submitButtonText}>Gerando PDF criptografado...</Text>
                    </>
                  ) : (
                    <>
                      <AppIcon name="lock.fill" size={16} color="#ffffff" />
                      <Text style={styles.submitButtonText}>Gerar e compartilhar PDF</Text>
                    </>
                  )}
                </Pressable>
              </View>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
  );
}

export function ShareExportModal({
  visible,
  photoCount,
  initialStep = 'choose',
  isWorking,
  onClose,
  onShareImages,
  onShareProtectedPdf,
}: ShareExportModalProps) {
  const handleClose = () => {
    if (isWorking) return;
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleClose}
    >
      {visible ? (
        <ShareExportModalContent
          photoCount={photoCount}
          initialStep={initialStep}
          isWorking={isWorking}
          onClose={handleClose}
          onShareImages={onShareImages}
          onShareProtectedPdf={onShareProtectedPdf}
        />
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(6, 20, 19, 0.56)',
  },
  sheet: {
    backgroundColor: AppPalette.background,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 10,
    maxHeight: '85%',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(3, 98, 89, 0.24)',
    alignSelf: 'center',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  headerIconButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: AppPalette.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    color: AppPalette.text,
  },
  scrollContent: {
    paddingBottom: 6,
  },
  optionsList: {
    gap: 10,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: 'rgba(3, 98, 89, 0.14)',
  },
  optionCardFeatured: {
    backgroundColor: AppPalette.secondary,
    borderColor: 'rgba(3, 98, 89, 0.28)',
  },
  optionIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: AppPalette.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionIconWrapFeatured: {
    backgroundColor: AppPalette.primary,
  },
  optionContent: {
    flex: 1,
    gap: 3,
  },
  optionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  optionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: AppPalette.text,
  },
  badgePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: 'rgba(3, 98, 89, 0.14)',
  },
  badgePillText: {
    fontSize: 10,
    fontWeight: '700',
    color: AppPalette.primary,
  },
  optionDescription: {
    fontSize: 12.5,
    lineHeight: 17.5,
    color: AppPalette.textSecondary,
  },
  pdfForm: {
    gap: 14,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: AppPalette.secondary,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    color: AppPalette.text,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: AppPalette.text,
  },
  statusSuccess: {
    fontSize: 12,
    fontWeight: '700',
    color: AppPalette.primary,
  },
  statusError: {
    fontSize: 12,
    fontWeight: '700',
    color: '#c92a2a',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(3, 98, 89, 0.22)',
    paddingHorizontal: 13,
    minHeight: 48,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: AppPalette.text,
    paddingVertical: 10,
  },
  eyeButton: {
    paddingLeft: 8,
    paddingVertical: 6,
  },
  policyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  policyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(3, 98, 89, 0.06)',
  },
  policyChipOk: {
    backgroundColor: AppPalette.secondary,
  },
  policyChipText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: AppPalette.textSecondary,
  },
  policyChipTextOk: {
    color: AppPalette.primary,
  },
  submitButton: {
    marginTop: 4,
    minHeight: 50,
    borderRadius: 25,
    backgroundColor: AppPalette.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
  },
  submitButtonDisabled: {
    opacity: 0.45,
  },
  submitButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.76,
  },
});
