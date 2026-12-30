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
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Search } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { workApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { DateFilterValue } from '../../types/api';
import { useTheme } from '../../context/ThemeContext';
import { formatINR } from '../../utils/money';
import { formatDisplayDate, getLandConditionLabel } from '../../utils/date';
import { AppCard } from '../../components/ui/AppCard';
import { AppInput } from '../../components/ui/AppInput';
import { DateFilterBar } from '../../components/ui/DateFilterBar';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState, ErrorState, SkeletonCard } from '../../components/ui/EmptyState';
import { VoiceMicButton } from '../../components/voice/VoiceMicButton';
import { VoiceAssistantModal } from '../../components/voice/VoiceAssistantModal';

type Props = NativeStackScreenProps<RootStackParamList, 'WorkHistory'>;
type PayFilter = 'ALL' | 'UNPAID' | 'PARTIALLY_PAID' | 'PAID';

export function WorkHistoryScreen({ navigation, route }: Props) {
  const { colors } = useTheme();
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({});
  const [statusFilter, setStatusFilter] = useState<PayFilter>(
    route.params?.paymentStatus === 'OUTSTANDING'
      ? 'UNPAID'
      : (route.params?.paymentStatus ?? 'ALL')
  );
  const [search, setSearch] = useState('');
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);

  const q = useInfiniteQuery({
    queryKey: ['work-history', dateFilter, statusFilter, search, route.params?.farmerId],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      workApi.list({
        ...dateFilter,
        page: pageParam,
        limit: 20,
        farmerId: route.params?.farmerId,
        paymentStatus: statusFilter === 'ALL' ? undefined : statusFilter,
        search: search.trim() || undefined,
      }),
    getNextPageParam: (last) => (last.meta?.hasNextPage ? last.meta.page + 1 : undefined),
  });

  const items = q.data?.pages.flatMap((p) => p.data) ?? [];

  const statusChips: Array<{ key: PayFilter; label: string }> = [
    { key: 'ALL', label: 'All' },
    { key: 'UNPAID', label: 'Unpaid' },
    { key: 'PARTIALLY_PAID', label: 'Partial' },
    { key: 'PAID', label: 'Paid' },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <DateFilterBar value={dateFilter} onChange={setDateFilter} />

      <View style={{ paddingHorizontal: 16, paddingTop: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
          <AppInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search farmer, work type, or code..."
            leftIcon={<Search size={17} color={colors.textMuted} />}
            containerStyle={{ flex: 1, marginBottom: 8 }}
          />
          <View style={{ paddingTop: 5 }}>
            <VoiceMicButton onPress={() => setVoiceModalOpen(true)} />
          </View>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingBottom: 8 }}
        >
          {statusChips.map((c) => {
            const active = statusFilter === c.key;
            return (
              <TouchableOpacity
                key={c.key}
                onPress={() => setStatusFilter(c.key)}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 999,
                  backgroundColor: active ? colors.primary : colors.card,
                  borderWidth: 1,
                  borderColor: active ? colors.primary : colors.border,
                }}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '600',
                    color: active ? '#FFFFFF' : colors.textSecondary,
                  }}
                >
                  {c.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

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
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 28, flexGrow: 1 }}
          refreshControl={
            <RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => { void q.refetch(); }} />
          }
          onEndReached={() => {
            if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
          }}
          ListEmptyComponent={
            <EmptyState
              title="No work entries found"
              message="Try adjusting the date range or payment status filter."
              actionLabel="Add Work Entry"
              onAction={() => navigation.navigate('AddEditWork')}
            />
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              onPress={() => navigation.navigate('WorkDetail', { workId: item.id })}
              style={{ marginBottom: 10 }}
            >
              <AppCard>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>
                      {item.farmerName}
                    </Text>
                    <Text style={{ fontSize: 13, color: colors.textSecondary, marginTop: 2 }}>
                      {item.workTypeName} • {getLandConditionLabel(item.landCondition)}
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                      {formatDisplayDate(item.workDate)} • {item.durationFormatted} • {item.workCode}
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.textSecondary, marginTop: 4 }}>
                      Paid: {formatINR(item.amountPaid)} • Pending: {formatINR(item.pendingAmount)}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 6 }}>
                    <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>
                      {formatINR(item.amountCharged)}
                    </Text>
                    <StatusBadge status={item.paymentStatus} />
                  </View>
                </View>
              </AppCard>
            </TouchableOpacity>
          )}
        />
      )}
      <VoiceAssistantModal
        visible={voiceModalOpen}
        mode="search"
        title="Voice Search Work History"
        exampleText="Ramesh rotavator"
        onClose={() => setVoiceModalOpen(false)}
        onResult={(res) => {
          const nextQ = res.extracted.searchQuery || res.englishText;
          if (nextQ) setSearch(nextQ);
        }}
      />
    </SafeAreaView>
  );
}
