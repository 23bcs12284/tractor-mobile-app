import React from 'react';
import { Text, View } from 'react-native';
import { AlertCircle, Inbox } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { AppButton } from './AppButton';

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
  icon,
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center', padding: 32 }}>
      <View
        style={{
          width: 60,
          height: 60,
          borderRadius: 30,
          backgroundColor: colors.cardAlt,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 14,
        }}
      >
        {icon ?? <Inbox size={28} color={colors.textMuted} />}
      </View>
      <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, textAlign: 'center' }}>
        {title}
      </Text>
      <Text
        style={{
          fontSize: 13,
          color: colors.textMuted,
          textAlign: 'center',
          marginTop: 6,
          lineHeight: 19,
        }}
      >
        {message}
      </Text>
      {actionLabel && onAction ? (
        <AppButton
          title={actionLabel}
          onPress={onAction}
          size="sm"
          style={{ marginTop: 16, paddingHorizontal: 20 }}
        />
      ) : null}
    </View>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center', padding: 28 }}>
      <AlertCircle size={32} color={colors.danger} />
      <Text
        style={{
          fontSize: 15,
          fontWeight: '700',
          color: colors.text,
          marginTop: 10,
          textAlign: 'center',
        }}
      >
        Could not load data
      </Text>
      <Text
        style={{
          fontSize: 13,
          color: colors.textMuted,
          marginTop: 6,
          textAlign: 'center',
        }}
      >
        {message}
      </Text>
      <AppButton title="Try Again" onPress={onRetry} variant="outline" size="sm" style={{ marginTop: 14 }} />
    </View>
  );
}

export function SkeletonCard({ height = 76 }: { height?: number }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        height,
        borderRadius: 16,
        backgroundColor: colors.cardAlt,
        borderWidth: 1,
        borderColor: colors.border,
        marginBottom: 10,
        opacity: 0.7,
      }}
    />
  );
}
