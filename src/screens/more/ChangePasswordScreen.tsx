import React, { useState } from 'react';
import { Alert, ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation } from '@tanstack/react-query';
import { authApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { AppCard } from '../../components/ui/AppCard';
import { AppInput } from '../../components/ui/AppInput';
import { AppButton } from '../../components/ui/AppButton';

export function ChangePasswordScreen() {
  const { colors } = useTheme();
  const { clearLocalSession } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const mutation = useMutation({
    mutationFn: () => authApi.changePassword({ currentPassword, newPassword }),
    onSuccess: () => {
      Alert.alert(
        'Password Changed',
        'All sessions have been revoked for security. Please sign in with your new password.',
        [{ text: 'OK', onPress: () => void clearLocalSession() }]
      );
    },
    onError: (err) => Alert.alert('Failed', extractApiError(err).message),
  });

  const handleSubmit = () => {
    if (!currentPassword) {
      Alert.alert('Required', 'Enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      Alert.alert('Weak Password', 'New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Mismatch', 'New password and confirmation do not match.');
      return;
    }
    mutation.mutate();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <AppCard>
          <Text style={{ fontSize: 13, color: colors.textMuted, marginBottom: 14 }}>
            Changing your password immediately signs out all active devices and requires signing in
            again.
          </Text>
          <AppInput
            label="Current Password"
            value={currentPassword}
            onChangeText={setCurrentPassword}
            isPassword
          />
          <AppInput
            label="New Password"
            value={newPassword}
            onChangeText={setNewPassword}
            isPassword
            placeholder="Min 8 chars, letter + number"
          />
          <AppInput
            label="Confirm New Password"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            isPassword
          />
          <AppButton
            title="Update Password"
            loading={mutation.isPending}
            onPress={handleSubmit}
          />
        </AppCard>
      </ScrollView>
    </SafeAreaView>
  );
}
