import '@/global.css';
import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#0f172a',
    background: '#f1f5f9',
    backgroundElement: '#ffffff',
    backgroundSelected: '#e2e8f0',
    border: '#cbd5e1',
    textSecondary: '#475569',
    accent: '#0284c7',
    accentText: '#0369a1',
    accentAmber: '#d97706',
    success: '#059669',
    danger: '#dc2626',
  },
  dark: {
    text: '#cfd8e3',
    background: '#000000',
    backgroundElement: '#070b12',
    backgroundSelected: '#0f172a',
    border: 'rgba(148, 163, 184, 0.22)',
    textSecondary: '#8b9bb0',
    accent: '#22d3ee',
    accentText: '#67e8f9',
    accentAmber: '#e08b4f',
    success: '#34d399',
    danger: '#f87171',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'Inter, system-ui, sans-serif',
    serif: 'Georgia, serif',
    rounded: 'system-ui, sans-serif',
    mono: "'JetBrains Mono', monospace",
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

export const BottomTabInset = Platform.select({ ios: 58, android: 78, web: 24 }) ?? 0;
export const MaxContentWidth = 980;
