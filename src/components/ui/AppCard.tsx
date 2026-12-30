import React from 'react';
import { View, ViewProps } from 'react-native';
import { useTheme } from '../../context/ThemeContext';

interface AppCardProps extends ViewProps {
  padded?: boolean;
  tone?: 'default' | 'primary' | 'amber' | 'danger';
}

export function AppCard({
  padded = true,
  tone = 'default',
  style,
  children,
  ...rest
}: AppCardProps) {
  const { colors, isDark } = useTheme();
  const bg =
    tone === 'primary'
      ? colors.primarySoft
      : tone === 'amber'
        ? colors.amberSoft
        : tone === 'danger'
          ? colors.dangerSoft
          : colors.card;

  return (
    <View
      style={[
        {
          backgroundColor: bg,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: tone === 'default' ? colors.border : 'transparent',
          padding: padded ? 14 : 0,
          shadowColor: '#000',
          shadowOpacity: isDark ? 0.25 : 0.04,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 2 },
          elevation: isDark ? 0 : 1,
        },
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
}
