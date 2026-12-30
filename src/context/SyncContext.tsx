import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useNetwork } from './NetworkContext';
import { useAuth } from './AuthContext';
import { getDb, getSyncMeta } from '../offline/database';
import { syncQueueRepo } from '../offline/repositories/offlineRepository';
import { runFullSync, SyncRunResult } from '../offline/syncService';

export type SyncStateStatus = 'idle' | 'syncing' | 'synced' | 'failed' | 'conflict';

interface SyncContextValue {
  status: SyncStateStatus;
  pendingCount: number;
  conflictCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  isSyncing: boolean;
  syncNow: (forceRetry?: boolean) => Promise<SyncRunResult | null>;
  refreshCounts: () => Promise<void>;
}

const SyncContext = createContext<SyncContextValue>({
  status: 'idle',
  pendingCount: 0,
  conflictCount: 0,
  lastSyncedAt: null,
  lastError: null,
  isSyncing: false,
  syncNow: async () => null,
  refreshCounts: async () => {},
});

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const { isConnected } = useNetwork();
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const [status, setStatus] = useState<SyncStateStatus>('idle');
  const [pendingCount, setPendingCount] = useState(0);
  const [conflictCount, setConflictCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const prevConnectedRef = useRef<boolean>(isConnected);

  const refreshCounts = useCallback(async () => {
    await getDb();
    const [pending, conflicts, lastAt, metaErr] = await Promise.all([
      syncQueueRepo.getPendingCount(),
      syncQueueRepo.getConflictCount(),
      getSyncMeta('last_sync_at'),
      getSyncMeta('last_sync_error'),
    ]);
    setPendingCount(pending);
    setConflictCount(conflicts);
    setLastSyncedAt(lastAt);
    setLastError(metaErr || null);
    if (conflicts > 0) setStatus('conflict');
    else if (metaErr) setStatus('failed');
    else if (lastAt) setStatus('synced');
  }, []);

  const syncNow = useCallback(
    async (forceRetry = true): Promise<SyncRunResult | null> => {
      if (!isAuthenticated) return null;
      setStatus('syncing');
      setLastError(null);
      const res = await runFullSync({ forceRetry });
      await refreshCounts();
      if (res.conflictCount > 0) {
        setStatus('conflict');
      } else if (res.success) {
        setStatus('synced');
      } else {
        setStatus('failed');
        setLastError(res.errorMessage ?? 'Sync failed. Pending records are saved safely locally.');
      }
      if (res.pushedCount > 0 || res.pulledCount > 0) {
        void queryClient.invalidateQueries();
      }
      return res;
    },
    [isAuthenticated, queryClient, refreshCounts]
  );

  // Initialize SQLite and load persisted sync counts on startup (works even when offline!)
  useEffect(() => {
    void refreshCounts();
  }, [refreshCounts]);

  // Trigger initial sync when authenticated and online
  useEffect(() => {
    if (isAuthenticated && isConnected) {
      void syncNow(false);
    }
  }, [isAuthenticated]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-sync whenever internet returns
  useEffect(() => {
    if (!prevConnectedRef.current && isConnected && isAuthenticated) {
      void syncNow(true);
    }
    prevConnectedRef.current = isConnected;
  }, [isConnected, isAuthenticated, syncNow]);

  // Auto-sync when app returns to foreground
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && isAuthenticated && isConnected) {
        void syncNow(false);
      }
    });
    return () => sub.remove();
  }, [isAuthenticated, isConnected, syncNow]);

  // Periodic background retry when online and pending items exist
  useEffect(() => {
    if (!isAuthenticated || !isConnected || pendingCount === 0) return;
    const timer = setInterval(() => {
      void syncNow(false);
    }, 30_000);
    return () => clearInterval(timer);
  }, [isAuthenticated, isConnected, pendingCount, syncNow]);

  return (
    <SyncContext.Provider
      value={{
        status,
        pendingCount,
        conflictCount,
        lastSyncedAt,
        lastError,
        isSyncing: status === 'syncing',
        syncNow,
        refreshCounts,
      }}
    >
      {children}
    </SyncContext.Provider>
  );
}

export function useSync() {
  return useContext(SyncContext);
}
