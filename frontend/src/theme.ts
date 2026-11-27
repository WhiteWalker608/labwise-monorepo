import type { CSSProperties } from 'react';

// Exact clinical tokens from the existing Labwise app. All controls are >=48px here.
export const color = {
  canvas: '#F5F4F8', paper: '#FFFFFF', ink: '#292535', muted: '#6C6377',
  plum: '#624B86', plumDark: '#4D386F', lilac: '#EEE8F5',
  teal: '#216C65', tealWash: '#E7F2EF', line: '#E6E1EC',
  amber: '#8B5B17', amberWash: '#FBF5E9', red: '#A63742', redWash: '#FCEEF0',
} as const;
export const touch = { minimum: 48, microphone: 96 } as const;
export const themeVariables = Object.fromEntries(
  Object.entries(color).map(([key, value]) => [`--${key}`, value]),
) as CSSProperties;
