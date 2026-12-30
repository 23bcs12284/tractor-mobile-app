import React, { useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Clock,
  IndianRupee,
  Plus,
  Search,
  Tractor,
  Users,
  Wallet,
} from 'lucide-react-native';
import { BarChart } from 'react-native-gifted-charts';
import { dashboardApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { DateFilterValue } from '../../types/api';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { formatINR } from '../../utils/money';
import { formatDisplayDate } from '../../utils/date';
import { AppCard } from '../../components/ui/AppCard';
import { DateFilterBar } from '../../components/ui/DateFilterBar';
import { ErrorState, SkeletonCard } from '../../components/ui/EmptyState';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { OfflineBanner } from '../../components/ui/OfflineBanner';
import { RootStackParamList } from '../../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function DashboardScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const { admin } = useAuth();
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({});

  const summaryQ = useQuery({
    queryKey: ['dashboard-summary', dateFilter],
    queryFn: () => dashboardApi.summary(dateFilter),
  });

  const analyticsQ = useQuery({
    queryKey: ['dashboard-analytics-mini'],
    queryFn: () => dashboardApi.analytics({ months: 6 }),
  });

  const recentWorkQ = useQuery({
    queryKey: ['dashboard-recent-work'],
    queryFn: () => dashboardApi.recentWork(5),
  });

  const recentPaymentsQ = useQuery({
    queryKey: ['dashboard-recent-payments'],
    queryFn: () => dashboardApi.recentPayments(5),
  });

  const refreshing =
    summaryQ.isRefetching ||
    analyticsQ.isRefetching ||
    recentWorkQ.isRefetching ||
    recentPaymentsQ.isRefetching;

  const onRefresh = () => {
    void summaryQ.refetch();
    void analyticsQ.refetch();
    void recentWorkQ.refetch();
    void recentPaymentsQ.refetch();
  };

  const summary = summaryQ.data;
  const barData = (analyticsQ.data?.monthlySeries ?? []).flatMap((m) => [
    {
      value: Number(m.revenue),
      label: m.label,
      frontColor: colors.primary,
      spacing: 2,
    },
    {
      value: Number(m.collected),
      frontColor: colors.amber,
      spacing: 14,
    },
  ]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <OfflineBanner />
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        {/* Header */}
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingHorizontal: 16,
            paddingTop: 12,
            paddingBottom: 6,
          }}
        >
          <View>
            <Text style={{ fontSize: 12, color: colors.textMuted, fontWeight: '600' }}>
              Namaste, {admin?.fullName ?? 'Owner'}
            </Text>
            <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }}>Dashboard</Text>
          </View>
          <TouchableOpacity
            onPress={() => navigation.navigate('FarmerSearch')}
            style={{
              width: 42,
              height: 42,
              borderRadius: 21,
              backgroundColor: colors.card,
              borderWidth: 1,
              borderColor: colors.border,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Search size={19} color={colors.text} />
          </TouchableOpacity>
        </View>

        {/* Reusable Date Filter */}
        <DateFilterBar value={dateFilter} onChange={setDateFilter} />

        <View style={{ paddingHorizontal: 16, marginTop: 8 }}>
          {summaryQ.isLoading ? (
            <>
              <SkeletonCard height={116} />
              <SkeletonCard height={90} />
              <SkeletonCard height={90} />
            </>
          ) : summaryQ.isError ? (
            <ErrorState message={extractApiError(summaryQ.error).message} onRetry={onRefresh} />
          ) : summary ? (
            <>
              {/* Hero Outstanding Balance Card */}
              <View
                style={{
                  backgroundColor: colors.primaryDark,
                  borderRadius: 20,
                  padding: 18,
                  marginBottom: 12,
                }}
              >
                <Text style={{ color: '#BBF7D0', fontSize: 12, fontWeight: '600' }}>
                  Total Outstanding Balance (कुल बकाया)
                </Text>
                <Text style={{ color: '#FFFFFF', fontSize: 32, fontWeight: '800', marginTop: 4 }}>
                  {formatINR(summary.totalOutstandingBalance)}
                </Text>
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    marginTop: 14,
                    paddingTop: 12,
                    borderTopWidth: 1,
                    borderTopColor: 'rgba(255,255,255,0.16)',
                  }}
                >
                  <View>
                    <Text style={{ color: '#DCFCE7', fontSize: 11 }}>Today Collected</Text>
                    <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700' }}>
                      {formatINR(summary.todayCollection)}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ color: '#DCFCE7', fontSize: 11 }}>This Month Collected</Text>
                    <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700' }}>
                      {formatINR(summary.thisMonthCollection)}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Quick Actions */}
              <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
                <TouchableOpacity
                  onPress={() => navigation.navigate('AddEditWork')}
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    backgroundColor: colors.primary,
                    paddingVertical: 13,
                    borderRadius: 14,
                  }}
                >
                  <Plus size={18} color="#FFFFFF" />
                  <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>
                    Add Work
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => navigation.navigate('RecordPayment')}
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    backgroundColor: colors.card,
                    borderWidth: 1,
                    borderColor: colors.primary,
                    paddingVertical: 13,
                    borderRadius: 14,
                  }}
                >
                  <Wallet size={18} color={colors.primary} />
                  <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 14 }}>
                    Record Payment
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Summary KPI Grid */}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                <AppCard style={{ width: '48.3%' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Users size={15} color={colors.info} />
                    <Text style={{ fontSize: 12, color: colors.textMuted }}>Total Farmers</Text>
                  </View>
                  <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text, marginTop: 6 }}>
                    {summary.totalFarmers}
                  </Text>
                </AppCard>

                <AppCard style={{ width: '48.3%' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Tractor size={15} color={colors.primary} />
                    <Text style={{ fontSize: 12, color: colors.textMuted }}>Work Entries</Text>
                  </View>
                  <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text, marginTop: 6 }}>
                    {summary.totalWorkEntries}
                  </Text>
                </AppCard>

                <AppCard style={{ width: '48.3%' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <ArrowUpRight size={15} color={colors.amber} />
                    <Text style={{ fontSize: 12, color: colors.textMuted }}>Total Billed</Text>
                  </View>
                  <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text, marginTop: 6 }}>
                    {formatINR(summary.totalBilled)}
                  </Text>
                </AppCard>

                <AppCard style={{ width: '48.3%' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <ArrowDownLeft size={15} color={colors.primary} />
                    <Text style={{ fontSize: 12, color: colors.textMuted }}>Collected</Text>
                  </View>
                  <Text
                    style={{ fontSize: 20, fontWeight: '800', color: colors.primary, marginTop: 6 }}
                  >
                    {formatINR(summary.totalCollected)}
                  </Text>
                </AppCard>
              </View>

              {/* Aging Payment Reminders */}
              {(summary.agingCounts.pending7Days > 0 ||
                summary.agingCounts.pending30Days > 0 ||
                summary.agingCounts.pending60Days > 0) && (
                <AppCard tone="amber" style={{ marginBottom: 14 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                    <Clock size={15} color={colors.amber} />
                    <Text style={{ fontSize: 13, fontWeight: '700', color: colors.amber }}>
                      Pending Balance Reminders
                    </Text>
                  </View>
                  <Text style={{ fontSize: 12, color: colors.textSecondary }}>
                    7+ days: <Text style={{ fontWeight: '700' }}>{summary.agingCounts.pending7Days}</Text>
                    {'  •  '}30+ days:{' '}
                    <Text style={{ fontWeight: '700' }}>{summary.agingCounts.pending30Days}</Text>
                    {'  •  '}60+ days:{' '}
                    <Text style={{ fontWeight: '700' }}>{summary.agingCounts.pending60Days}</Text>
                  </Text>
                </AppCard>
              )}

              {/* Revenue vs Collection Mini Chart */}
              {barData.length > 0 && (
                <AppCard style={{ marginBottom: 14 }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 10,
                    }}
                  >
                    <View>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>
                        Billed vs Collected
                      </Text>
                      <Text style={{ fontSize: 11, color: colors.textMuted }}>
                        Green: Revenue • Amber: Collected
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => navigation.navigate('Analytics')}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                    >
                      <BarChart3 size={15} color={colors.primary} />
                      <Text style={{ fontSize: 12, color: colors.primary, fontWeight: '700' }}>
                        Full Analytics
                      </Text>
                    </TouchableOpacity>
                  </View>
                  <BarChart
                    data={barData}
                    barWidth={12}
                    height={140}
                    noOfSections={3}
                    roundedTop
                    yAxisThickness={0}
                    xAxisThickness={1}
                    xAxisColor={colors.border}
                    rulesColor={colors.border}
                    yAxisTextStyle={{ color: colors.textMuted, fontSize: 10 }}
                    xAxisLabelTextStyle={{ color: colors.textMuted, fontSize: 10 }}
                    isAnimated
                  />
                </AppCard>
              )}

              {/* Recent Work Entries */}
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 8,
                }}
              >
                <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>
                  Recent Work
                </Text>
                <TouchableOpacity onPress={() => navigation.navigate('WorkHistory')}>
                  <Text style={{ fontSize: 12, color: colors.primary, fontWeight: '700' }}>
                    View All
                  </Text>
                </TouchableOpacity>
              </View>

              {(recentWorkQ.data ?? []).length === 0 ? (
                <AppCard style={{ marginBottom: 14 }}>
                  <Text style={{ fontSize: 13, color: colors.textMuted, textAlign: 'center' }}>
                    No work entries recorded yet. Tap "Add Work" to begin.
                  </Text>
                </AppCard>
              ) : (
                (recentWorkQ.data ?? []).map((w) => (
                  <TouchableOpacity
                    key={w.id}
                    onPress={() => navigation.navigate('WorkDetail', { workId: w.id })}
                    style={{ marginBottom: 8 }}
                  >
                    <AppCard>
                      <View
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                        }}
                      >
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>
                            {w.farmerName}
                          </Text>
                          <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                            {w.workTypeName} • {w.durationFormatted} • {formatDisplayDate(w.workDate)}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end', gap: 4 }}>
                          <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>
                            {formatINR(w.amountCharged)}
                          </Text>
                          <StatusBadge status={w.paymentStatus} />
                        </View>
                      </View>
                    </AppCard>
                  </TouchableOpacity>
                ))
              )}

              {/* Recent Payments */}
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: 10,
                  marginBottom: 8,
                }}
              >
                <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>
                  Recent Payments
                </Text>
              </View>

              {(recentPaymentsQ.data ?? []).length === 0 ? (
                <AppCard>
                  <Text style={{ fontSize: 13, color: colors.textMuted, textAlign: 'center' }}>
                    No payments recorded yet.
                  </Text>
                </AppCard>
              ) : (
                (recentPaymentsQ.data ?? []).map((p) => (
                  <TouchableOpacity
                    key={p.id}
                    onPress={() => navigation.navigate('PaymentDetail', { paymentId: p.id })}
                    style={{ marginBottom: 8 }}
                  >
                    <AppCard>
                      <View
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                          <View
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 18,
                              backgroundColor: colors.primarySoft,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <IndianRupee size={16} color={colors.primary} />
                          </View>
                          <View>
                            <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>
                              {p.farmer.name}
                            </Text>
                            <Text style={{ fontSize: 12, color: colors.textMuted }}>
                              {p.receiptNumber} • {p.paymentMethod} • {formatDisplayDate(p.paymentDate)}
                            </Text>
                          </View>
                        </View>
                        <Text style={{ fontSize: 15, fontWeight: '800', color: colors.primary }}>
                          +{formatINR(p.amountReceived)}
                        </Text>
                      </View>
                    </AppCard>
                  </TouchableOpacity>
                ))
              )}
            </>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
