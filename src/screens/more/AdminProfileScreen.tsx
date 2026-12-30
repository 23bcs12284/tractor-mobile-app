import React, { useState } from 'react';
import { Alert, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation } from '@tanstack/react-query';
import { settingsApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { AppCard } from '../../components/ui/AppCard';
import { AppInput } from '../../components/ui/AppInput';
import { AppButton } from '../../components/ui/AppButton';

export function AdminProfileScreen() {
  const { admin, refreshAdmin } = useAuth();
  const { colors } = useTheme();
  const [fullName, setFullName] = useState(admin?.fullName ?? '');
  const [phone, setPhone] = useState(admin?.phone ?? '');

  const mutation = useMutation({
    mutationFn: () =>
      settingsApi.updateProfile({
        fullName: fullName.trim(),
        phone: phone.trim() || null,
      }),
    onSuccess: async () => {
      await refreshAdmin();
      Alert.alert('Updated', 'Admin profile updated successfully.');
    },
    onError: (err) => Alert.alert('Error', extractApiError(err).message),
  });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <AppCard>
          <AppInput label="Email (Authorized Owner)" value={admin?.email ?? ''} editable={false} />
          <AppInput label="Full Name" value={fullName} onChangeText={setFullName} />
          <AppInput label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <AppButton
            title="Save Profile"
            loading={mutation.isPending}
            onPress={() => mutation.mutate()}
          />
        </AppCard>
      </ScrollView>
    </SafeAreaView>
  );
}
