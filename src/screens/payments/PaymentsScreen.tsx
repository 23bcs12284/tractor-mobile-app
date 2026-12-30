import React, { useState } from 'react';
import {
  FlatList,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { IndianRupee, Plus } from 'lucide-react-native';
import { paymentsApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { DateFilterValue } from '../../types/api';
import { useTheme } from '../../context/ThemeContext';
import { formatINR } from '../../utils/money';
import { formatDisplayDate, getPaymentMethodLabel } from '../../utils/date';
import { AppCard } from '../../components/ui/AppCard';
import { DateFilterBar } from '../../components/ui/DateFilterBar';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState, ErrorState, SkeletonCard } from '../../components/ui/EmptyState';
import { OfflineBanner } from '../../components/ui/OfflineBanner';
import { RootStackParamList } from '../../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function PaymentsScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({});
  const [status, setStatus] = useState<'ACTIVE' | 'REVERSED' | 'ALL'>('ACTIVE');

  const q = useInfiniteQuery({
    queryKey: ['payments', dateFilter, status],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      paymentsApi.list({
        ...dateFilter,
        status,
        page: pageParam,
        limit: 20,
      }),
    getNextPageParam: (last) => (last.meta?.hasNextPage ? last.meta.page + 1 : undefined),
  });

  const payments = q.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <OfflineBanner />
      <View
        style={{
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: 6,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }}>
          Payments (भुगतान)
        </Text>
        <TouchableOpacity
          onPress={() => navigation.navigate('RecordPayment')}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            backgroundColor: colors.primary,
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: 10,
          }}
        >
          <Plus size={16} color="#FFFFFF" />
          <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}>Record Pay</Text>
        </TouchableOpacity>
      </View>

      <DateFilterBar value={dateFilter} onChange={setDateFilter} />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingVertical: 6 }}
      >
        {(['ACTIVE', 'REVERSED', 'ALL'] as const).map((s) => {
          const active = status === s;
          return (
            <TouchableOpacity
              key={s}
              onPress={() => setStatus(s)}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 999,
                backgroundColor: active ? colors.primaryDark : colors.card,
                borderWidth: 1,
                borderColor: active ? colors.primaryDark : colors.border,
              }}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '600',
                  color: active ? '#FFFFFF' : colors.textSecondary,
                }}
              >
                {s === 'ACTIVE' ? 'Active' : s === 'REVERSED' ? 'Reversed' : 'All'}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {q.isLoading ? (
        <View style={{ padding: 16 }}>
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </View>
      ) : q.isError ? (
        <ErrorState message={extractApiError(q.error).message} onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          data={payments}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 30, flexGrow: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={q.isRefetching && !q.isFetchingNextPage}
              onRefresh={() => { void q.refetch(); }}
            />
          }
          onEndReached={() => {
            if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
          }}
          ListEmptyComponent={
            <EmptyState
              icon={<IndianRupee size={28} color={colors.textMuted} />}
              title="No payments found"
              message="Record a payment to track farmer collections and allocate against pending work."
              actionLabel="Record Payment"
              onAction={() => navigation.navigate('RecordPayment')}
            />
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              onPress={() => navigation.navigate('PaymentDetail', { paymentId: item.id })}
              style={{ marginBottom: 10 }}
            >
              <AppCard>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>
                      {item.farmer.name}
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                      {item.receiptNumber} • {getPaymentMethodLabel(item.paymentMethod)}
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.textSecondary, marginTop: 2 }}>
                      {formatDisplayDate(item.paymentDate)} • {item.allocations.length} allocation(s)
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text
                      style={{
                        fontSize: 16,
                        fontWeight: '800',
                        color: item.status === 'REVERSED' ? colors.danger : colors.primary,
                      }}
                    >
                      {item.status === 'REVERSED' ? '' : '+'}
                      {formatINR(item.amountReceived)}
                    </Text>
                    <StatusBadge status={item.status} />
                  </View>
                </View>
              </AppCard>
            </TouchableOpacity>
          )}
        />
      )}
    </SafeAreaView>
  );
}
