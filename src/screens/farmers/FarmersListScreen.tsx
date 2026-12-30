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
import { MapPin, Phone, Plus, Search, Users } from 'lucide-react-native';
import { farmersApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { useTheme } from '../../context/ThemeContext';
import { formatINR } from '../../utils/money';
import { AppCard } from '../../components/ui/AppCard';
import { EmptyState, ErrorState, SkeletonCard } from '../../components/ui/EmptyState';
import { OfflineBanner } from '../../components/ui/OfflineBanner';
import { RootStackParamList } from '../../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type FilterMode = 'all' | 'due' | '7d' | '30d' | '60d';

export function FarmersListScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const [filterMode, setFilterMode] = useState<FilterMode>('all');

  const query = useInfiniteQuery({
    queryKey: ['farmers', filterMode],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      farmersApi.list({
        page: pageParam,
        limit: 20,
        onlyWithBalance: filterMode !== 'all',
        pendingDays:
          filterMode === '7d'
            ? 7
            : filterMode === '30d'
              ? 30
              : filterMode === '60d'
                ? 60
                : undefined,
        sortBy: filterMode === 'all' ? 'name' : 'balance',
        sortOrder: filterMode === 'all' ? 'asc' : 'desc',
      }),
    getNextPageParam: (lastPage) =>
      lastPage.meta?.hasNextPage ? lastPage.meta.page + 1 : undefined,
  });

  const farmers = query.data?.pages.flatMap((p) => p.data) ?? [];

  const filterChips: Array<{ key: FilterMode; label: string }> = [
    { key: 'all', label: 'All Farmers' },
    { key: 'due', label: 'Pending Due' },
    { key: '7d', label: '7+ Days' },
    { key: '30d', label: '30+ Days' },
    { key: '60d', label: '60+ Days' },
  ];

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
          Farmers (किसान)
        </Text>
        <TouchableOpacity
          onPress={() => navigation.navigate('AddEditFarmer')}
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
          <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}>Add Farmer</Text>
        </TouchableOpacity>
      </View>

      {/* Dedicated Zomato-style search bar trigger */}
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => navigation.navigate('FarmerSearch')}
        style={{
          marginHorizontal: 16,
          marginVertical: 8,
          backgroundColor: colors.card,
          borderColor: colors.border,
          borderWidth: 1,
          borderRadius: 12,
          paddingHorizontal: 12,
          paddingVertical: 11,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <Search size={18} color={colors.primary} />
        <Text style={{ color: colors.textMuted, fontSize: 14 }}>
          Search farmer by name, phone, or village...
        </Text>
      </TouchableOpacity>

      {/* Outstanding / Aging Filters */}
      <View style={{ marginBottom: 4 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingVertical: 4 }}
        >
          {filterChips.map((chip) => {
            const active = filterMode === chip.key;
            return (
              <TouchableOpacity
                key={chip.key}
                onPress={() => setFilterMode(chip.key)}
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
                  {chip.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {query.isLoading ? (
        <View style={{ padding: 16 }}>
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </View>
      ) : query.isError ? (
        <ErrorState message={extractApiError(query.error).message} onRetry={() => query.refetch()} />
      ) : (
        <FlatList
          data={farmers}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 30, flexGrow: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={query.isRefetching && !query.isFetchingNextPage}
              onRefresh={() => { void query.refetch(); }}
              tintColor={colors.primary}
            />
          }
          onEndReached={() => {
            if (query.hasNextPage && !query.isFetchingNextPage) {
              void query.fetchNextPage();
            }
          }}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={
            <EmptyState
              icon={<Users size={28} color={colors.textMuted} />}
              title={filterMode === 'all' ? 'No farmers yet' : 'No pending balances here'}
              message={
                filterMode === 'all'
                  ? 'Add your first farmer to start recording tractor work and payments.'
                  : 'No farmers match this outstanding balance filter.'
              }
              actionLabel={filterMode === 'all' ? 'Add First Farmer' : undefined}
              onAction={
                filterMode === 'all' ? () => navigation.navigate('AddEditFarmer') : undefined
              }
            />
          }
          renderItem={({ item }) => {
            const hasDue = Number(item.outstandingBalance) > 0;
            return (
              <TouchableOpacity
                onPress={() => navigation.navigate('FarmerProfile', { farmerId: item.id })}
                style={{ marginBottom: 10 }}
              >
                <AppCard>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <View style={{ flex: 1, marginRight: 10 }}>
                      <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>
                        {item.name}
                      </Text>
                      <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 1 }}>
                        {item.farmerCode} • {item.totalWorkEntries} work entries
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 }}>
                        {item.phone ? (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                            <Phone size={12} color={colors.textMuted} />
                            <Text style={{ fontSize: 12, color: colors.textSecondary }}>
                              {item.phone}
                            </Text>
                          </View>
                        ) : null}
                        {item.village ? (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                            <MapPin size={12} color={colors.textMuted} />
                            <Text style={{ fontSize: 12, color: colors.textSecondary }}>
                              {item.village}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>

                    <View style={{ alignItems: 'flex-end', justifyContent: 'center' }}>
                      <Text style={{ fontSize: 11, color: colors.textMuted }}>
                        {hasDue ? 'Pending' : 'Settled'}
                      </Text>
                      <Text
                        style={{
                          fontSize: 16,
                          fontWeight: '800',
                          color: hasDue ? colors.amber : colors.primary,
                          marginTop: 2,
                        }}
                      >
                        {formatINR(item.outstandingBalance)}
                      </Text>
                      {item.oldestPendingWorkDate && hasDue ? (
                        <Text style={{ fontSize: 10, color: colors.textMuted, marginTop: 2 }}>
                          Since {item.oldestPendingWorkDate}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </AppCard>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}
