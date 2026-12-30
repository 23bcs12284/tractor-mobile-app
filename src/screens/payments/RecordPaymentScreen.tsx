import React, { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckSquare, Search, User } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { farmersApi, paymentsApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { PaymentMethod } from '../../types/api';
import { useTheme } from '../../context/ThemeContext';
import { formatINR, generateIdempotencyKey } from '../../utils/money';
import { getTodayISO, PAYMENT_METHOD_OPTIONS } from '../../utils/date';
import { AppCard } from '../../components/ui/AppCard';
import { AppInput } from '../../components/ui/AppInput';
import { AppButton } from '../../components/ui/AppButton';
import { VoiceMicButton } from '../../components/voice/VoiceMicButton';
import { VoiceAssistantModal } from '../../components/voice/VoiceAssistantModal';
import { VoiceInterpretationResult } from '../../services/voiceService';

type Props = NativeStackScreenProps<RootStackParamList, 'RecordPayment'>;

export function RecordPaymentScreen({ navigation, route }: Props) {
  const { colors } = useTheme();
  const queryClient = useQueryClient();

  const [farmerId, setFarmerId] = useState(route.params?.farmerId ?? '');
  const [farmerName, setFarmerName] = useState(route.params?.farmerName ?? '');
  const [paymentDate, setPaymentDate] = useState(getTodayISO());
  const [amountReceived, setAmountReceived] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [idempotencyKey] = useState(() => generateIdempotencyKey('pay'));
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceSummary, setVoiceSummary] = useState<string | null>(null);

  useEffect(() => {
    if (route.params?.farmerId) {
      setFarmerId(route.params.farmerId);
      setFarmerName(route.params.farmerName ?? '');
    }
  }, [route.params?.farmerId, route.params?.farmerName]);

  const farmerQ = useQuery({
    queryKey: ['farmer', farmerId],
    queryFn: () => farmersApi.getById(farmerId),
    enabled: Boolean(farmerId),
  });

  const payMutation = useMutation({
    mutationFn: () =>
      paymentsApi.create({
        farmerId,
        paymentDate: paymentDate.trim(),
        amountReceived: amountReceived.trim(),
        paymentMethod,
        reference: reference.trim() || null,
        notes: notes.trim() || null,
        idempotencyKey,
        autoAllocate: true,
      }),
    onSuccess: async (payment) => {
      Vibration.vibrate(40);
      void queryClient.invalidateQueries({ queryKey: ['payments'] });
      void queryClient.invalidateQueries({ queryKey: ['work-history'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-recent-payments'] });
      void queryClient.invalidateQueries({ queryKey: ['farmers'] });
      void queryClient.invalidateQueries({ queryKey: ['farmer', farmerId] });
      void queryClient.invalidateQueries({ queryKey: ['farmer-work', farmerId] });
      void queryClient.invalidateQueries({ queryKey: ['farmer-payments', farmerId] });

      Alert.alert(
        'Payment Recorded',
        `Receipt ${payment.receiptNumber} (${formatINR(payment.amountReceived)}) saved and allocated.`,
        [
          {
            text: 'View Receipt',
            onPress: () => navigation.replace('PaymentDetail', { paymentId: payment.id }),
          },
        ]
      );
    },
    onError: (err) => Alert.alert('Payment Failed', extractApiError(err).message),
  });

  const handleConfirm = () => {
    if (!farmerId) {
      Alert.alert('Select Farmer', 'Please choose a farmer first.');
      return;
    }
    if (!/^\d+(\.\d{1,2})?$/.test(amountReceived.trim()) || Number(amountReceived) <= 0) {
      Alert.alert('Invalid Amount', 'Enter a positive payment amount.');
      return;
    }
    payMutation.mutate();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
          <AppCard style={{ marginBottom: 12 }}>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted, flex: 1, marginRight: 8 }}>
                {voiceSummary ? `Voice: ${voiceSummary}` : 'Speak or enter payment details'}
              </Text>
              <VoiceMicButton onPress={() => setVoiceModalOpen(true)} />
            </View>
            <Text style={{ fontSize: 13, fontWeight: '600', color: colors.textSecondary, marginBottom: 6 }}>
              Farmer (किसान) *
            </Text>
            <TouchableOpacity
              onPress={() =>
                navigation.navigate('FarmerSearch', {
                  selectMode: true,
                  onSelectReturnTo: 'RecordPayment',
                })
              }
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: 13,
                borderRadius: 12,
                backgroundColor: colors.inputBg,
                borderWidth: 1,
                borderColor: colors.border,
                marginBottom: 12,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <User size={18} color={farmerId ? colors.primary : colors.textMuted} />
                <Text
                  style={{
                    fontSize: 15,
                    fontWeight: farmerId ? '700' : '400',
                    color: farmerId ? colors.text : colors.textMuted,
                  }}
                >
                  {farmerName || 'Tap to search farmer'}
                </Text>
              </View>
              <Search size={17} color={colors.primary} />
            </TouchableOpacity>

            {farmerQ.data ? (
              <AppCard tone="amber" style={{ marginBottom: 14 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View>
                    <Text style={{ fontSize: 11, color: colors.amber, fontWeight: '700' }}>
                      CURRENT OUTSTANDING BALANCE
                    </Text>
                    <Text style={{ fontSize: 22, fontWeight: '800', color: colors.amber, marginTop: 2 }}>
                      {formatINR(farmerQ.data.outstandingBalance)}
                    </Text>
                  </View>
                  {Number(farmerQ.data.outstandingBalance) > 0 ? (
                    <AppButton
                      title="Manual Allocate"
                      size="sm"
                      variant="amber"
                      icon={<CheckSquare size={14} color="#FFFFFF" />}
                      onPress={() =>
                        navigation.navigate('BulkAllocation', {
                          farmerId,
                          farmerName: farmerQ.data.name,
                        })
                      }
                    />
                  ) : null}
                </View>
              </AppCard>
            ) : null}

            <AppInput
              label="Payment Date (YYYY-MM-DD) *"
              value={paymentDate}
              onChangeText={setPaymentDate}
            />

            <AppInput
              label="Amount Received (₹) *"
              hindiHint="प्राप्त राशि"
              value={amountReceived}
              onChangeText={setAmountReceived}
              keyboardType="decimal-pad"
              placeholder="e.g. 2000"
              style={{ fontSize: 20, fontWeight: '800' }}
            />

            <Text style={{ fontSize: 13, fontWeight: '600', color: colors.textSecondary, marginBottom: 6 }}>
              Payment Method (भुगतान का तरीका) *
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              {PAYMENT_METHOD_OPTIONS.map((m) => {
                const active = paymentMethod === m.value;
                return (
                  <TouchableOpacity
                    key={m.value}
                    onPress={() => setPaymentMethod(m.value)}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 9,
                      borderRadius: 10,
                      backgroundColor: active ? colors.primary : colors.cardAlt,
                      borderWidth: 1,
                      borderColor: active ? colors.primary : colors.border,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: '700',
                        color: active ? '#FFFFFF' : colors.text,
                      }}
                    >
                      {m.label} ({m.hindi})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <AppInput
              label="Reference / UPI Transaction ID (optional)"
              value={reference}
              onChangeText={setReference}
              placeholder="e.g. UPI ref number"
            />
            <AppInput
              label="Notes (optional)"
              value={notes}
              onChangeText={setNotes}
              multiline
              placeholder="Optional remarks"
            />

            <Text style={{ fontSize: 12, color: colors.textMuted, marginBottom: 12 }}>
              Auto-allocates oldest unpaid work entries first inside a single database transaction.
              Use "Manual Allocate" to select specific work entries.
            </Text>

            <AppButton
              title="Confirm & Save Payment"
              size="lg"
              loading={payMutation.isPending}
              onPress={handleConfirm}
            />
          </AppCard>
        </ScrollView>
      </KeyboardAvoidingView>
      <VoiceAssistantModal
        visible={voiceModalOpen}
        mode="payment"
        title="Speak Payment Details"
        exampleText="Ramesh ne 2000 rupaye UPI se diya"
        onClose={() => setVoiceModalOpen(false)}
        onResult={(res: VoiceInterpretationResult) => {
          setVoiceSummary(res.englishText);
          const matches = res.extracted.matchedFarmers ?? [];
          if (matches.length === 1) {
            setFarmerId(matches[0].id);
            setFarmerName(matches[0].name);
          }
          if (res.extracted.amountReceived) setAmountReceived(res.extracted.amountReceived);
          if (res.extracted.paymentMethod) setPaymentMethod(res.extracted.paymentMethod);
          if (res.extracted.notes) setNotes(res.extracted.notes);
        }}
      />
    </SafeAreaView>
  );
}
