import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/app-icon';
import { AppPalette, Spacing } from '@/constants/theme';
import type { PhotoAnnotation } from '@/database';

const QUICK_MEASUREMENT_TOKENS = ['mm', 'cm', '×'] as const;

export interface PhotoAnnotationModalProps {
  visible: boolean;
  /** Quando definido, abre em modo edição; quando null, abre em modo criação. */
  annotation: PhotoAnnotation | null;
  /** Nome sugerido automaticamente ao criar (ex: "Pinta A", "Pinta B"). */
  suggestedName?: string;
  isSaving?: boolean;
  onClose: () => void;
  onSave: (values: { name: string; measurement: string }) => Promise<void> | void;
  onDelete?: (annotation: PhotoAnnotation) => Promise<void> | void;
}

export function PhotoAnnotationModal({
  visible,
  annotation,
  suggestedName = 'Pinta A',
  isSaving = false,
  onClose,
  onSave,
  onDelete,
}: PhotoAnnotationModalProps) {
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [measurement, setMeasurement] = useState('');

  const nameInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const measurementInputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const isEditing = annotation !== null;

  useEffect(() => {
    if (!visible) return;
    if (annotation) {
      setName(annotation.name);
      setMeasurement(annotation.measurement);
    } else {
      setName(suggestedName);
      setMeasurement('');
    }
  }, [annotation, suggestedName, visible]);

  const trimmedName = name.trim();
  const canSave = trimmedName.length > 0 && !isSaving;

  const handleAppendToken = (token: string) => {
    setMeasurement((current) => {
      const cleaned = current.trimEnd();
      if (!cleaned) {
        return token === '×' ? '' : ` ${token}`.trimStart();
      }
      if (token === '×') {
        return `${cleaned} × `;
      }
      return `${cleaned} ${token}`;
    });
    measurementInputRef.current?.focus();
  };

  const handleConfirmSave = () => {
    if (!canSave) return;
    void onSave({
      name: trimmedName,
      measurement: measurement.trim(),
    });
  };

  const handleRequestDelete = () => {
    if (!annotation || !onDelete || isSaving) return;
    Alert.alert(
      'Remover marcação',
      `Deseja remover "${annotation.name}" desta foto?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Remover',
          style: 'destructive',
          onPress: () => {
            void onDelete(annotation);
          },
        },
      ]
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={isSaving ? undefined : onClose} />

        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, Spacing.three) + 6 },
          ]}
        >
          <View style={styles.handle} />

          <View style={styles.header}>
            <View style={styles.headerTitleGroup}>
              <View style={styles.headerIconBadge}>
                <AppIcon name="mappin.and.ellipse" size={18} color={AppPalette.primary} />
              </View>
              <View>
                <Text style={styles.title}>
                  {isEditing ? 'Editar Marcação' : 'Nova Marcação na Foto'}
                </Text>
                <Text style={styles.subtitle}>
                  Identifique a pinta ou lesão e registre sua medição
                </Text>
              </View>
            </View>

            <Pressable
              onPress={onClose}
              disabled={isSaving}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Fechar"
              style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
            >
              <AppIcon name="xmark" size={16} color={AppPalette.primary} />
            </Pressable>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Nome da pinta / lesão *</Text>
            <TextInput
              ref={nameInputRef}
              style={styles.input}
              placeholder="Ex: Pinta A, Pinta B, Nevo dorsal"
              placeholderTextColor="rgba(37, 119, 111, 0.55)"
              value={name}
              onChangeText={setName}
              maxLength={60}
              editable={!isSaving}
              returnKeyType="next"
              onSubmitEditing={() => measurementInputRef.current?.focus()}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Medição de tamanho</Text>
            <TextInput
              ref={measurementInputRef}
              style={styles.input}
              placeholder="Ex: 4,5 mm ou 1,2 × 0,8 cm"
              placeholderTextColor="rgba(37, 119, 111, 0.55)"
              value={measurement}
              onChangeText={setMeasurement}
              maxLength={60}
              editable={!isSaving}
              returnKeyType="done"
              onSubmitEditing={handleConfirmSave}
            />

            <View style={styles.quickTokensRow}>
              <Text style={styles.quickTokensHint}>Atalhos:</Text>
              {QUICK_MEASUREMENT_TOKENS.map((token) => (
                <Pressable
                  key={token}
                  onPress={() => handleAppendToken(token)}
                  disabled={isSaving}
                  style={({ pressed }) => [
                    styles.quickTokenChip,
                    pressed && styles.chipPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Inserir ${token}`}
                >
                  <Text style={styles.quickTokenText}>{token}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.actionsRow}>
            {isEditing && onDelete ? (
              <Pressable
                onPress={handleRequestDelete}
                disabled={isSaving}
                style={({ pressed }) => [styles.deleteButton, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Remover marcação"
              >
                <AppIcon name="trash" size={16} color="#c92a2a" />
                <Text style={styles.deleteButtonText}>Remover</Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={onClose}
                disabled={isSaving}
                style={({ pressed }) => [styles.cancelButton, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Cancelar"
              >
                <Text style={styles.cancelButtonText}>Cancelar</Text>
              </Pressable>
            )}

            <Pressable
              onPress={handleConfirmSave}
              disabled={!canSave}
              style={({ pressed }) => [
                styles.saveButton,
                !canSave && styles.saveButtonDisabled,
                pressed && canSave && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={isEditing ? 'Salvar alterações' : 'Salvar marcação'}
            >
              {isSaving ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <>
                  <AppIcon name="checkmark" size={16} color="#ffffff" />
                  <Text style={styles.saveButtonText}>
                    {isEditing ? 'Salvar' : 'Adicionar'}
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(6, 26, 24, 0.52)',
  },
  sheet: {
    backgroundColor: AppPalette.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 16,
    borderTopWidth: 1,
    borderColor: AppPalette.surfaceSelected,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: AppPalette.surfaceSelected,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  headerIconBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: AppPalette.secondary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: AppPalette.surfaceSelected,
  },
  title: {
    color: AppPalette.text,
    fontSize: 17,
    fontWeight: '700',
  },
  subtitle: {
    color: AppPalette.textSecondary,
    fontSize: 12,
    marginTop: 1,
  },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: AppPalette.secondary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: AppPalette.surfaceSelected,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    color: AppPalette.text,
    fontSize: 13,
    fontWeight: '700',
  },
  input: {
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: AppPalette.surfaceSelected,
    backgroundColor: AppPalette.secondary,
    color: AppPalette.text,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: 15,
    fontWeight: '500',
  },
  quickTokensRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  quickTokensHint: {
    color: AppPalette.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  quickTokenChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: AppPalette.secondary,
    borderWidth: 1,
    borderColor: AppPalette.surfaceSelected,
  },
  chipPressed: {
    backgroundColor: AppPalette.surfaceSelected,
  },
  quickTokenText: {
    color: AppPalette.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: AppPalette.secondary,
    borderWidth: 1,
    borderColor: AppPalette.surfaceSelected,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    color: AppPalette.text,
    fontSize: 14,
    fontWeight: '700',
  },
  deleteButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: 'rgba(201, 42, 42, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(201, 42, 42, 0.25)',
  },
  deleteButtonText: {
    color: '#c92a2a',
    fontSize: 14,
    fontWeight: '700',
  },
  saveButton: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: AppPalette.primary,
  },
  saveButtonDisabled: {
    opacity: 0.45,
  },
  saveButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.75,
  },
});
