import React, { useMemo, useState } from 'react';
import {
  Alert,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Decimal from 'decimal.js';
import { CheckSquare, Square, Wand2 } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { farmersApi, paymentsApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { PaymentMethod } from '../../types/api';
import { useTheme } from '../../context/ThemeContext';
import { formatINR, generateIdempotencyKey, moneyAdd, moneySub, toDec } from '../../utils/money';
import { formatDisplayDate, getTodayISO, PAYMENT_METHOD_OPTIONS } from '../../utils/date';
import { AppCard } from '../../components/ui/AppCard';
import { AppInput } from '../../components/ui/AppInput';
import { AppButton } from '../../components/ui/AppButton';
import { EmptyState, ErrorState, SkeletonCard } from '../../components/ui/EmptyState';

type Props = NativeStackScreenProps<RootStackParamList, 'BulkAllocation'>;

export function BulkAllocationScreen({ navigation, route }: Props) {
  const { farmerId, farmerName } = route.params;
  const { colors } = useTheme();
  const queryClient = useQueryClient();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [allocMap, setAllocMap] = useState<Record<string, string>>({});
  const [amountReceived, setAmountReceived] = useState('');
  const [paymentDate, setPaymentDate] = useState(getTodayISO());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [idempotencyKey] = useState(() => generateIdempotencyKey('bulk'));

  const workQ = useQuery({
    queryKey: ['farmer-outstanding-work', farmerId],
    queryFn: () => farmersApi.work(farmerId, { paymentStatus: 'OUTSTANDING', limit: 100 }),
  });

  const outstandingItems = useMemo(
    () => (workQ.data?.data ?? []).filter((w) => toDec(w.pendingAmount).greaterThan(0)),
    [workQ.data]
  );

  const selectedItems = useMemo(
    () => outstandingItems.filter((w) => selectedIds.includes(w.id)),
    [outstandingItems, selectedIds]
  );

  const totalSelectedPending = useMemo(
    () => moneyAdd(...selectedItems.map((i) => i.pendingAmount)),
    [selectedItems]
  );

  const totalAllocated = useMemo(
    () => moneyAdd(...selectedIds.map((id) => allocMap[id] || '0')),
    [selectedIds, allocMap]
  );

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        const nextAlloc = { ...allocMap };
        delete nextAlloc[id];
        setAllocMap(nextAlloc);
        return prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
  };

  const selectAll = () => {
    if (selectedIds.length === outstandingItems.length) {
      setSelectedIds([]);
      setAllocMap({});
    } else {
      setSelectedIds(outstandingItems.map((w) => w.id));
    }
  };

  /** Auto-splits amountReceived oldest-first across selected entries using Decimal math. */
  const handleAutoSplit = () => {
    if (selectedItems.length === 0) {
      Alert.alert('Select Work Entries', 'Please check at least one outstanding work entry first.');
      return;
    }
    const amt = toDec(amountReceived);
    if (amt.lessThanOrEqualTo(0)) {
      Alert.alert('Enter Amount', 'Enter the amount received first, then tap Auto-Split.');
      return;
    }
    const ordered = [...selectedItems].sort((a, b) => a.workDate.localeCompare(b.workDate));
    let remaining = amt.toDecimalPlaces(2);
    const nextMap: Record<string, string> = {};
    for (const item of ordered) {
      if (remaining.lessThanOrEqualTo(0)) {
        nextMap[item.id] = '0.00';
        continue;
      }
      const pending = toDec(item.pendingAmount);
      const alloc = Decimal.min(remaining, pending).toDecimalPlaces(2);
      nextMap[item.id] = alloc.toFixed(2);
      remaining = remaining.minus(alloc);
    }
    setAllocMap(nextMap);
  };

  const submitMutation = useMutation({
    mutationFn: () => {
      const allocations = selectedIds
        .map((id) => ({
          workEntryId: id,
          allocatedAmount: toDec(allocMap[id] || '0').toFixed(2),
        }))
        .filter((a) => toDec(a.allocatedAmount).greaterThan(0));

      return paymentsApi.allocate({
        farmerId,
        paymentDate: paymentDate.trim(),
        amountReceived: toDec(amountReceived).toFixed(2),
        paymentMethod,
        reference: reference.trim() || null,
        notes: notes.trim() || null,
        idempotencyKey,
        allocations,
      });
    },
    onSuccess: async (payment) => {
      Vibration.vibrate(40);
      void queryClient.invalidateQueries({ queryKey: ['payments'] });
      void queryClient.invalidateQueries({ queryKey: ['farmers'] });
      void queryClient.invalidateQueries({ queryKey: ['farmer', farmerId] });
      void queryClient.invalidateQueries({ queryKey: ['farmer-work', farmerId] });
      void queryClient.invalidateQueries({ queryKey: ['farmer-outstanding-work', farmerId] });
      void queryClient.invalidateQueries({ queryKey: ['farmer-payments', farmerId] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['work-history'] });

      Alert.alert(
        'Allocation Confirmed',
        `Receipt ${payment.receiptNumber} saved in one transaction.`,
        [
          {
            text: 'View Receipt',
            onPress: () => navigation.replace('PaymentDetail', { paymentId: payment.id }),
          },
        ]
      );
    },
    onError: (err) => Alert.alert('Allocation Rejected', extractApiError(err).message),
  });

  const handleConfirm = () => {
    const received = toDec(amountReceived);
    if (selectedIds.length === 0) {
      Alert.alert('Select Entries', 'Check at least one work entry to allocate payment.');
      return;
    }
    if (received.lessThanOrEqualTo(0)) {
      Alert.alert('Invalid Amount', 'Enter a valid amount received.');
      return;
    }
    if (received.greaterThan(toDec(totalSelectedPending))) {
      Alert.alert(
        'Exceeds Selected Outstanding',
        `Amount received (${formatINR(received.toFixed(2))}) exceeds total selected pending (${formatINR(totalSelectedPending)}).`
      );
      return;
    }
    for (const item of selectedItems) {
      const alloc = toDec(allocMap[item.id] || '0');
      if (alloc.greaterThan(toDec(item.pendingAmount))) {
        Alert.alert(
          'Over-Allocation',
          `${item.workCode} allocation exceeds its pending balance (${formatINR(item.pendingAmount)}).`
        );
        return;
      }
    }
    if (!toDec(totalAllocated).equals(received)) {
      Alert.alert(
        'Allocation Mismatch',
        `Total allocated (${formatINR(totalAllocated)}) must equal amount received (${formatINR(received.toFixed(2))}).\n\nTap "Auto-Split" or adjust individual entry amounts.`
      );
      return;
    }
    submitMutation.mutate();
  };

  if (workQ.isLoading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, padding: 16 }}>
        <SkeletonCard height={100} />
        <SkeletonCard height={90} />
        <SkeletonCard height={90} />
      </SafeAreaView>
    );
  }

  if (workQ.isError) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <ErrorState message={extractApiError(workQ.error).message} onRetry={() => workQ.refetch()} />
      </SafeAreaView>
    );
  }

  const remainingAfter = moneySub(totalSelectedPending, totalAllocated);
  const diff = moneySub(amountReceived || '0', totalAllocated);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 36 }}>
        <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{farmerName}</Text>
        <Text style={{ fontSize: 12, color: colors.textMuted, marginBottom: 12 }}>
          Select outstanding work entries, enter amount received, then preview & confirm.
        </Text>

        {outstandingItems.length === 0 ? (
          <EmptyState
            title="All settled!"
            message="This farmer has no pending work entries to allocate."
            actionLabel="Go Back"
            onAction={() => navigation.goBack()}
          />
        ) : (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textSecondary }}>
                OUTSTANDING WORK ({outstandingItems.length})
              </Text>
              <TouchableOpacity onPress={selectAll}>
                <Text style={{ fontSize: 12, color: colors.primary, fontWeight: '700' }}>
                  {selectedIds.length === outstandingItems.length ? 'Clear All' : 'Select All'}
                </Text>
              </TouchableOpacity>
            </View>

            {outstandingItems.map((item) => {
              const checked = selectedIds.includes(item.id);
              const allocVal = allocMap[item.id] ?? '';
              const afterVal = moneySub(item.pendingAmount, allocVal || '0');
              return (
                <AppCard
                  key={item.id}
                  style={{
                    marginBottom: 8,
                    borderColor: checked ? colors.primary : colors.border,
                    borderWidth: checked ? 1.5 : 1,
                  }}
                >
                  <TouchableOpacity
                    onPress={() => toggleItem(item.id)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
                  >
                    {checked ? (
                      <CheckSquare size={22} color={colors.primary} />
                    ) : (
                      <Square size={22} color={colors.textMuted} />
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>
                        {item.workTypeName} ({item.workCode})
                      </Text>
                      <Text style={{ fontSize: 12, color: colors.textMuted }}>
                        {formatDisplayDate(item.workDate)} • Charged {formatINR(item.amountCharged)}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={{ fontSize: 10, color: colors.textMuted }}>Pending</Text>
                      <Text style={{ fontSize: 15, fontWeight: '800', color: colors.amber }}>
                        {formatINR(item.pendingAmount)}
                      </Text>
                    </View>
                  </TouchableOpacity>

                  {checked ? (
                    <View
                      style={{
                        marginTop: 10,
                        paddingTop: 10,
                        borderTopWidth: 1,
                        borderTopColor: colors.border,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <Text style={{ fontSize: 12, color: colors.textSecondary, flex: 1 }}>
                        Allocate (₹)
                      </Text>
                      <TextInput
                        value={allocVal}
                        onChangeText={(txt) =>
                          setAllocMap((prev) => ({ ...prev, [item.id]: txt }))
                        }
                        keyboardType="decimal-pad"
                        placeholder="0.00"
                        placeholderTextColor={colors.textMuted}
                        style={{
                          width: 110,
                          borderWidth: 1,
                          borderColor: colors.border,
                          borderRadius: 8,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          color: colors.text,
                          backgroundColor: colors.inputBg,
                          fontWeight: '700',
                          textAlign: 'right',
                        }}
                      />
                      <Text
                        style={{
                          fontSize: 11,
                          color: Number(afterVal) < 0 ? colors.danger : colors.textMuted,
                          width: 82,
                          textAlign: 'right',
                        }}
                      >
                        Left: {formatINR(afterVal)}
                      </Text>
                    </View>
                  ) : null}
                </AppCard>
              );
            })}

            {/* Amount & Auto-Split */}
            <AppCard style={{ marginTop: 10, marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 }}>
                <Text style={{ fontSize: 13, color: colors.textMuted }}>Selected Pending Total</Text>
                <Text style={{ fontSize: 16, fontWeight: '800', color: colors.amber }}>
                  {formatINR(totalSelectedPending)}
                </Text>
              </View>

              <AppInput
                label="Amount Received (₹) *"
                value={amountReceived}
                onChangeText={setAmountReceived}
                keyboardType="decimal-pad"
                placeholder="e.g. 2000"
                style={{ fontSize: 18, fontWeight: '800' }}
              />

              <AppButton
                title="Auto-Split Oldest First"
                variant="outline"
                size="sm"
                icon={<Wand2 size={15} color={colors.primary} />}
                onPress={handleAutoSplit}
                style={{ marginBottom: 14 }}
              />

              <AppInput
                label="Payment Date (YYYY-MM-DD)"
                value={paymentDate}
                onChangeText={setPaymentDate}
              />

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                {PAYMENT_METHOD_OPTIONS.map((m) => {
                  const active = paymentMethod === m.value;
                  return (
                    <TouchableOpacity
                      key={m.value}
                      onPress={() => setPaymentMethod(m.value)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        borderRadius: 9,
                        backgroundColor: active ? colors.primary : colors.cardAlt,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '700',
                          color: active ? '#FFFFFF' : colors.text,
                        }}
                      >
                        {m.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <AppInput label="Reference (optional)" value={reference} onChangeText={setReference} />
              <AppInput label="Notes (optional)" value={notes} onChangeText={setNotes} />
            </AppCard>

            {/* Allocation Preview Card */}
            <AppCard tone="primary" style={{ marginBottom: 14 }}>
              <Text style={{ fontSize: 12, fontWeight: '800', color: colors.primary, marginBottom: 6 }}>
                ALLOCATION PREVIEW
              </Text>
              <PreviewRow label="Amount Received" value={formatINR(amountReceived || '0')} colors={colors} />
              <PreviewRow label="Total Allocated" value={formatINR(totalAllocated)} colors={colors} />
              <PreviewRow
                label="Remaining Difference"
                value={formatINR(diff)}
                valueColor={Number(diff) === 0 ? colors.primary : colors.danger}
                colors={colors}
              />
              <PreviewRow
                label="Pending After Payment"
                value={formatINR(remainingAfter)}
                valueColor={colors.amber}
                colors={colors}
              />
            </AppCard>

            <AppButton
              title="Confirm Payment & Save Transaction"
              size="lg"
              loading={submitMutation.isPending}
              onPress={handleConfirm}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function PreviewRow({
  label,
  value,
  valueColor,
  colors,
}: {
  label: string;
  value: string;
  valueColor?: string;
  colors: { textSecondary: string; text: string };
}) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
      <Text style={{ fontSize: 13, color: colors.textSecondary }}>{label}</Text>
      <Text style={{ fontSize: 14, fontWeight: '800', color: valueColor ?? colors.text }}>
        {value}
      </Text>
    </View>
  );
}
