import React, { useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { BarChart, LineChart, PieChart } from 'react-native-gifted-charts';
import { dashboardApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { DateFilterValue } from '../../types/api';
import { useTheme } from '../../context/ThemeContext';
import { formatINR } from '../../utils/money';
import { AppCard } from '../../components/ui/AppCard';
import { DateFilterBar } from '../../components/ui/DateFilterBar';
import { ErrorState, SkeletonCard } from '../../components/ui/EmptyState';
import { VoiceMicButton } from '../../components/voice/VoiceMicButton';
import { VoiceAssistantModal } from '../../components/voice/VoiceAssistantModal';

const PIE_COLORS = ['#15803D', '#F59E0B', '#2563EB', '#DC2626', '#7C3AED', '#0D9488'];

export function AnalyticsScreen() {
  const { colors } = useTheme();
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({});
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceQueryBanner, setVoiceQueryBanner] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ['analytics', dateFilter],
    queryFn: () => dashboardApi.analytics({ ...dateFilter, months: 6 }),
  });

  const data = q.data;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} />
        }
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            paddingTop: 10,
            paddingBottom: 2,
          }}
        >
          <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted, flex: 1 }}>
            {voiceQueryBanner ?? 'Ask by voice: "Show this month summary"'}
          </Text>
          <VoiceMicButton compact onPress={() => setVoiceModalOpen(true)} />
        </View>
        <DateFilterBar value={dateFilter} onChange={setDateFilter} />

        <View style={{ paddingHorizontal: 16, marginTop: 8 }}>
          {q.isLoading ? (
            <>
              <SkeletonCard height={220} />
              <SkeletonCard height={200} />
              <SkeletonCard height={180} />
            </>
          ) : q.isError ? (
            <ErrorState message={extractApiError(q.error).message} onRetry={() => q.refetch()} />
          ) : data ? (
            <>
              {/* Monthly Revenue vs Collections */}
              <AppCard style={{ marginBottom: 14 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>
                  Monthly Revenue & Collections
                </Text>
                <Text style={{ fontSize: 11, color: colors.textMuted, marginBottom: 10 }}>
                  Green: Billed • Amber: Collected
                </Text>
                <BarChart
                  data={data.monthlySeries.flatMap((m) => [
                    { value: Number(m.revenue), label: m.label, frontColor: colors.primary, spacing: 2 },
                    { value: Number(m.collected), frontColor: colors.amber, spacing: 14 },
                  ])}
                  barWidth={12}
                  height={160}
                  noOfSections={4}
                  roundedTop
                  yAxisThickness={0}
                  xAxisThickness={1}
                  xAxisColor={colors.border}
                  rulesColor={colors.border}
                  yAxisTextStyle={{ color: colors.textMuted, fontSize: 10 }}
                  xAxisLabelTextStyle={{ color: colors.textMuted, fontSize: 10 }}
                />
              </AppCard>

              {/* Outstanding Balance Trend */}
              <AppCard style={{ marginBottom: 14 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 10 }}>
                  Cumulative Pending Trend
                </Text>
                <LineChart
                  data={data.outstandingTrend.map((t) => ({
                    value: Number(t.cumulativeOutstanding),
                    label: t.label,
                  }))}
                  color={colors.amber}
                  thickness={3}
                  dataPointsColor={colors.amber}
                  height={145}
                  noOfSections={3}
                  yAxisThickness={0}
                  xAxisThickness={1}
                  xAxisColor={colors.border}
                  rulesColor={colors.border}
                  yAxisTextStyle={{ color: colors.textMuted, fontSize: 10 }}
                  xAxisLabelTextStyle={{ color: colors.textMuted, fontSize: 10 }}
                />
              </AppCard>

              {/* Work Entries Over Time */}
              <AppCard style={{ marginBottom: 14 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 10 }}>
                  Work Entries Per Month
                </Text>
                <BarChart
                  data={data.monthlySeries.map((m) => ({
                    value: m.workCount,
                    label: m.label,
                    frontColor: colors.info,
                  }))}
                  barWidth={24}
                  height={130}
                  noOfSections={3}
                  roundedTop
                  yAxisThickness={0}
                  xAxisThickness={1}
                  xAxisColor={colors.border}
                  rulesColor={colors.border}
                  yAxisTextStyle={{ color: colors.textMuted, fontSize: 10 }}
                  xAxisLabelTextStyle={{ color: colors.textMuted, fontSize: 10 }}
                />
              </AppCard>

              {/* Work-Type Distribution */}
              {data.workTypeDistribution.length > 0 && (
                <AppCard style={{ marginBottom: 14 }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 12 }}>
                    Work-Type Revenue Distribution
                  </Text>
                  <View style={{ alignItems: 'center', marginBottom: 12 }}>
                    <PieChart
                      donut
                      radius={78}
                      innerRadius={44}
                      innerCircleColor={colors.card}
                      data={data.workTypeDistribution.map((wt, i) => ({
                        value: Math.max(Number(wt.totalRevenue), 0.01),
                        color: PIE_COLORS[i % PIE_COLORS.length],
                      }))}
                    />
                  </View>
                  {data.workTypeDistribution.map((wt, i) => (
                    <View
                      key={wt.workTypeName}
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingVertical: 6,
                        borderBottomWidth: i < data.workTypeDistribution.length - 1 ? 1 : 0,
                        borderBottomColor: colors.border,
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 5,
                            backgroundColor: PIE_COLORS[i % PIE_COLORS.length],
                          }}
                        />
                        <Text style={{ fontSize: 13, color: colors.text, fontWeight: '600' }}>
                          {wt.workTypeName} ({wt.workCount})
                        </Text>
                      </View>
                      <Text style={{ fontSize: 13, color: colors.text, fontWeight: '700' }}>
                        {formatINR(wt.totalRevenue)}
                      </Text>
                    </View>
                  ))}
                </AppCard>
              )}

              {/* Top Farmers */}
              <AppCard style={{ marginBottom: 14 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 10 }}>
                  Most Frequently Served Farmers
                </Text>
                {data.topFarmers.length === 0 ? (
                  <Text style={{ color: colors.textMuted, fontSize: 13 }}>No data in period.</Text>
                ) : (
                  data.topFarmers.map((f, idx) => (
                    <View
                      key={f.farmerId}
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        paddingVertical: 8,
                        borderBottomWidth: idx < data.topFarmers.length - 1 ? 1 : 0,
                        borderBottomColor: colors.border,
                      }}
                    >
                      <View>
                        <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>
                          {idx + 1}. {f.farmerName}
                        </Text>
                        <Text style={{ fontSize: 12, color: colors.textMuted }}>
                          {f.workCount} work entries {f.village ? `• ${f.village}` : ''}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>
                          {formatINR(f.totalBilled)}
                        </Text>
                        <Text style={{ fontSize: 11, color: colors.amber }}>
                          Due: {formatINR(f.outstandingBalance)}
                        </Text>
                      </View>
                    </View>
                  ))
                )}
              </AppCard>

              {/* Payment Methods */}
              {data.paymentMethodBreakdown.length > 0 && (
                <AppCard>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 8 }}>
                    Collections by Payment Method
                  </Text>
                  {data.paymentMethodBreakdown.map((pm) => (
                    <View
                      key={pm.paymentMethod}
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        paddingVertical: 6,
                      }}
                    >
                      <Text style={{ fontSize: 13, color: colors.textSecondary }}>
                        {pm.paymentMethod} ({pm.paymentCount})
                      </Text>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: colors.primary }}>
                        {formatINR(pm.totalAmount)}
                      </Text>
                    </View>
                  ))}
                </AppCard>
              )}
            </>
          ) : null}
        </View>
      </ScrollView>
      <VoiceAssistantModal
        visible={voiceModalOpen}
        mode="report"
        title="Ask Reports by Voice"
        exampleText="Pichhle mahine ka hisaab dikhao"
        onClose={() => setVoiceModalOpen(false)}
        onResult={(res) => {
          setVoiceQueryBanner(res.englishText);
          if (res.extracted.reportPreset) {
            setDateFilter({ preset: res.extracted.reportPreset });
          }
        }}
      />
    </SafeAreaView>
  );
}
