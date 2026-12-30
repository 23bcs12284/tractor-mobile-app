import React, { useState } from 'react';
import { Alert, ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { KeyRound, Lock } from 'lucide-react-native';
import { AuthStackParamList } from '../../navigation/types';
import { authApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { useTheme } from '../../context/ThemeContext';
import { AppInput } from '../../components/ui/AppInput';
import { AppButton } from '../../components/ui/AppButton';
import { AppCard } from '../../components/ui/AppCard';

type Props = NativeStackScreenProps<AuthStackParamList, 'ResetPassword'>;

export function ResetPasswordScreen({ navigation, route }: Props) {
  const { colors } = useTheme();
  const [token, setToken] = useState(route.params?.token ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleReset = async () => {
    if (token.trim().length < 16) {
      Alert.alert('Invalid Token', 'Please paste the reset token received by email.');
      return;
    }
    if (newPassword.length < 8) {
      Alert.alert('Weak Password', 'New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Mismatch', 'Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.resetPassword({ token: token.trim(), newPassword });
      Alert.alert('Password Reset', res.message ?? 'You can now sign in.', [
        { text: 'Go to Login', onPress: () => navigation.navigate('Login') },
      ]);
    } catch (err) {
      Alert.alert('Reset Failed', extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <AppCard style={{ padding: 20 }}>
          <Text style={{ fontSize: 19, fontWeight: '700', color: colors.text, marginBottom: 6 }}>
            Reset Password
          </Text>
          <Text style={{ fontSize: 13, color: colors.textMuted, marginBottom: 18 }}>
            All active device sessions will be signed out after resetting your password.
          </Text>

          <AppInput
            label="Reset Token"
            value={token}
            onChangeText={setToken}
            autoCapitalize="none"
            placeholder="Paste token from email"
            leftIcon={<KeyRound size={18} color={colors.textMuted} />}
          />
          <AppInput
            label="New Password"
            value={newPassword}
            onChangeText={setNewPassword}
            isPassword
            placeholder="Min 8 chars, letter + number"
            leftIcon={<Lock size={18} color={colors.textMuted} />}
          />
          <AppInput
            label="Confirm New Password"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            isPassword
            placeholder="Re-enter password"
            leftIcon={<Lock size={18} color={colors.textMuted} />}
          />

          <AppButton title="Reset Password" onPress={handleReset} loading={loading} />
        </AppCard>
      </ScrollView>
    </SafeAreaView>
  );
}
