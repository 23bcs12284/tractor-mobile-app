import React, { createContext, useContext, useEffect, useState } from 'react';
import { useColorScheme as useRNColorScheme } from 'react-native';
import { getStoredThemeMode, setStoredThemeMode, ThemeMode } from '../utils/storage';

interface ThemeColors {
  bg: string;
  card: string;
  cardAlt: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryDark: string;
  primarySoft: string;
  amber: string;
  amberSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  tabBg: string;
  inputBg: string;
}

const LIGHT_COLORS: ThemeColors = {
  bg: '#F7F6F2',
  card: '#FFFFFF',
  cardAlt: '#F0EFE9',
  border: '#E5E2D9',
  text: '#1C1917',
  textSecondary: '#44403C',
  textMuted: '#78716C',
  primary: '#15803D',
  primaryDark: '#14532D',
  primarySoft: '#DCFCE7',
  amber: '#B45309',
  amberSoft: '#FEF3C7',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  info: '#1D4ED8',
  infoSoft: '#DBEAFE',
  tabBg: '#FFFFFF',
  inputBg: '#FFFFFF',
};

const DARK_COLORS: ThemeColors = {
  bg: '#0C0F0D',
  card: '#161C18',
  cardAlt: '#1F2722',
  border: '#2A352E',
  text: '#F5F5F4',
  textSecondary: '#D6D3D1',
  textMuted: '#A8A29E',
  primary: '#22C55E',
  primaryDark: '#166534',
  primarySoft: '#12331E',
  amber: '#FBBF24',
  amberSoft: '#3B2A0A',
  danger: '#F87171',
  dangerSoft: '#3B1212',
  info: '#60A5FA',
  infoSoft: '#132744',
  tabBg: '#121714',
  inputBg: '#1D2420',
};

interface ThemeContextValue {
  mode: ThemeMode;
  isDark: boolean;
  colors: ThemeColors;
  setMode: (mode: ThemeMode) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'system',
  isDark: false,
  colors: LIGHT_COLORS,
  setMode: async () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useRNColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('system');

  useEffect(() => {
    void getStoredThemeMode().then((stored) => {
      setModeState(stored);
    });
  }, []);

  const isDark = mode === 'dark' || (mode === 'system' && systemScheme === 'dark');
  const colors = isDark ? DARK_COLORS : LIGHT_COLORS;

  const setMode = async (next: ThemeMode) => {
    setModeState(next);
    await setStoredThemeMode(next);
  };

  return (
    <ThemeContext.Provider value={{ mode, isDark, colors, setMode }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
