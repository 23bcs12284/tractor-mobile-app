import React, { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { FileDown, MessageCircle } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { reportsApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { DateFilterValue } from '../../types/api';
import { useTheme } from '../../context/ThemeContext';
import { formatINR } from '../../utils/money';
import { formatDisplayDate } from '../../utils/date';
import { shareFarmerStatementPdf } from '../../utils/pdf';
import { confirmAndShareMessage } from '../../utils/whatsapp';
import { DateFilterBar } from '../../components/ui/DateFilterBar';
import { AppCard } from '../../components/ui/AppCard';
import { AppButton } from '../../components/ui/AppButton';
import { ErrorState, SkeletonCard } from '../../components/ui/EmptyState';

type Props = NativeStackScreenProps<RootStackParamList, 'FarmerStatement'>;

export function FarmerStatementScreen({ route }: Props) {
  const { farmerId } = route.params;
  const { colors } = useTheme();
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({});
  const [exporting, setExporting] = useState(false);

  const q = useQuery({
    queryKey: ['farmer-statement', farmerId, dateFilter],
    queryFn: () => reportsApi.farmerStatement(farmerId, dateFilter),
  });

  const statement = q.data;

  const handleSharePdf = async () => {
    if (!statement) return;
    setExporting(true);
    try {
      await shareFarmerStatementPdf(statement);
    } catch (err) {
      Alert.alert('PDF Error', err instanceof Error ? err.message : 'Unable to generate PDF');
    } finally {
      setExporting(false);
    }
  };

  const handleWhatsApp = () => {
    if (!statement) return;
    const message = [
      `Namaste ${statement.farmer.name} ji,`,
      `Statement: ${statement.statementNumber}`,
      `Total Work: ${formatINR(statement.summary.totalBilled)}`,
      `Total Paid: ${formatINR(statement.summary.totalPaid)}`,
      `Remaining Balance: ${formatINR(statement.summary.pendingBalance)}`,
      '',
      'Thank you.',
    ].join('\n');
    confirmAndShareMessage({
      title: 'Share Statement Summary',
      message,
      phone: statement.farmer.phone,
    });
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <DateFilterBar value={dateFilter} onChange={setDateFilter} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        {q.isLoading ? (
          <>
            <SkeletonCard height={120} />
            <SkeletonCard height={180} />
          </>
        ) : q.isError ? (
          <ErrorState message={extractApiError(q.error).message} onRetry={() => q.refetch()} />
        ) : statement ? (
          <>
            <AppCard style={{ marginBottom: 12 }}>
              <Text style={{ fontSize: 12, color: colors.textMuted }}>
                {statement.statementNumber}
              </Text>
              <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text, marginTop: 2 }}>
                {statement.farmer.name}
              </Text>
              <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>
                {statement.business.businessName}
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
                  <Text style={{ fontSize: 11, color: colors.textMuted }}>Billed</Text>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>
                    {formatINR(statement.summary.totalBilled)}
                  </Text>
                </View>
                <View>
                  <Text style={{ fontSize: 11, color: colors.textMuted }}>Paid</Text>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: colors.primary }}>
                    {formatINR(statement.summary.totalPaid)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontSize: 11, color: colors.textMuted }}>Balance</Text>
                  <Text style={{ fontSize: 16, fontWeight: '800', color: colors.amber }}>
                    {formatINR(statement.summary.pendingBalance)}
                  </Text>
                </View>
              </View>
            </AppCard>

            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
              <AppButton
                title="Download / Share PDF"
                loading={exporting}
                icon={<FileDown size={16} color="#FFFFFF" />}
                onPress={handleSharePdf}
                style={{ flex: 1.4 }}
              />
              <AppButton
                title="WhatsApp"
                variant="outline"
                icon={<MessageCircle size={16} color={colors.primary} />}
                onPress={handleWhatsApp}
                style={{ flex: 1 }}
              />
            </View>

            <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 8 }}>
              Work Entries ({statement.workEntries.length})
            </Text>
            {statement.workEntries.map((w) => (
              <AppCard key={w.id} style={{ marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View>
                    <Text style={{ fontWeight: '700', color: colors.text }}>
                      {w.workTypeName}
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.textMuted }}>
                      {formatDisplayDate(w.workDate)} • {w.durationFormatted}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontWeight: '700', color: colors.text }}>
                      {formatINR(w.amountCharged)}
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.amber }}>
                      Due: {formatINR(w.pendingAmount)}
                    </Text>
                  </View>
                </View>
              </AppCard>
            ))}

            <Text
              style={{
                fontSize: 15,
                fontWeight: '700',
                color: colors.text,
                marginTop: 12,
                marginBottom: 8,
              }}
            >
              Payments ({statement.payments.length})
            </Text>
            {statement.payments.map((p) => (
              <AppCard key={p.id} style={{ marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View>
                    <Text style={{ fontWeight: '700', color: colors.text }}>
                      {p.receiptNumber}
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.textMuted }}>
                      {formatDisplayDate(p.paymentDate)} • {p.paymentMethod}
                    </Text>
                  </View>
                  <Text style={{ fontWeight: '800', color: colors.primary }}>
                    {formatINR(p.amountReceived)}
                  </Text>
                </View>
              </AppCard>
            ))}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
