import React, { useState } from 'react';
import { Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import RNFS from 'react-native-fs';
import Share from 'react-native-share';
import { DatabaseBackup, Download, ShieldCheck } from 'lucide-react-native';
import { API_BASE_URL } from '../../config/env';
import { getAccessToken } from '../../utils/storage';
import { backupsApi } from '../../api/endpoints';
import { extractApiError } from '../../api/client';
import { useTheme } from '../../context/ThemeContext';
import { formatDisplayDate } from '../../utils/date';
import { AppCard } from '../../components/ui/AppCard';
import { AppButton } from '../../components/ui/AppButton';

const SCOPES = [
  { key: 'farmers', label: 'Farmers' },
  { key: 'work', label: 'Work Entries' },
  { key: 'payments', label: 'Payments' },
  { key: 'allocations', label: 'Allocations' },
  { key: 'financial-summary', label: 'Financial Summary' },
] as const;

const FORMATS = ['csv', 'xlsx', 'json'] as const;

export function ReportsExportScreen() {
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const [scope, setScope] = useState<(typeof SCOPES)[number]['key']>('financial-summary');
  const [format, setFormat] = useState<(typeof FORMATS)[number]>('csv');
  const [downloading, setDownloading] = useState(false);

  const backupsQ = useQuery({
    queryKey: ['backups'],
    queryFn: backupsApi.list,
  });

  const runBackupMutation = useMutation({
    mutationFn: backupsApi.run,
    onSuccess: (log) => {
      void queryClient.invalidateQueries({ queryKey: ['backups'] });
      Alert.alert(
        'Backup Created',
        `Saved ${log.fileName}\nChecksum: ${(log.checksumSha256 ?? '').slice(0, 12)}...`
      );
    },
    onError: (err) => Alert.alert('Backup Failed', extractApiError(err).message),
  });

  const handleExportDownload = async () => {
    setDownloading(true);
    try {
      const token = await getAccessToken();
      const url = `${API_BASE_URL}/reports/export?scope=${scope}&format=${format}`;
      const ext = format;
      const target = `${RNFS.DocumentDirectoryPath}/tractor-${scope}-${Date.now()}.${ext}`;

      const result = await RNFS.downloadFile({
        fromUrl: url,
        toFile: target,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }).promise;
      if (result.statusCode !== 200) {
        throw new Error(`Export failed with HTTP ${result.statusCode}`);
      }
      await Share.open({
        url: `file://${target}`,
        title: `Export ${scope.toUpperCase()}`,
        failOnCancel: false,
      });
    } catch (err) {
      Alert.alert('Export Error', err instanceof Error ? err.message : 'Unable to export file');
    } finally {
      setDownloading(false);
    }
  };

  const handleValidateRestore = async (backupId: string) => {
    try {
      const dry = await backupsApi.restoreDryRun(backupId);
      const countsText = Object.entries(dry.previewCounts)
        .map(([k, v]) => `• ${k}: ${v}`)
        .join('\n');
      Alert.alert(
        'Backup Validated (Preview)',
        `Schema: v${dry.schemaVersion}\nRecords:\n${countsText}\n\nRestore merges safely without deleting existing data.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Apply Safe Restore',
            onPress: async () => {
              try {
                const res = await backupsApi.restoreApply(backupId);
                void queryClient.invalidateQueries();
                Alert.alert('Restore Complete', res.message);
              } catch (err) {
                Alert.alert('Restore Failed', extractApiError(err).message);
              }
            },
          },
        ]
      );
    } catch (err) {
      Alert.alert('Validation Failed', extractApiError(err).message);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        {/* Export Section */}
        <AppCard style={{ marginBottom: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <Download size={18} color={colors.primary} />
            <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>
              Export Data (CSV / Excel / JSON)
            </Text>
          </View>

          <Text style={{ fontSize: 12, color: colors.textMuted, marginBottom: 6 }}>Select Data</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            {SCOPES.map((s) => {
              const active = scope === s.key;
              return (
                <TouchableOpacity
                  key={s.key}
                  onPress={() => setScope(s.key)}
                  style={{
                    paddingHorizontal: 11,
                    paddingVertical: 7,
                    borderRadius: 9,
                    backgroundColor: active ? colors.primary : colors.cardAlt,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '700',
                      color: active ? '#FFFFFF' : colors.text,
                    }}
                  >
                    {s.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={{ fontSize: 12, color: colors.textMuted, marginBottom: 6 }}>Format</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
            {FORMATS.map((f) => {
              const active = format === f;
              return (
                <TouchableOpacity
                  key={f}
                  onPress={() => setFormat(f)}
                  style={{
                    flex: 1,
                    paddingVertical: 8,
                    borderRadius: 9,
                    alignItems: 'center',
                    backgroundColor: active ? colors.amber : colors.cardAlt,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '800',
                      color: active ? '#FFFFFF' : colors.text,
                    }}
                  >
                    {f.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <AppButton
            title={`Download & Share ${format.toUpperCase()}`}
            loading={downloading}
            onPress={handleExportDownload}
          />
        </AppCard>

        {/* Server-Side Backup Section */}
        <AppCard style={{ marginBottom: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <DatabaseBackup size={18} color={colors.amber} />
            <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>
              Full Database Backups
            </Text>
          </View>
          <Text style={{ fontSize: 12, color: colors.textMuted, marginBottom: 12 }}>
            Creates a checksummed JSON snapshot of all farmers, work entries, payments, and
            allocations. Never silently overwrites data during restore.
          </Text>
          <AppButton
            title="Create Full Backup Now"
            variant="amber"
            loading={runBackupMutation.isPending}
            onPress={() => runBackupMutation.mutate()}
          />
        </AppCard>

        <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 8 }}>
          Backup History ({backupsQ.data?.length ?? 0})
        </Text>
        {(backupsQ.data ?? []).length === 0 ? (
          <AppCard>
            <Text style={{ color: colors.textMuted, textAlign: 'center', fontSize: 13 }}>
              No backups created yet.
            </Text>
          </AppCard>
        ) : (
          (backupsQ.data ?? []).map((b) => (
            <AppCard key={b.id} style={{ marginBottom: 8 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>
                {b.fileName}
              </Text>
              <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
                {formatDisplayDate(b.createdAt)} • {b.status} • {b.triggeredBy} •{' '}
                {b.fileSizeBytes ? `${(b.fileSizeBytes / 1024).toFixed(1)} KB` : '—'}
              </Text>
              {b.status === 'SUCCESS' || b.status === 'RESTORED' ? (
                <AppButton
                  title="Validate & Restore"
                  variant="outline"
                  size="sm"
                  icon={<ShieldCheck size={14} color={colors.primary} />}
                  onPress={() => handleValidateRestore(b.id)}
                  style={{ marginTop: 8 }}
                />
              ) : null}
            </AppCard>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
