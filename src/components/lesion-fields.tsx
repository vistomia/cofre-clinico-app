import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { OutlinedTextField } from '@/components/ui/outlined-text-field';
import type { LesionLaterality, LesionStatus } from '@/database/types/album';
import { useTheme } from '@/hooks/use-theme';

export interface LesionDetailsFormValue {
  anatomicalSite: string;
  laterality: LesionLaterality;
  status: LesionStatus;
}

export const EMPTY_LESION_DETAILS: LesionDetailsFormValue = {
  anatomicalSite: '',
  laterality: 'unspecified',
  status: 'monitoring',
};

const LATERALITY_OPTIONS: { value: LesionLaterality; label: string }[] = [
  { value: 'unspecified', label: 'Não informada' },
  { value: 'left', label: 'Esquerda' },
  { value: 'right', label: 'Direita' },
  { value: 'bilateral', label: 'Bilateral' },
  { value: 'not_applicable', label: 'Não se aplica' },
];

const STATUS_OPTIONS: { value: LesionStatus; label: string }[] = [
  { value: 'monitoring', label: 'Em acompanhamento' },
  { value: 'healed', label: 'Cicatrizada' },
  { value: 'closed', label: 'Encerrada' },
];

interface LesionFieldsProps {
  value: LesionDetailsFormValue;
  onChange: (value: LesionDetailsFormValue) => void;
  disabled?: boolean;
  surfaceBackgroundColor?: string;
}

export function LesionFields({
  value,
  onChange,
  disabled = false,
  surfaceBackgroundColor,
}: LesionFieldsProps) {
  const theme = useTheme();

  return (
    <View style={styles.container}>
      <OutlinedTextField
        label="Local anatômico"
        value={value.anatomicalSite}
        onChangeText={(anatomicalSite) => onChange({ ...value, anatomicalSite })}
        maxLength={100}
        editable={!disabled}
        surfaceBackgroundColor={surfaceBackgroundColor}
      />

      <View style={styles.group}>
        <ThemedText type="smallBold">Lateralidade</ThemedText>
        <View style={styles.options}>
          {LATERALITY_OPTIONS.map((option) => {
            const selected = value.laterality === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => onChange({ ...value, laterality: option.value })}
                disabled={disabled}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected, disabled }}
                style={({ pressed }) => [
                  styles.option,
                  {
                    backgroundColor: selected ? theme.backgroundSelected : theme.secondary,
                    borderColor: selected ? theme.primary : 'transparent',
                  },
                  pressed && styles.pressed,
                ]}
              >
                <ThemedText type="small" style={{ color: selected ? theme.primary : theme.text }}>
                  {option.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.group}>
        <ThemedText type="smallBold">Estado</ThemedText>
        <View style={styles.options}>
          {STATUS_OPTIONS.map((option) => {
            const selected = value.status === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => onChange({ ...value, status: option.value })}
                disabled={disabled}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected, disabled }}
                style={({ pressed }) => [
                  styles.option,
                  {
                    backgroundColor: selected ? theme.backgroundSelected : theme.secondary,
                    borderColor: selected ? theme.primary : 'transparent',
                  },
                  pressed && styles.pressed,
                ]}
              >
                <ThemedText type="small" style={{ color: selected ? theme.primary : theme.text }}>
                  {option.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  group: {
    gap: 8,
  },
  options: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  option: {
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  pressed: {
    opacity: 0.75,
  },
});