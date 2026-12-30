import React from 'react';
import { Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Edit3, Wallet } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { workApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { useTheme } from '../../context/ThemeContext';
import { formatINR } from '../../utils/money';
import { formatDisplayDate, getLandConditionLabel, getPaymentMethodLabel } from '../../utils/date';
import { AppCard } from '../../components/ui/AppCard';
import { AppButton } from '../../components/ui/AppButton';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ErrorState, SkeletonCard } from '../../components/ui/EmptyState';

type Props = NativeStackScreenProps<RootStackParamList, 'WorkDetail'>;

export function WorkDetailScreen({ navigation, route }: Props) {
  const { workId } = route.params;
  const { colors } = useTheme();
  const queryClient = useQueryClient();

  const q = useQuery({
    queryKey: ['work-detail', workId],
    queryFn: () => workApi.getById(workId),
  });

  const archiveMutation = useMutation({
    mutationFn: () => workApi.archive(workId, 'Archived from work details screen'),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['work-history'] });
      void queryClient.invalidateQueries({ queryKey: ['work-detail', workId] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      Alert.alert('Archived', 'Work entry archived safely.');
      navigation.goBack();
    },
    onError: (err) => Alert.alert('Cannot Archive', extractApiError(err).message),
  });

  if (q.isLoading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, padding: 16 }}>
        <SkeletonCard height={180} />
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

  const w = q.data;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        <AppCard style={{ marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontSize: 12, color: colors.textMuted, fontWeight: '600' }}>
              {w.workCode}
            </Text>
            <StatusBadge status={w.isArchived ? 'ARCHIVED' : w.paymentStatus} />
          </View>

          <TouchableOpacity
            onPress={() => navigation.navigate('FarmerProfile', { farmerId: w.farmerId })}
            style={{ marginTop: 6 }}
          >
            <Text style={{ fontSize: 21, fontWeight: '800', color: colors.primary }}>
              {w.farmerName}
            </Text>
          </TouchableOpacity>
          <Text style={{ fontSize: 14, color: colors.text, fontWeight: '600', marginTop: 4 }}>
            {w.workTypeName} • {getLandConditionLabel(w.landCondition)}
          </Text>

          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              marginTop: 14,
              paddingTop: 12,
              borderTopWidth: 1,
              borderTopColor: colors.border,
            }}
          >
            <View>
              <Text style={{ fontSize: 11, color: colors.textMuted }}>Charged</Text>
              <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>
                {formatINR(w.amountCharged)}
              </Text>
            </View>
            <View>
              <Text style={{ fontSize: 11, color: colors.textMuted }}>Paid</Text>
              <Text style={{ fontSize: 17, fontWeight: '800', color: colors.primary }}>
                {formatINR(w.amountPaid)}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontSize: 11, color: colors.textMuted }}>Pending</Text>
              <Text style={{ fontSize: 17, fontWeight: '800', color: colors.amber }}>
                {formatINR(w.pendingAmount)}
              </Text>
            </View>
          </View>
        </AppCard>

        <AppCard style={{ marginBottom: 12 }}>
          <DetailRow label="Work Date" value={formatDisplayDate(w.workDate)} colors={colors} />
          <DetailRow
            label="Duration"
            value={`${w.durationFormatted} (${w.decimalHours} hrs)`}
            colors={colors}
          />
          {w.rate ? <DetailRow label="Rate" value={formatINR(w.rate)} colors={colors} /> : null}
          {w.landArea ? (
            <DetailRow
              label="Land Area"
              value={`${w.landArea} ${w.landAreaUnit ?? ''}`}
              colors={colors}
            />
          ) : null}
          {w.notes ? <DetailRow label="Notes" value={w.notes} colors={colors} /> : null}
        </AppCard>

        {!w.isArchived ? (
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
            <AppButton
              title="Edit Work"
              variant="secondary"
              icon={<Edit3 size={15} color={colors.text} />}
              onPress={() => navigation.navigate('AddEditWork', { workId: w.id })}
              style={{ flex: 1 }}
            />
            {Number(w.pendingAmount) > 0 ? (
              <AppButton
                title="Collect Pay"
                variant="amber"
                icon={<Wallet size={15} color="#FFFFFF" />}
                onPress={() =>
                  navigation.navigate('BulkAllocation', {
                    farmerId: w.farmerId,
                    farmerName: w.farmerName,
                  })
                }
                style={{ flex: 1 }}
              />
            ) : null}
          </View>
        ) : null}

        <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 8 }}>
          Payment Allocations ({w.allocations?.length ?? 0})
        </Text>
        {(w.allocations ?? []).length === 0 ? (
          <AppCard style={{ marginBottom: 14 }}>
            <Text style={{ color: colors.textMuted, fontSize: 13, textAlign: 'center' }}>
              No payments allocated to this work entry yet.
            </Text>
          </AppCard>
        ) : (
          (w.allocations ?? []).map((a) => (
            <TouchableOpacity
              key={a.id}
              onPress={() => navigation.navigate('PaymentDetail', { paymentId: a.paymentId })}
              style={{ marginBottom: 8 }}
            >
              <AppCard>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View>
                    <Text style={{ fontWeight: '700', color: colors.text }}>
                      {a.payment.receiptNumber}
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.textMuted }}>
                      {formatDisplayDate(a.payment.paymentDate)} •{' '}
                      {getPaymentMethodLabel(a.payment.paymentMethod)}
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
          ))
        )}

        {!w.isArchived ? (
          <AppButton
            title="Archive Work Entry"
            variant="outline"
            size="sm"
            icon={<Archive size={14} color={colors.danger} />}
            style={{ borderColor: colors.danger, marginTop: 10 }}
            onPress={() =>
              Alert.alert(
                'Archive Work Entry?',
                'Entries with active payments cannot be archived until those payments are reversed.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Archive', style: 'destructive', onPress: () => archiveMutation.mutate() },
                ]
              )
            }
          />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function DetailRow({
  label,
  value,
  colors,
}: {
  label: string;
  value: string;
  colors: { textMuted: string; text: string; border: string };
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
      }}
    >
      <Text style={{ fontSize: 13, color: colors.textMuted }}>{label}</Text>
      <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text, maxWidth: '62%', textAlign: 'right' }}>
        {value}
      </Text>
    </View>
  );
}
