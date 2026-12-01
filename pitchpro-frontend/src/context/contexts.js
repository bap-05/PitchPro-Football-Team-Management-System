import { createContext, useContext } from 'react';

export const ThemeContext = createContext(null);
export const ToastContext = createContext(null);
export const PitchProContext = createContext(null);

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

export function usePitchPro() {
  const ctx = useContext(PitchProContext);
  if (!ctx) throw new Error('usePitchPro must be used inside PitchProProvider');
  return ctx;
}

