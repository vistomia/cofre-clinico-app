import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { OutlinedTextField } from '@/components/ui/outlined-text-field';
import { useTheme } from '@/hooks/use-theme';
import { MAX_LESIONS_PER_REGISTRATION } from '@/utils/patient-identity';

interface LesionListEditorProps {
  lesions: string[];
  onChange: (lesions: string[]) => void;
  disabled?: boolean;
  surfaceBackgroundColor?: string;
}

/**
 * Lista de lesões a vincular ao paciente no cadastro. Cada lesão vira um
 * álbum do paciente, onde depois ficam as fotos e a evolução.
 */
export function LesionListEditor({
  lesions,
  onChange,
  disabled = false,
  surfaceBackgroundColor,
}: LesionListEditorProps) {
  const theme = useTheme();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | undefined>();

  const isFull = lesions.length >= MAX_LESIONS_PER_REGISTRATION;
  const canAdd = draft.trim().length > 0 && !isFull && !disabled;

  const handleAdd = () => {
    const name = draft.trim();
    if (!name || isFull) return;

    if (lesions.some((existing) => existing.toLowerCase() === name.toLowerCase())) {
      setError('Esta lesão já foi adicionada.');
      return;
    }

    onChange([...lesions, name]);
    setDraft('');
    setError(undefined);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <ThemedText type="smallBold">Lesões (opcional)</ThemedText>
        <ThemedText type="small" style={{ color: theme.textSecondary }}>
          Cada lesão vira um álbum vinculado a este paciente. Você pode adicionar mais depois.
        </ThemedText>
      </View>

      {lesions.length > 0 && (
        <View style={styles.chips}>
          {lesions.map((lesion) => (
            <View
              key={lesion.toLowerCase()}
              style={[styles.chip, { backgroundColor: theme.secondary }]}
            >
              <AppIcon name="photo.stack" size={16} color={theme.primary} />
              <ThemedText type="small" style={styles.chipText} numberOfLines={1}>
                {lesion}
              </ThemedText>
              <Pressable
                onPress={() => onChange(lesions.filter((item) => item !== lesion))}
                disabled={disabled}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Remover lesão ${lesion}`}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <AppIcon name="xmark.circle.fill" size={18} color={theme.textSecondary} />
              </Pressable>
            </View>
          ))}
        </View>
      )}

      <View style={styles.inputRow}>
        <View style={styles.inputFlex}>
          <OutlinedTextField
            label="Nome da lesão ou região"
            value={draft}
            onChangeText={(text) => {
              setDraft(text);
              if (error) setError(undefined);
            }}
            onSubmitEditing={handleAdd}
            returnKeyType="done"
            submitBehavior="submit"
            maxLength={80}
            editable={!disabled && !isFull}
            surfaceBackgroundColor={surfaceBackgroundColor}
            errorText={error}
            helperText={
              isFull
                ? `Limite de ${MAX_LESIONS_PER_REGISTRATION} lesões no cadastro.`
                : 'Ex.: Úlcera sacral, Calcanhar direito'
            }
          />
        </View>

        <Pressable
          onPress={handleAdd}
          disabled={!canAdd}
          accessibilityRole="button"
          accessibilityLabel="Adicionar lesão"
          style={({ pressed }) => [
            styles.addButton,
            { backgroundColor: theme.primary },
            !canAdd && styles.addButtonDisabled,
            pressed && canAdd && styles.pressed,
          ]}
        >
          <AppIcon name="plus" size={22} color="#ffffff" />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10,
    marginTop: 6,
  },
  header: {
    gap: 2,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 18,
    maxWidth: '100%',
  },
  chipText: {
    flexShrink: 1,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  inputFlex: {
    flex: 1,
  },
  addButton: {
    // alinhado ao campo (6px de respiro no topo do wrapper)
    marginTop: 6,
    width: 56,
    height: 56,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonDisabled: {
    opacity: 0.42,
  },
  pressed: {
    opacity: 0.6,
  },
});
