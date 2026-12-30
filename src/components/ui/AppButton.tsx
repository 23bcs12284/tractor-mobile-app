import React from 'react';
import {
  ActivityIndicator,
  Text,
  TouchableOpacity,
  TouchableOpacityProps,
  View,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';

type Variant = 'primary' | 'secondary' | 'outline' | 'danger' | 'amber';

interface AppButtonProps extends TouchableOpacityProps {
  title: string;
  subtitle?: string;
  variant?: Variant;
  loading?: boolean;
  icon?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
}

export function AppButton({
  title,
  subtitle,
  variant = 'primary',
  loading = false,
  disabled,
  icon,
  size = 'md',
  style,
  ...rest
}: AppButtonProps) {
  const { colors } = useTheme();
  const isDisabled = disabled || loading;

  const palette: Record<Variant, { bg: string; text: string; border: string }> = {
    primary: { bg: colors.primary, text: '#FFFFFF', border: colors.primary },
    secondary: { bg: colors.cardAlt, text: colors.text, border: colors.border },
    outline: { bg: 'transparent', text: colors.primary, border: colors.primary },
    danger: { bg: colors.danger, text: '#FFFFFF', border: colors.danger },
    amber: { bg: colors.amber, text: '#FFFFFF', border: colors.amber },
  };

  const p = palette[variant];
  const padV = size === 'sm' ? 9 : size === 'lg' ? 16 : 13;
  const fontSize = size === 'sm' ? 13 : size === 'lg' ? 16 : 15;

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      disabled={isDisabled}
      style={[
        {
          backgroundColor: p.bg,
          borderColor: p.border,
          borderWidth: variant === 'outline' || variant === 'secondary' ? 1 : 0,
          borderRadius: 12,
          paddingVertical: padV,
          paddingHorizontal: 16,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: isDisabled ? 0.6 : 1,
          gap: 8,
        },
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={p.text} size="small" />
      ) : (
        <>
          {icon}
          <View style={{ alignItems: 'center' }}>
            <Text style={{ color: p.text, fontSize, fontWeight: '700' }}>{title}</Text>
            {subtitle ? (
              <Text style={{ color: p.text, fontSize: 11, opacity: 0.85 }}>{subtitle}</Text>
            ) : null}
          </View>
        </>
      )}
    </TouchableOpacity>
  );
}
