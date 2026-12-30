import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  RefreshCw,
  Wifi,
} from 'lucide-react-native';
import { useNetwork } from '../../context/NetworkContext';
import { useSync } from '../../context/SyncContext';
import { useTheme } from '../../context/ThemeContext';
import {
  SyncConflictRow,
  syncQueueRepo,
} from '../../offline/repositories/offlineRepository';
import {
  resolveConflictForceLocal,
  resolveConflictKeepServer,
} from '../../offline/syncService';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';

export function OfflineBanner() {
  const { isConnected } = useNetwork();
  const { status, pendingCount, conflictCount, lastSyncedAt, lastError, isSyncing, syncNow, refreshCounts } =
    useSync();
  const { colors } = useTheme();
  const [conflictsOpen, setConflictsOpen] = useState(false);
  const [conflicts, setConflicts] = useState<SyncConflictRow[]>([]);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const openConflicts = async () => {
    const list = await syncQueueRepo.listConflicts();
    setConflicts(list);
    setConflictsOpen(true);
  };

  const handleResolve = async (id: string, strategy: 'server' | 'local') => {
    setResolvingId(id);
    try {
      if (strategy === 'server') {
        await resolveConflictKeepServer(id);
      } else {
        await resolveConflictForceLocal(id);
      }
      await refreshCounts();
      const remaining = await syncQueueRepo.listConflicts();
      setConflicts(remaining);
      if (remaining.length === 0) setConflictsOpen(false);
    } catch (err) {
      Alert.alert('Resolve Failed', err instanceof Error ? err.message : 'Unable to resolve conflict');
    } finally {
      setResolvingId(null);
    }
  };

  const formatLastSync = (iso: string | null) => {
    if (!iso) return 'Never';
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const barBg = !isConnected
    ? colors.dangerSoft
    : conflictCount > 0 || status === 'failed'
      ? colors.amberSoft
      : colors.cardAlt;

  const accentColor = !isConnected
    ? colors.danger
    : conflictCount > 0 || status === 'failed'
      ? colors.amber
      : colors.primary;

  return (
    <>
      <View
        style={{
          backgroundColor: barBg,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
          paddingVertical: 6,
          paddingHorizontal: 14,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
          {isSyncing ? (
            <ActivityIndicator size="small" color={accentColor} />
          ) : !isConnected ? (
            <CloudOff size={14} color={accentColor} />
          ) : conflictCount > 0 || status === 'failed' ? (
            <AlertTriangle size={14} color={accentColor} />
          ) : status === 'synced' ? (
            <CheckCircle2 size={14} color={accentColor} />
          ) : (
            <Wifi size={14} color={accentColor} />
          )}

          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '700', color: accentColor }}>
              {isSyncing
                ? 'Syncing...'
                : !isConnected
                  ? `Offline Mode${pendingCount > 0 ? ` • ${pendingCount} pending` : ''}`
                  : conflictCount > 0
                    ? `${conflictCount} conflict(s) need review`
                    : pendingCount > 0
                      ? `${pendingCount} pending sync${status === 'failed' ? ' (retry needed)' : ''}`
                      : `Online • Synced (${formatLastSync(lastSyncedAt)})`}
            </Text>
            {status === 'failed' && lastError && isConnected ? (
              <Text numberOfLines={1} style={{ fontSize: 10, color: colors.textMuted }}>
                {lastError}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {conflictCount > 0 ? (
            <TouchableOpacity
              onPress={() => void openConflicts()}
              style={{
                backgroundColor: colors.danger,
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 6,
              }}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '700' }}>Resolve</Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            disabled={isSyncing}
            onPress={() => void syncNow(true)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth: 1,
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: 999,
              opacity: isSyncing ? 0.6 : 1,
            }}
          >
            <RefreshCw size={11} color={colors.text} />
            <Text style={{ color: colors.text, fontSize: 11, fontWeight: '700' }}>Sync Now</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Conflict Resolution Modal */}
      <Modal visible={conflictsOpen} animationType="slide">
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: 16,
              backgroundColor: colors.card,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
            }}
          >
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>
              Resolve Sync Conflicts ({conflicts.length})
            </Text>
            <TouchableOpacity onPress={() => setConflictsOpen(false)}>
              <Text style={{ color: colors.primary, fontWeight: '700' }}>Close</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
            {conflicts.map((c) => (
              <AppCard key={c.id} tone="amber">
                <Text style={{ fontSize: 14, fontWeight: '800', color: colors.text }}>
                  {c.entity_type.toUpperCase()} Conflict
                </Text>
                <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 4 }}>
                  {c.reason}
                </Text>
                <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 8 }}>
                  Local Changes: {c.local_payload_json}
                </Text>
                <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 4 }}>
                  Server Version: {c.server_record_json}
                </Text>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                  <AppButton
                    title="Keep Server"
                    size="sm"
                    variant="secondary"
                    loading={resolvingId === c.id}
                    onPress={() => void handleResolve(c.id, 'server')}
                    style={{ flex: 1 }}
                  />
                  <AppButton
                    title="Keep My Changes"
                    size="sm"
                    variant="amber"
                    loading={resolvingId === c.id}
                    onPress={() => void handleResolve(c.id, 'local')}
                    style={{ flex: 1 }}
                  />
                </View>
              </AppCard>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

export function HighlightedText({
  text,
  query,
  baseStyle,
}: {
  text: string;
  query: string;
  baseStyle: object;
}) {
  const { colors } = useTheme();
  const trimmed = query.trim();
  if (!trimmed) return <Text style={baseStyle}>{text}</Text>;

  const lowerText = text.toLowerCase();
  const lowerQuery = trimmed.toLowerCase();
  const idx = lowerText.indexOf(lowerQuery);
  if (idx === -1) return <Text style={baseStyle}>{text}</Text>;

  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + trimmed.length);
  const after = text.slice(idx + trimmed.length);

  return (
    <Text style={baseStyle}>
      {before}
      <Text style={{ backgroundColor: colors.amberSoft, color: colors.amber, fontWeight: '800' }}>
        {match}
      </Text>
      {after}
    </Text>
  );
}
