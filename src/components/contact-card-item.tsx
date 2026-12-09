import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import type { Patient } from '@/database';
import { useTheme } from '@/hooks/use-theme';
import { formatAge, getPatientAge } from '@/utils/patient-identity';

const AVATAR_COLORS = [
  '#036259',
  '#673AB7',
  '#9C1F58',
  '#8C4B0C',
  '#006064',
  '#9E2A2B',
  '#25776f',
  '#3949AB',
] as const;

function getAvatarColor(patient: Patient): string {
  const seed = `${patient.id}_${patient.name}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function getCardRadiusStyle(isFirst: boolean, isLast: boolean): ViewStyle {
  if (isFirst && isLast) {
    return { borderRadius: 22 };
  }
  if (isFirst) {
    return {
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      borderBottomLeftRadius: 6,
      borderBottomRightRadius: 6,
    };
  }
  if (isLast) {
    return {
      borderTopLeftRadius: 6,
      borderTopRightRadius: 6,
      borderBottomLeftRadius: 22,
      borderBottomRightRadius: 22,
    };
  }
  return { borderRadius: 6 };
}

function formatLesionCount(count: number): string {
  return count === 1 ? '1 lesão' : `${count} lesões`;
}

export interface ContactCardItemProps {
  patient: Patient;
  /** Lesão que fez o paciente aparecer na busca (quando não foi achado pelo nome/ID). */
  matchedLesion?: string | null;
  isFirst: boolean;
  isLast: boolean;
  onPress: () => void;
  onToggleFavorite?: () => void;
  showChevron?: boolean;
}

export function ContactCardItem({
  patient,
  matchedLesion = null,
  isFirst,
  isLast,
  onPress,
  onToggleFavorite,
  showChevron = false,
}: ContactCardItemProps) {
  const theme = useTheme();
  const avatarBg = getAvatarColor(patient);
  const initial = patient.name.trim().charAt(0).toUpperCase() || '?';
  const radiusStyle = getCardRadiusStyle(isFirst, isLast);

  const metaParts: string[] = [];
  const ageLabel = formatAge(getPatientAge(patient));
  if (ageLabel) metaParts.push(ageLabel);
  if (matchedLesion) {
    metaParts.push(`Lesão: ${matchedLesion}`);
  } else if (patient.lesionCount > 0) {
    metaParts.push(formatLesionCount(patient.lesionCount));
  }
  const metaLabel = metaParts.join(' · ');

  return (
    <View style={[styles.rowOuter, !isLast && styles.rowGap]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`Abrir contato ${patient.name}`}
        style={({ pressed }) => [
          styles.card,
          radiusStyle,
          { backgroundColor: pressed ? theme.backgroundSelected : theme.secondary },
        ]}
      >
        <View style={[styles.avatarCircle, { backgroundColor: avatarBg }]}>
          {patient.avatarUri ? (
            <Image
              source={{ uri: patient.avatarUri }}
              style={styles.avatarImage}
              contentFit="cover"
            />
          ) : (
            <Text style={styles.avatarInitial}>{initial}</Text>
          )}
        </View>

        <View style={styles.infoColumn}>
          <View style={styles.nameRow}>
            <ThemedText
              style={[styles.personName, { color: theme.personName }]}
              numberOfLines={1}
            >
              {patient.name}
            </ThemedText>
            <ThemedText
              style={[styles.recordInline, { color: theme.textSecondary }]}
              numberOfLines={1}
            >
              #{patient.medicalRecord}
            </ThemedText>
          </View>
          {metaLabel.length > 0 && (
            <ThemedText
              type="small"
              style={[styles.metaLine, { color: theme.textSecondary }]}
              numberOfLines={1}
            >
              {metaLabel}
            </ThemedText>
          )}
        </View>

        {onToggleFavorite ? (
          <Pressable
            onPress={onToggleFavorite}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={
              patient.isFavorite
                ? `Remover ${patient.name} dos favoritos`
                : `Adicionar ${patient.name} aos favoritos`
            }
            style={({ pressed }) => [styles.actionButton, pressed && styles.actionPressed]}
          >
            <AppIcon
              name={patient.isFavorite ? 'star.fill' : 'star'}
              size={20}
              color={patient.isFavorite ? theme.primary : `${theme.primary}55`}
            />
          </Pressable>
        ) : showChevron ? (
          <AppIcon name="chevron.right" size={18} color={theme.primary} />
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  rowOuter: {
    paddingHorizontal: 14,
  },
  rowGap: {
    marginBottom: 3,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 14,
  },
  avatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitial: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '600',
  },
  infoColumn: {
    flex: 1,
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  personName: {
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 21,
    flexShrink: 1,
  },
  recordInline: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
    opacity: 0.85,
    fontVariant: ['tabular-nums'],
  },
  metaLine: {
    fontSize: 13,
    lineHeight: 18,
  },
  actionButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionPressed: {
    opacity: 0.6,
  },
});
