import React, { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { RootStackParamList } from '../../navigation/types';
import { farmersApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { useTheme } from '../../context/ThemeContext';
import { AppInput } from '../../components/ui/AppInput';
import { AppButton } from '../../components/ui/AppButton';
import { AppCard } from '../../components/ui/AppCard';
import { VoiceMicButton } from '../../components/voice/VoiceMicButton';
import { VoiceAssistantModal } from '../../components/voice/VoiceAssistantModal';
import { VoiceInterpretationResult } from '../../services/voiceService';

const schema = z.object({
  name: z.string().trim().min(2, 'Farmer name is required (min 2 chars)'),
  phone: z
    .string()
    .trim()
    .optional()
    .refine(
      (v) => !v || v.replace(/\D/g, '').length >= 10,
      'Enter valid mobile number (at least 10 digits)'
    ),
  village: z.string().trim().optional(),
  address: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

type FormValues = z.infer<typeof schema>;
type Props = NativeStackScreenProps<RootStackParamList, 'AddEditFarmer'>;

export function AddEditFarmerScreen({ navigation, route }: Props) {
  const farmerId = route.params?.farmerId;
  const isEditing = Boolean(farmerId);
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const [confirmingDuplicate, setConfirmingDuplicate] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceEnglishText, setVoiceEnglishText] = useState<string | null>(null);

  const farmerQ = useQuery({
    queryKey: ['farmer', farmerId],
    queryFn: () => farmersApi.getById(farmerId!),
    enabled: isEditing,
  });

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: route.params?.prefillName ?? '',
      phone: '',
      village: '',
      address: '',
      notes: '',
    },
  });

  useEffect(() => {
    if (farmerQ.data) {
      reset({
        name: farmerQ.data.name,
        phone: farmerQ.data.phone ?? '',
        village: farmerQ.data.village ?? '',
        address: farmerQ.data.address ?? '',
        notes: farmerQ.data.notes ?? '',
      });
    }
  }, [farmerQ.data, reset]);

  const mutation = useMutation({
    mutationFn: (payload: FormValues & { confirmDuplicate?: boolean }) =>
      isEditing ? farmersApi.update(farmerId!, payload) : farmersApi.create(payload),
    onSuccess: (farmer) => {
      void queryClient.invalidateQueries({ queryKey: ['farmers'] });
      void queryClient.invalidateQueries({ queryKey: ['farmer', farmer.id] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      Alert.alert(
        isEditing ? 'Farmer Updated' : 'Farmer Added',
        `${farmer.name} (${farmer.farmerCode}) saved successfully.`,
        [
          {
            text: 'Open Profile',
            onPress: () => navigation.replace('FarmerProfile', { farmerId: farmer.id }),
          },
        ]
      );
    },
    onError: (err, variables) => {
      const apiErr = extractApiError(err);
      if (apiErr.code === 'POSSIBLE_DUPLICATE_FARMER' && !confirmingDuplicate) {
        Alert.alert(
          'Possible Duplicate Farmer',
          `${apiErr.message}\n\nDo you still want to save this record?`,
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Save Anyway',
              onPress: () => {
                setConfirmingDuplicate(true);
                mutation.mutate({ ...variables, confirmDuplicate: true });
              },
            },
          ]
        );
        return;
      }
      Alert.alert('Save Failed', apiErr.message);
    },
  });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
          <AppCard>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textMuted }}>
                {voiceEnglishText ? `Voice: ${voiceEnglishText}` : 'Speak or type farmer details'}
              </Text>
              <VoiceMicButton onPress={() => setVoiceModalOpen(true)} />
            </View>
            <Controller
              control={control}
              name="name"
              render={({ field: { value, onChange } }) => (
                <AppInput
                  label="Farmer Name *"
                  hindiHint="किसान का नाम"
                  value={value}
                  onChangeText={onChange}
                  placeholder="e.g. Ramesh Yadav"
                  error={errors.name?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="phone"
              render={({ field: { value, onChange } }) => (
                <AppInput
                  label="Mobile Number"
                  hindiHint="मोबाइल नंबर"
                  value={value ?? ''}
                  onChangeText={onChange}
                  keyboardType="phone-pad"
                  placeholder="e.g. 9876543210"
                  error={errors.phone?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="village"
              render={({ field: { value, onChange } }) => (
                <AppInput
                  label="Village"
                  hindiHint="गांव"
                  value={value ?? ''}
                  onChangeText={onChange}
                  placeholder="e.g. Rampur"
                />
              )}
            />
            <Controller
              control={control}
              name="address"
              render={({ field: { value, onChange } }) => (
                <AppInput
                  label="Address"
                  hindiHint="पता"
                  value={value ?? ''}
                  onChangeText={onChange}
                  placeholder="Optional full address"
                />
              )}
            />
            <Controller
              control={control}
              name="notes"
              render={({ field: { value, onChange } }) => (
                <AppInput
                  label="Notes"
                  hindiHint="नोट्स"
                  value={value ?? ''}
                  onChangeText={onChange}
                  multiline
                  placeholder="Land landmarks or notes..."
                />
              )}
            />
            <AppButton
              title={isEditing ? 'Update Farmer' : 'Save Farmer'}
              size="lg"
              loading={mutation.isPending}
              onPress={() => {
                void handleSubmit((values) => mutation.mutate(values))();
              }}
            />
          </AppCard>
        </ScrollView>
      </KeyboardAvoidingView>
      <VoiceAssistantModal
        visible={voiceModalOpen}
        mode="farmer"
        title="Speak Farmer Details"
        exampleText="Ramesh Yadav, mobile 9876543210, village Rampur"
        onClose={() => setVoiceModalOpen(false)}
        onResult={(res: VoiceInterpretationResult) => {
          setVoiceEnglishText(res.englishText);
          if (res.extracted.name) setValue('name', res.extracted.name);
          if (res.extracted.phone) setValue('phone', res.extracted.phone);
          if (res.extracted.village) setValue('village', res.extracted.village);
          if (res.extracted.address) setValue('address', res.extracted.address);
          if (res.extracted.notes) setValue('notes', res.extracted.notes);
        }}
      />
    </SafeAreaView>
  );
}
