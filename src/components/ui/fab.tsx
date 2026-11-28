import { ReactNode } from 'react';
import { Platform, Pressable, StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

export interface FabProps {
  onPress: () => void;
  bottom?: number;
  backgroundColor?: string;
  label?: string;
  children?: ReactNode;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function Fab({
  onPress,
  bottom,
  backgroundColor = '#0a7ea4',
  label = '+',
  children,
  accessibilityLabel,
  style,
}: FabProps) {
  const safeAreaInsets = useSafeAreaInsets();
  const bottomOffset = bottom ?? safeAreaInsets.bottom + Spacing.four;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.fab,
        { bottom: bottomOffset, backgroundColor },
        pressed && styles.fabPressed,
        style,
      ]}
    >
      {children ?? <ThemedText style={styles.fabText}>{label}</ThemedText>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: Spacing.four,
    width: 64,
    height: 64,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.2,
        shadowRadius: 4,
      },
      android: { elevation: 6 },
      web: { boxShadow: '0px 4px 8px rgba(0, 0, 0, 0.2)' },
    }),
  },
  fabPressed: {
    transform: [{ scale: 0.96 }],
    opacity: 0.9,
  },
  fabText: {
    color: '#ffffff',
    fontSize: 32,
    lineHeight: 36,
    fontWeight: '600',
    marginTop: Platform.OS === 'ios' ? -2 : 0,
  },
});
