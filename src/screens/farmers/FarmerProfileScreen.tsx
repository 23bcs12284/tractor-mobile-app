import React, { useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  CheckSquare,
  Edit3,
  FileText,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Wallet,
} from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { farmersApi, settingsApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { useTheme } from '../../context/ThemeContext';
import { formatINR } from '../../utils/money';
import { formatDisplayDate, getPaymentMethodLabel } from '../../utils/date';
import { buildBalanceSummaryMessage, confirmAndShareMessage } from '../../utils/whatsapp';
import { AppCard } from '../../components/ui/AppCard';
import { AppButton } from '../../components/ui/AppButton';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ErrorState, SkeletonCard } from '../../components/ui/EmptyState';

type Props = NativeStackScreenProps<RootStackParamList, 'FarmerProfile'>;

export function FarmerProfileScreen({ navigation, route }: Props) {
  const { farmerId } = route.params;
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'work' | 'payments'>('work');

  const farmerQ = useQuery({
    queryKey: ['farmer', farmerId],
    queryFn: () => farmersApi.getById(farmerId),
  });
  const workQ = useQuery({
    queryKey: ['farmer-work', farmerId],
    queryFn: () => farmersApi.work(farmerId, { limit: 50 }),
  });
  const payQ = useQuery({
    queryKey: ['farmer-payments', farmerId],
    queryFn: () => farmersApi.payments(farmerId, { limit: 50 }),
  });
  const settingsQ = useQuery({
    queryKey: ['settings'],
    queryFn: settingsApi.get,
  });

  const archiveMutation = useMutation({
    mutationFn: () => farmersApi.archive(farmerId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['farmers'] });
      void queryClient.invalidateQueries({ queryKey: ['farmer', farmerId] });
      Alert.alert('Archived', 'Farmer archived safely. All historical records remain preserved.');
      navigation.goBack();
    },
    onError: (err) => Alert.alert('Error', extractApiError(err).message),
  });

  const farmer = farmerQ.data;
  const refreshing = farmerQ.isRefetching || workQ.isRefetching || payQ.isRefetching;

  const onRefresh = () => {
    void farmerQ.refetch();
    void workQ.refetch();
    void payQ.refetch();
  };

  if (farmerQ.isLoading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, padding: 16 }}>
        <SkeletonCard height={140} />
        <SkeletonCard height={90} />
        <SkeletonCard height={90} />
      </SafeAreaView>
    );
  }

  if (farmerQ.isError || !farmer) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <ErrorState
          message={extractApiError(farmerQ.error).message}
          onRetry={onRefresh}
        />
      </SafeAreaView>
    );
  }

  const hasPending = Number(farmer.outstandingBalance) > 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      >
        {/* Header Card */}
        <AppCard style={{ marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 21, fontWeight: '800', color: colors.text }}>
                {farmer.name}
              </Text>
              <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                ID: {farmer.farmerCode}
              </Text>
              {farmer.phone ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 }}>
                  <Phone size={13} color={colors.textMuted} />
                  <Text style={{ fontSize: 13, color: colors.textSecondary }}>{farmer.phone}</Text>
                </View>
              ) : null}
              {farmer.village || farmer.address ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 }}>
                  <MapPin size={13} color={colors.textMuted} />
                  <Text style={{ fontSize: 13, color: colors.textSecondary }}>
                    {[farmer.village, farmer.address].filter(Boolean).join(', ')}
                  </Text>
                </View>
              ) : null}
            </View>
            <TouchableOpacity
              onPress={() => navigation.navigate('AddEditFarmer', { farmerId })}
              style={{
                padding: 8,
                borderRadius: 10,
                backgroundColor: colors.cardAlt,
              }}
            >
              <Edit3 size={18} color={colors.text} />
            </TouchableOpacity>
          </View>

          {/* Financial Summary Strip */}
          <View
            style={{
              flexDirection: 'row',
              marginTop: 14,
              paddingTop: 12,
              borderTopWidth: 1,
              borderTopColor: colors.border,
              justifyContent: 'space-between',
            }}
          >
            <View>
              <Text style={{ fontSize: 11, color: colors.textMuted }}>Total Billed</Text>
              <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>
                {formatINR(farmer.totalBilled)}
              </Text>
            </View>
            <View>
              <Text style={{ fontSize: 11, color: colors.textMuted }}>Received</Text>
              <Text style={{ fontSize: 16, fontWeight: '800', color: colors.primary }}>
                {formatINR(farmer.totalReceived)}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontSize: 11, color: colors.textMuted }}>Outstanding</Text>
              <Text
                style={{
                  fontSize: 18,
                  fontWeight: '800',
                  color: hasPending ? colors.amber : colors.primary,
                }}
              >
                {formatINR(farmer.outstandingBalance)}
              </Text>
            </View>
          </View>

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
            <Text style={{ fontSize: 11, color: colors.textMuted }}>
              Last work: {formatDisplayDate(farmer.lastWorkDate)}
            </Text>
            <Text style={{ fontSize: 11, color: colors.textMuted }}>
              Last payment: {formatDisplayDate(farmer.lastPaymentDate)}
            </Text>
          </View>
        </AppCard>

        {/* Primary Action Buttons */}
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
          <AppButton
            title="Add Work"
            size="sm"
            icon={<Plus size={15} color="#FFFFFF" />}
            onPress={() =>
              navigation.navigate('AddEditWork', { farmerId, farmerName: farmer.name })
            }
            style={{ flex: 1 }}
          />
          <AppButton
            title="Record Pay"
            size="sm"
            variant="amber"
            icon={<Wallet size={15} color="#FFFFFF" />}
            onPress={() =>
              navigation.navigate('RecordPayment', { farmerId, farmerName: farmer.name })
            }
            style={{ flex: 1 }}
          />
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
          {hasPending ? (
            <AppButton
              title="Bulk Allocate"
              size="sm"
              variant="outline"
              icon={<CheckSquare size={15} color={colors.primary} />}
              onPress={() =>
                navigation.navigate('BulkAllocation', { farmerId, farmerName: farmer.name })
              }
              style={{ flex: 1 }}
            />
          ) : null}
          <AppButton
            title="Statement PDF"
            size="sm"
            variant="secondary"
            icon={<FileText size={15} color={colors.text} />}
            onPress={() =>
              navigation.navigate('FarmerStatement', { farmerId, farmerName: farmer.name })
            }
            style={{ flex: 1 }}
          />
          <AppButton
            title="WhatsApp"
            size="sm"
            variant="secondary"
            icon={<MessageCircle size={15} color={colors.primary} />}
            onPress={() =>
              confirmAndShareMessage({
                title: 'Share Balance Summary',
                message: buildBalanceSummaryMessage(farmer, settingsQ.data?.businessName),
                phone: farmer.phone,
              })
            }
            style={{ flex: 1 }}
          />
        </View>

        {/* History Tabs */}
        <View
          style={{
            flexDirection: 'row',
            backgroundColor: colors.cardAlt,
            borderRadius: 12,
            padding: 4,
            marginBottom: 12,
          }}
        >
          {(['work', 'payments'] as const).map((t) => {
            const active = tab === t;
            return (
              <TouchableOpacity
                key={t}
                onPress={() => setTab(t)}
                style={{
                  flex: 1,
                  paddingVertical: 9,
                  borderRadius: 9,
                  backgroundColor: active ? colors.card : 'transparent',
                  alignItems: 'center',
                }}
              >
                <Text
                  style={{
                    fontWeight: '700',
                    fontSize: 13,
                    color: active ? colors.text : colors.textMuted,
                  }}
                >
                  {t === 'work'
                    ? `Work History (${farmer.totalWorkEntries})`
                    : `Payments (${payQ.data?.meta?.total ?? 0})`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {tab === 'work' ? (
          (workQ.data?.data ?? []).length === 0 ? (
            <AppCard>
              <Text style={{ textAlign: 'center', color: colors.textMuted, fontSize: 13 }}>
                No work recorded for this farmer yet.
              </Text>
            </AppCard>
          ) : (
            (workQ.data?.data ?? []).map((w) => (
              <TouchableOpacity
                key={w.id}
                onPress={() => navigation.navigate('WorkDetail', { workId: w.id })}
                style={{ marginBottom: 8 }}
              >
                <AppCard>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>
                        {w.workTypeName}
                      </Text>
                      <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                        {formatDisplayDate(w.workDate)} • {w.durationFormatted} • {w.landCondition}
                      </Text>
                      <Text style={{ fontSize: 11, color: colors.textSecondary, marginTop: 3 }}>
                        Paid: {formatINR(w.amountPaid)} • Pending: {formatINR(w.pendingAmount)}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 5 }}>
                      <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>
                        {formatINR(w.amountCharged)}
                      </Text>
                      <StatusBadge status={w.paymentStatus} />
                    </View>
                  </View>
                </AppCard>
              </TouchableOpacity>
            ))
          )
        ) : (payQ.data?.data ?? []).length === 0 ? (
          <AppCard>
            <Text style={{ textAlign: 'center', color: colors.textMuted, fontSize: 13 }}>
              No payments recorded for this farmer yet.
            </Text>
          </AppCard>
        ) : (
          (payQ.data?.data ?? []).map((p) => (
            <TouchableOpacity
              key={p.id}
              onPress={() => navigation.navigate('PaymentDetail', { paymentId: p.id })}
              style={{ marginBottom: 8 }}
            >
              <AppCard>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>
                      {p.receiptNumber}
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                      {formatDisplayDate(p.paymentDate)} • {getPaymentMethodLabel(p.paymentMethod)}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text
                      style={{
                        fontSize: 15,
                        fontWeight: '800',
                        color: p.status === 'REVERSED' ? colors.danger : colors.primary,
                      }}
                    >
                      {formatINR(p.amountReceived)}
                    </Text>
                    <StatusBadge status={p.status} />
                  </View>
                </View>
              </AppCard>
            </TouchableOpacity>
          ))
        )}

        {/* Archive Farmer (Safe Soft Delete) */}
        {!farmer.isArchived ? (
          <AppButton
            title="Archive Farmer"
            variant="outline"
            size="sm"
            icon={<Archive size={14} color={colors.danger} />}
            style={{ marginTop: 18, borderColor: colors.danger }}
            onPress={() =>
              Alert.alert(
                'Archive Farmer?',
                'This farmer will be hidden from active lists, but all historical work and payment records will be kept safely.',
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
