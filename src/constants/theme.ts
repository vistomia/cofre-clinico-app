/**
 * Paleta de cores oficial do Cofre Clínico.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const GlobalColors = {
  primary: '#044942',
  surface: '#e6f8f7',
  surfaceSelected: '#d6e8e6',
  background: '#f7fbfa',
  text: '#0d4a44',
  textSecondary: '#2c6e67',
} as const;

export const AppPalette = {
  primary: GlobalColors.primary,
  surface: GlobalColors.surface,
  secondary: GlobalColors.surface,
  background: GlobalColors.background,
  text: GlobalColors.text,
  personName: GlobalColors.text,
  textSecondary: GlobalColors.textSecondary,
  tabBarBackground: GlobalColors.surface,
  tabBarTint: GlobalColors.primary,
  tabBarIndicator: GlobalColors.surfaceSelected,
  surfaceSelected: GlobalColors.surfaceSelected,
} as const;

const appTheme = {
  text: AppPalette.text,
  personName: AppPalette.personName,
  primary: AppPalette.primary,
  surface: AppPalette.surface,
  secondary: AppPalette.secondary,
  background: AppPalette.background,
  backgroundElement: AppPalette.secondary,
  backgroundSelected: AppPalette.surfaceSelected,
  textSecondary: AppPalette.textSecondary,
  tabBarBackground: AppPalette.tabBarBackground,
  tabBarTint: AppPalette.tabBarTint,
  tabBarIndicator: AppPalette.tabBarIndicator,
} as const;

export const Colors = {
  light: appTheme,
  dark: appTheme,
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
