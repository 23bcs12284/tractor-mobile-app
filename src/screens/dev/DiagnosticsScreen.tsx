import React, { useCallback, useEffect, useState } from 'react';
import { Platform, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Activity, RefreshCw, Trash2, Wifi } from 'lucide-react-native';
import {
  API_BASE_URL,
  API_URL_SOURCE,
  API_URL_WARNING,
  APP_ENV,
} from '../../config/env';
import {
  checkBackendHealth,
  clearDiagnosticLogs,
  DiagnosticLogEntry,
  getDiagnosticLogs,
  HealthCheckResult,
} from '../../api/client';
import { useTheme } from '../../context/ThemeContext';
import { AppCard } from '../../components/ui/AppCard';
import { AppButton } from '../../components/ui/AppButton';

type StatusTone = 'green' | 'red' | 'yellow';

export function DiagnosticsScreen() {
  const { colors } = useTheme();
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<HealthCheckResult | null>(null);
  const [lastSuccessAt, setLastSuccessAt] = useState<string | null>(null);
  const [logs, setLogs] = useState<DiagnosticLogEntry[]>(() => getDiagnosticLogs());

  const runCheck = useCallback(async () => {
    setChecking(true);
    try {
      const res = await checkBackendHealth();
      setResult(res);
      if (res.backendOk && res.databaseStatus === 'connected') {
        setLastSuccessAt(res.checkedAt);
      }
    } finally {
      setLogs(getDiagnosticLogs());
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void runCheck();
  }, [runCheck]);

  const handleClearLogs = () => {
    clearDiagnosticLogs();
    setLogs([]);
  };

  const backendTone: StatusTone = checking
    ? 'yellow'
    : result?.reachable
      ? result.httpStatus === 200 || result.httpStatus === 503
        ? 'green'
        : 'red'
      : 'red';

  const dbTone: StatusTone = checking
    ? 'yellow'
    : result?.databaseStatus === 'connected'
      ? 'green'
      : 'red';

  const toneColor = (tone: StatusTone) =>
    tone === 'green' ? colors.primary : tone === 'yellow' ? colors.amber : colors.danger;

  const toneBg = (tone: StatusTone) =>
    tone === 'green' ? colors.primarySoft : tone === 'yellow' ? colors.amberSoft : colors.dangerSoft;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        refreshControl={
          <RefreshControl refreshing={checking} onRefresh={() => void runCheck()} />
        }
      >
        <AppCard style={{ marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <Wifi size={18} color={colors.primary} />
            <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>
              Environment Configuration
            </Text>
          </View>
          <InfoRow label="App Environment" value={APP_ENV} colors={colors} />
          <InfoRow label="Platform" value={Platform.OS} colors={colors} />
          <InfoRow label="URL Source" value={API_URL_SOURCE} colors={colors} />
          <InfoRow label="API Base URL" value={API_BASE_URL} colors={colors} mono />
          <InfoRow label="Health Endpoint" value={`${API_BASE_URL}/health`} colors={colors} mono />
          {API_URL_WARNING ? (
            <View
              style={{
                marginTop: 8,
                padding: 10,
                borderRadius: 10,
                backgroundColor: colors.amberSoft,
              }}
            >
              <Text style={{ color: colors.amber, fontSize: 12, fontWeight: '600' }}>
                Warning: {API_URL_WARNING}
              </Text>
            </View>
          ) : null}
        </AppCard>

        {/* Live Status Indicators */}
        <AppCard style={{ marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <Activity size={18} color={colors.primary} />
            <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>
              Live Connectivity Status
            </Text>
          </View>

          <StatusRow
            label="Backend Server"
            status={
              checking
                ? 'Checking...'
                : result?.reachable
                  ? `Connected (HTTP ${result.httpStatus ?? 200})`
                  : 'Connection Failed'
            }
            dotColor={toneColor(backendTone)}
            badgeBg={toneBg(backendTone)}
            textColor={colors.text}
          />
          <StatusRow
            label="Database (PostgreSQL)"
            status={
              checking
                ? 'Checking...'
                : result?.databaseStatus === 'connected'
                  ? 'Connected'
                  : result?.databaseStatus === 'disconnected'
                    ? 'Disconnected'
                    : 'Unknown / Unreachable'
            }
            dotColor={toneColor(dbTone)}
            badgeBg={toneBg(dbTone)}
            textColor={colors.text}
          />

          <InfoRow
            label="Response Time"
            value={result ? `${result.responseTimeMs} ms` : '—'}
            colors={colors}
          />
          <InfoRow
            label="Last Successful Check"
            value={lastSuccessAt ? new Date(lastSuccessAt).toLocaleTimeString() : 'Not yet'}
            colors={colors}
          />
          {result?.uptimeSeconds !== undefined ? (
            <InfoRow label="Backend Uptime" value={`${result.uptimeSeconds}s`} colors={colors} />
          ) : null}

          {result ? (
            <View
              style={{
                marginTop: 10,
                padding: 10,
                borderRadius: 10,
                backgroundColor:
                  result.backendOk && result.databaseStatus === 'connected'
                    ? colors.primarySoft
                    : colors.dangerSoft,
              }}
            >
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: '700',
                  color:
                    result.backendOk && result.databaseStatus === 'connected'
                      ? colors.primary
                      : colors.danger,
                }}
              >
                {result.message}
              </Text>
              {result.hint ? (
                <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 4 }}>
                  {result.hint}
                </Text>
              ) : null}
            </View>
          ) : null}
        </AppCard>

        {/* Action Buttons */}
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
          <AppButton
            title="Test Backend Connection"
            loading={checking}
            onPress={() => void runCheck()}
            style={{ flex: 1 }}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
          <AppButton
            title="Refresh Diagnostics"
            variant="outline"
            size="sm"
            icon={<RefreshCw size={14} color={colors.primary} />}
            onPress={() => void runCheck()}
            style={{ flex: 1 }}
          />
          <AppButton
            title="Clear Error Logs"
            variant="secondary"
            size="sm"
            icon={<Trash2 size={14} color={colors.text} />}
            onPress={handleClearLogs}
            style={{ flex: 1 }}
          />
        </View>

        {/* Sanitized Request Error Logs */}
        <AppCard>
          <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: 8 }}>
            Recent Error Logs ({logs.length})
          </Text>
          {logs.length === 0 ? (
            <Text style={{ fontSize: 13, color: colors.textMuted }}>
              No API errors recorded in this session.
            </Text>
          ) : (
            logs.map((log, idx) => (
              <View
                key={log.id}
                style={{
                  paddingVertical: 8,
                  borderBottomWidth: idx < logs.length - 1 ? 1 : 0,
                  borderBottomColor: colors.border,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: colors.danger }}>
                  {log.method} {log.status ?? log.code ?? 'ERR'}
                  {log.durationMs !== undefined ? ` • ${log.durationMs}ms` : ''}
                </Text>
                <Text style={{ fontSize: 11, color: colors.textMuted }} numberOfLines={2}>
                  {log.url}
                </Text>
                <Text style={{ fontSize: 12, color: colors.text, marginTop: 2 }}>
                  {log.message}
                </Text>
                <Text style={{ fontSize: 10, color: colors.textMuted, marginTop: 2 }}>
                  {new Date(log.timestamp).toLocaleTimeString()}
                </Text>
              </View>
            ))
          )}
        </AppCard>

        <Text
          style={{
            fontSize: 11,
            color: colors.textMuted,
            textAlign: 'center',
            marginTop: 14,
          }}
        >
          Development-only screen. No secrets, passwords, or auth tokens are shown here.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function StatusRow({
  label,
  status,
  dotColor,
  badgeBg,
  textColor,
}: {
  label: string;
  status: string;
  dotColor: string;
  badgeBg: string;
  textColor: string;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 8,
      }}
    >
      <Text style={{ fontSize: 14, fontWeight: '600', color: textColor }}>{label}</Text>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          backgroundColor: badgeBg,
          paddingHorizontal: 10,
          paddingVertical: 5,
          borderRadius: 999,
        }}
      >
        <View
          style={{
            width: 9,
            height: 9,
            borderRadius: 5,
            backgroundColor: dotColor,
          }}
        />
        <Text style={{ fontSize: 12, fontWeight: '700', color: dotColor }}>{status}</Text>
      </View>
    </View>
  );
}

function InfoRow({
  label,
  value,
  colors,
  mono,
}: {
  label: string;
  value: string;
  colors: { textMuted: string; text: string; border: string };
  mono?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: 6,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        gap: 10,
      }}
    >
      <Text style={{ fontSize: 12, color: colors.textMuted }}>{label}</Text>
      <Text
        selectable
        style={{
          fontSize: 12,
          fontWeight: '600',
          color: colors.text,
          flexShrink: 1,
          textAlign: 'right',
          fontFamily: mono ? Platform.select({ ios: 'Menlo', android: 'monospace' }) : undefined,
        }}
      >
        {value}
      </Text>
    </View>
  );
}
