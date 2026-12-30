import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Lock, Mail, Tractor, Wifi } from 'lucide-react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AuthStackParamList } from '../../navigation/types';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { AppInput } from '../../components/ui/AppInput';
import { AppButton } from '../../components/ui/AppButton';
import { AppCard } from '../../components/ui/AppCard';
import { extractApiError } from '../../api/client';
import { IS_DEV_DIAGNOSTICS_ENABLED } from '../../config/env';

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

type LoginForm = z.infer<typeof loginSchema>;
type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export function LoginScreen({ navigation }: Props) {
  const { signIn } = useAuth();
  const { colors } = useTheme();
  const [submitting, setSubmitting] = useState(false);

  const {
    control,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: 'kundanjeeindia@gmail.com',
      password: '',
    },
  });

  const onSubmit = async (values: LoginForm) => {
    setSubmitting(true);
    try {
      await signIn(values.email, values.password);
    } catch (err) {
      const apiErr = extractApiError(err);
      Alert.alert('Sign In Failed', apiErr.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: 'center',
            padding: 20,
          }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ alignItems: 'center', marginBottom: 28 }}>
            <View
              style={{
                width: 72,
                height: 72,
                borderRadius: 22,
                backgroundColor: colors.primaryDark,
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 14,
              }}
            >
              <Tractor size={38} color="#FFFFFF" />
            </View>
            <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text }}>
              Tractor Manager
            </Text>
            <Text
              style={{
                fontSize: 13,
                color: colors.textMuted,
                marginTop: 4,
                textAlign: 'center',
              }}
            >
              Agricultural Work, Farmer Ledger & Payment Management
            </Text>
          </View>

          <AppCard style={{ padding: 20 }}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text, marginBottom: 4 }}>
              Owner Sign In
            </Text>
            <Text style={{ fontSize: 12, color: colors.textMuted, marginBottom: 18 }}>
              Authorized administrator access only. No public signup.
            </Text>

            <Controller
              control={control}
              name="email"
              render={({ field: { value, onChange, onBlur } }) => (
                <AppInput
                  label="Admin Email"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  leftIcon={<Mail size={18} color={colors.textMuted} />}
                  error={errors.email?.message}
                />
              )}
            />

            <Controller
              control={control}
              name="password"
              render={({ field: { value, onChange, onBlur } }) => (
                <AppInput
                  label="Password"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  isPassword
                  placeholder="Enter your password"
                  leftIcon={<Lock size={18} color={colors.textMuted} />}
                  error={errors.password?.message}
                />
              )}
            />

            <TouchableOpacity
              onPress={() => navigation.navigate('ForgotPassword', { email: getValues('email') })}
              style={{ alignSelf: 'flex-end', marginBottom: 18 }}
            >
              <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '600' }}>
                Forgot Password?
              </Text>
            </TouchableOpacity>

            <AppButton
              title="Sign In"
              size="lg"
              loading={submitting}
              onPress={() => {
                void handleSubmit(onSubmit)();
              }}
            />
          </AppCard>

          <Text
            style={{
              textAlign: 'center',
              fontSize: 11,
              color: colors.textMuted,
              marginTop: 20,
            }}
          >
            Secured with encrypted JWT tokens stored in device Keystore / SecureStore.
          </Text>

          {IS_DEV_DIAGNOSTICS_ENABLED ? (
            <TouchableOpacity
              onPress={() => navigation.navigate('Diagnostics')}
              style={{
                marginTop: 14,
                alignSelf: 'center',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: 14,
                paddingVertical: 8,
                borderRadius: 999,
                backgroundColor: colors.card,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <Wifi size={14} color={colors.primary} />
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.primary }}>
                Connectivity Diagnostics (Dev)
              </Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
