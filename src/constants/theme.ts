/**
 * Paleta de cores oficial do Cofre Clínico.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const AppPalette = {
  primary: '#036259',
  secondary: '#d3e7e7',
  background: '#f2f7f6',
  text: '#036259',
  personName: '#25776f',
  textSecondary: '#25776f',
  tabBarBackground: '#d9e7e6',
  tabBarTint: '#036259',
  tabBarIndicator: '#c5dcd9',
  surfaceSelected: '#c5dcd9',
} as const;

const appTheme = {
  text: AppPalette.text,
  personName: AppPalette.personName,
  primary: AppPalette.primary,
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
