import React, { useState } from 'react';
import { Text, TextInput, TextInputProps, TouchableOpacity, View } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';

interface AppInputProps extends TextInputProps {
  label?: string;
  hindiHint?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  isPassword?: boolean;
  containerStyle?: object;
}

export function AppInput({
  label,
  hindiHint,
  error,
  leftIcon,
  isPassword = false,
  containerStyle,
  style,
  ...rest
}: AppInputProps) {
  const { colors } = useTheme();
  const [hidden, setHidden] = useState(isPassword);

  return (
    <View style={[{ marginBottom: 14 }, containerStyle]}>
      {label ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6, gap: 6 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: colors.textSecondary }}>
            {label}
          </Text>
          {hindiHint ? (
            <Text style={{ fontSize: 12, color: colors.textMuted }}>({hindiHint})</Text>
          ) : null}
        </View>
      ) : null}

      <View
        style={{
          flexDirection: 'row',
          alignItems: rest.multiline ? 'flex-start' : 'center',
          backgroundColor: colors.inputBg,
          borderColor: error ? colors.danger : colors.border,
          borderWidth: 1,
          borderRadius: 12,
          paddingHorizontal: 12,
          minHeight: rest.multiline ? 88 : 48,
        }}
      >
        {leftIcon ? <View style={{ marginRight: 8 }}>{leftIcon}</View> : null}
        <TextInput
          placeholderTextColor={colors.textMuted}
          secureTextEntry={hidden}
          style={[
            {
              flex: 1,
              color: colors.text,
              fontSize: 15,
              paddingVertical: rest.multiline ? 10 : 12,
            },
            style,
          ]}
          {...rest}
        />
        {isPassword ? (
          <TouchableOpacity
            onPress={() => setHidden((h) => !h)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            {hidden ? (
              <Eye size={19} color={colors.textMuted} />
            ) : (
              <EyeOff size={19} color={colors.textMuted} />
            )}
          </TouchableOpacity>
        ) : null}
      </View>

      {error ? (
        <Text style={{ color: colors.danger, fontSize: 12, marginTop: 4 }}>{error}</Text>
      ) : null}
    </View>
  );
}
