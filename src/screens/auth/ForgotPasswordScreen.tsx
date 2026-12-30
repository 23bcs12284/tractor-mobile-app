import React, { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Mail } from 'lucide-react-native';
import { AuthStackParamList } from '../../navigation/types';
import { authApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { useTheme } from '../../context/ThemeContext';
import { AppInput } from '../../components/ui/AppInput';
import { AppButton } from '../../components/ui/AppButton';
import { AppCard } from '../../components/ui/AppCard';

type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPassword'>;

export function ForgotPasswordScreen({ navigation, route }: Props) {
  const { colors } = useTheme();
  const [email, setEmail] = useState(route.params?.email ?? 'kundanjeeindia@gmail.com');
  const [loading, setLoading] = useState(false);

  const handleRequest = async () => {
    if (!email.trim()) {
      Alert.alert('Email Required', 'Please enter the authorized administrator email.');
      return;
    }
    setLoading(true);
    try {
      const res = await authApi.forgotPassword(email.trim().toLowerCase());
      Alert.alert('Check Your Email', res.message ?? 'If authorized, a reset link was sent.', [
        {
          text: 'Enter Reset Token',
          onPress: () => navigation.navigate('ResetPassword'),
        },
        { text: 'Back to Login', onPress: () => navigation.navigate('Login') },
      ]);
    } catch (err) {
      Alert.alert('Request Failed', extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <AppCard style={{ padding: 20 }}>
          <Text style={{ fontSize: 19, fontWeight: '700', color: colors.text, marginBottom: 6 }}>
            Forgot Password
          </Text>
          <Text style={{ fontSize: 13, color: colors.textMuted, marginBottom: 18, lineHeight: 19 }}>
            A single-use reset link valid for 15 minutes will be sent only to the configured
            administrator email.
          </Text>

          <AppInput
            label="Administrator Email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            leftIcon={<Mail size={18} color={colors.textMuted} />}
          />

          <AppButton title="Send Reset Link" onPress={handleRequest} loading={loading} />
          <AppButton
            title="I already have a reset token"
            variant="outline"
            onPress={() => navigation.navigate('ResetPassword')}
            style={{ marginTop: 12 }}
          />
        </AppCard>
        <View style={{ height: 24 }} />
      </ScrollView>
    </SafeAreaView>
  );
}
