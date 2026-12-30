import React from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { DerivedPaymentStatus, PaymentRecordStatus } from '../../types/api';

interface StatusBadgeProps {
  status: DerivedPaymentStatus | PaymentRecordStatus | 'ARCHIVED' | 'DRAFT';
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const { colors } = useTheme();

  const map = {
    PAID: { label: 'Paid', bg: colors.primarySoft, text: colors.primary },
    ACTIVE: { label: 'Active', bg: colors.primarySoft, text: colors.primary },
    PARTIALLY_PAID: { label: 'Partial', bg: colors.amberSoft, text: colors.amber },
    UNPAID: { label: 'Unpaid', bg: colors.dangerSoft, text: colors.danger },
    REVERSED: { label: 'Reversed', bg: colors.dangerSoft, text: colors.danger },
    ARCHIVED: { label: 'Archived', bg: colors.cardAlt, text: colors.textMuted },
    DRAFT: { label: 'Draft', bg: colors.infoSoft, text: colors.info },
  };

  const style = map[status];
  return (
    <View
      style={{
        backgroundColor: style.bg,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 999,
        alignSelf: 'flex-start',
      }}
    >
      <Text style={{ color: style.text, fontSize: 11, fontWeight: '700' }}>{style.label}</Text>
    </View>
  );
}
