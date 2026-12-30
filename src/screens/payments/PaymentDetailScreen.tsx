import React, { useState } from 'react';
import { Alert, Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileDown, MessageCircle, RotateCcw } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { farmersApi, paymentsApi, settingsApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { useTheme } from '../../context/ThemeContext';
import { formatINR } from '../../utils/money';
import { formatDisplayDate, getPaymentMethodLabel } from '../../utils/date';
import { sharePaymentReceiptPdf } from '../../utils/pdf';
import { buildPaymentReceiptMessage, confirmAndShareMessage } from '../../utils/whatsapp';
import { AppCard } from '../../components/ui/AppCard';
import { AppButton } from '../../components/ui/AppButton';
import { AppInput } from '../../components/ui/AppInput';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ErrorState, SkeletonCard } from '../../components/ui/EmptyState';

type Props = NativeStackScreenProps<RootStackParamList, 'PaymentDetail'>;

export function PaymentDetailScreen({ navigation, route }: Props) {
  const { paymentId } = route.params;
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const [reverseModalOpen, setReverseModalOpen] = useState(false);
  const [reverseReason, setReverseReason] = useState('');
  const [pdfLoading, setPdfLoading] = useState(false);

  const q = useQuery({
    queryKey: ['payment-detail', paymentId],
    queryFn: () => paymentsApi.getById(paymentId),
  });

  const farmerQ = useQuery({
    queryKey: ['farmer', q.data?.farmerId],
    queryFn: () => farmersApi.getById(q.data!.farmerId),
    enabled: Boolean(q.data?.farmerId),
  });

  const settingsQ = useQuery({
    queryKey: ['settings'],
    queryFn: settingsApi.get,
  });

  const reverseMutation = useMutation({
    mutationFn: () => paymentsApi.reverse(paymentId, reverseReason.trim()),
    onSuccess: () => {
      setReverseModalOpen(false);
      setReverseReason('');
      void queryClient.invalidateQueries({ queryKey: ['payment-detail', paymentId] });
      void queryClient.invalidateQueries({ queryKey: ['payments'] });
      void queryClient.invalidateQueries({ queryKey: ['farmers'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['work-history'] });
      if (q.data?.farmerId) {
        void queryClient.invalidateQueries({ queryKey: ['farmer', q.data.farmerId] });
        void queryClient.invalidateQueries({ queryKey: ['farmer-work', q.data.farmerId] });
      }
      Alert.alert(
        'Payment Reversed',
        'Historical payment record preserved as REVERSED and balances recalculated.'
      );
    },
    onError: (err) => Alert.alert('Reversal Failed', extractApiError(err).message),
  });

  if (q.isLoading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, padding: 16 }}>
        <SkeletonCard height={160} />
      </SafeAreaView>
    );
  }

  if (q.isError || !q.data) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <ErrorState message={extractApiError(q.error).message} onRetry={() => q.refetch()} />
      </SafeAreaView>
    );
  }

  const p = q.data;

  const handleReceiptPdf = async () => {
    setPdfLoading(true);
    try {
      await sharePaymentReceiptPdf(
        p,
        settingsQ.data,
        farmerQ.data?.outstandingBalance ?? null
      );
    } catch (err) {
      Alert.alert('PDF Error', err instanceof Error ? err.message : 'Unable to generate receipt');
    } finally {
      setPdfLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        <AppCard tone={p.status === 'REVERSED' ? 'danger' : 'primary'} style={{ marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textSecondary }}>
              {p.receiptNumber}
            </Text>
            <StatusBadge status={p.status} />
          </View>
          <Text
            style={{
              fontSize: 32,
              fontWeight: '800',
              color: p.status === 'REVERSED' ? colors.danger : colors.primary,
              marginTop: 6,
            }}
          >
            {formatINR(p.amountReceived)}
          </Text>
          <TouchableOpacity
            onPress={() => navigation.navigate('FarmerProfile', { farmerId: p.farmerId })}
          >
            <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, marginTop: 4 }}>
              {p.farmer.name} ({p.farmer.farmerCode})
            </Text>
          </TouchableOpacity>
          <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 4 }}>
            {formatDisplayDate(p.paymentDate)} • {getPaymentMethodLabel(p.paymentMethod)}
            {p.reference ? ` • Ref: ${p.reference}` : ''}
          </Text>
          {p.reversalReason ? (
            <Text style={{ fontSize: 12, color: colors.danger, marginTop: 8, fontWeight: '600' }}>
              Reversal Reason: {p.reversalReason}
            </Text>
          ) : null}
        </AppCard>

        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
          <AppButton
            title="Receipt PDF"
            loading={pdfLoading}
            icon={<FileDown size={16} color="#FFFFFF" />}
            onPress={handleReceiptPdf}
            style={{ flex: 1 }}
          />
          <AppButton
            title="WhatsApp"
            variant="outline"
            icon={<MessageCircle size={16} color={colors.primary} />}
            onPress={() =>
              confirmAndShareMessage({
                title: 'Share Payment Receipt',
                message: buildPaymentReceiptMessage(p, farmerQ.data?.outstandingBalance),
                phone: farmerQ.data?.phone,
              })
            }
            style={{ flex: 1 }}
          />
        </View>

        <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 8 }}>
          Allocated Work Entries ({p.allocations.length})
        </Text>
        {p.allocations.map((a) => (
          <TouchableOpacity
            key={a.id}
            onPress={() => navigation.navigate('WorkDetail', { workId: a.workEntryId })}
            style={{ marginBottom: 8 }}
          >
            <AppCard>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View>
                  <Text style={{ fontWeight: '700', color: colors.text }}>
                    {a.workEntry.workTypeName} ({a.workEntry.workCode})
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.textMuted }}>
                    {formatDisplayDate(a.workEntry.workDate)} • Charged{' '}
                    {formatINR(a.workEntry.amountCharged)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text
                    style={{
                      fontWeight: '800',
                      color: a.isReversed ? colors.danger : colors.primary,
                    }}
                  >
                    {formatINR(a.allocatedAmount)}
                  </Text>
                  {a.isReversed ? <StatusBadge status="REVERSED" /> : null}
                </View>
              </View>
            </AppCard>
          </TouchableOpacity>
        ))}

        {p.status === 'ACTIVE' ? (
          <AppButton
            title="Reverse Payment (Audit-Safe)"
            variant="outline"
            size="sm"
            icon={<RotateCcw size={14} color={colors.danger} />}
            style={{ borderColor: colors.danger, marginTop: 18 }}
            onPress={() => setReverseModalOpen(true)}
          />
        ) : null}
      </ScrollView>

      <Modal visible={reverseModalOpen} transparent animationType="fade">
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.55)',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <View style={{ backgroundColor: colors.card, borderRadius: 18, padding: 18 }}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 6 }}>
              Reverse Payment?
            </Text>
            <Text style={{ fontSize: 13, color: colors.textMuted, marginBottom: 14 }}>
              This will NOT delete the record. It marks the payment as REVERSED and restores the
              outstanding balance on allocated work entries.
            </Text>
            <AppInput
              label="Reason for reversal *"
              value={reverseReason}
              onChangeText={setReverseReason}
              multiline
              placeholder="e.g. Entered wrong amount or bounced transfer"
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <AppButton
                title="Cancel"
                variant="secondary"
                onPress={() => setReverseModalOpen(false)}
                style={{ flex: 1 }}
              />
              <AppButton
                title="Confirm Reversal"
                variant="danger"
                loading={reverseMutation.isPending}
                onPress={() => {
                  if (reverseReason.trim().length < 3) {
                    Alert.alert('Reason Required', 'Please enter a brief reversal reason.');
                    return;
                  }
                  reverseMutation.mutate();
                }}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
