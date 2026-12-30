import { apiClient, checkBackendHealth } from '../api/client';
import type { ApiResponse } from '../types/api';
import type { SyncPullPayload, SyncPushMutation, SyncPushResultItem } from '../api/endpoints';
import {
  createUuid,
  getDb,
  getSyncMeta,
  normalizePhone,
  normalizeText,
  setSyncMeta,
} from './database';
import { syncQueueRepo } from './repositories/offlineRepository';

const ENTITY_ORDER: Record<string, number> = {
  business_settings: 1,
  farmer: 2,
  work_entry: 3,
  payment: 4,
};

function computeBackoffMs(attempts: number): number {
  const base = 5000 * Math.pow(3, Math.min(attempts, 4));
  return Math.min(base, 5 * 60 * 1000);
}

export interface SyncRunResult {
  success: boolean;
  pushedCount: number;
  pulledCount: number;
  conflictCount: number;
  failedCount: number;
  lastSyncedAt: string | null;
  errorMessage?: string;
}

let activeSyncPromise: Promise<SyncRunResult> | null = null;

async function upsertServerFarmer(db: Awaited<ReturnType<typeof getDb>>, f: SyncPullPayload['farmers'][number]) {
  // Never overwrite a locally pending farmer modification!
  const local = await db.getFirstAsync<{ sync_status: string }>(
    `SELECT sync_status FROM farmers WHERE id = ?`,
    [f.id]
  );
  if (local && local.sync_status !== 'synced') return;

  await db.runAsync(
    `INSERT INTO farmers (
      id, farmer_code, name, normalized_name, phone, normalized_phone,
      village, normalized_village, address, notes, is_archived, archived_at,
      created_at, updated_at, server_updated_at, sync_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')
    ON CONFLICT(id) DO UPDATE SET
      farmer_code = excluded.farmer_code,
      name = excluded.name,
      normalized_name = excluded.normalized_name,
      phone = excluded.phone,
      normalized_phone = excluded.normalized_phone,
      village = excluded.village,
      normalized_village = excluded.normalized_village,
      address = excluded.address,
      notes = excluded.notes,
      is_archived = excluded.is_archived,
      archived_at = excluded.archived_at,
      updated_at = excluded.updated_at,
      server_updated_at = excluded.server_updated_at,
      sync_status = 'synced'`,
    [
      f.id,
      f.farmerCode,
      f.name,
      normalizeText(f.name),
      f.phone,
      normalizePhone(f.phone),
      f.village,
      f.village ? normalizeText(f.village) : null,
      f.address,
      f.notes,
      f.isArchived ? 1 : 0,
      f.archivedAt,
      f.createdAt,
      f.updatedAt,
      f.updatedAt,
    ]
  );
}

async function upsertServerWork(db: Awaited<ReturnType<typeof getDb>>, w: SyncPullPayload['workEntries'][number]) {
  const local = await db.getFirstAsync<{ sync_status: string }>(
    `SELECT sync_status FROM work_entries WHERE id = ?`,
    [w.id]
  );
  if (local && local.sync_status !== 'synced') return;

  await db.runAsync(
    `INSERT INTO work_entries (
      id, work_code, farmer_id, work_type_id, work_type_name, land_condition,
      land_condition_note, work_date, duration_minutes, rate, land_area, land_area_unit,
      amount_charged, notes, client_mutation_id, is_archived, archived_at, archive_reason,
      created_at, updated_at, server_updated_at, sync_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')
    ON CONFLICT(id) DO UPDATE SET
      work_code = excluded.work_code,
      farmer_id = excluded.farmer_id,
      work_type_id = excluded.work_type_id,
      work_type_name = excluded.work_type_name,
      land_condition = excluded.land_condition,
      land_condition_note = excluded.land_condition_note,
      work_date = excluded.work_date,
      duration_minutes = excluded.duration_minutes,
      rate = excluded.rate,
      land_area = excluded.land_area,
      land_area_unit = excluded.land_area_unit,
      amount_charged = excluded.amount_charged,
      notes = excluded.notes,
      client_mutation_id = excluded.client_mutation_id,
      is_archived = excluded.is_archived,
      archived_at = excluded.archived_at,
      archive_reason = excluded.archive_reason,
      updated_at = excluded.updated_at,
      server_updated_at = excluded.server_updated_at,
      sync_status = 'synced'`,
    [
      w.id,
      w.workCode,
      w.farmerId,
      w.workTypeId,
      w.workTypeName,
      w.landCondition,
      w.landConditionNote,
      w.workDate,
      w.durationMinutes,
      w.rate,
      w.landArea,
      w.landAreaUnit,
      w.amountCharged,
      w.notes,
      w.clientMutationId,
      w.isArchived ? 1 : 0,
      w.archivedAt,
      w.archiveReason,
      w.createdAt,
      w.updatedAt,
      w.updatedAt,
    ]
  );
}

async function upsertServerPayment(db: Awaited<ReturnType<typeof getDb>>, p: SyncPullPayload['payments'][number]) {
  const local = await db.getFirstAsync<{ sync_status: string }>(
    `SELECT sync_status FROM payments WHERE id = ?`,
    [p.id]
  );
  if (local && local.sync_status !== 'synced') return;

  await db.runAsync(
    `INSERT INTO payments (
      id, receipt_number, farmer_id, payment_date, amount_received,
      payment_method, reference, notes, idempotency_key, status,
      reversal_reason, reversed_at, created_at, updated_at, server_updated_at, sync_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')
    ON CONFLICT(id) DO UPDATE SET
      receipt_number = excluded.receipt_number,
      farmer_id = excluded.farmer_id,
      payment_date = excluded.payment_date,
      amount_received = excluded.amount_received,
      payment_method = excluded.payment_method,
      reference = excluded.reference,
      notes = excluded.notes,
      idempotency_key = excluded.idempotency_key,
      status = excluded.status,
      reversal_reason = excluded.reversal_reason,
      reversed_at = excluded.reversed_at,
      updated_at = excluded.updated_at,
      server_updated_at = excluded.server_updated_at,
      sync_status = 'synced'`,
    [
      p.id,
      p.receiptNumber,
      p.farmerId,
      p.paymentDate,
      p.amountReceived,
      p.paymentMethod,
      p.reference,
      p.notes,
      p.idempotencyKey,
      p.status,
      p.reversalReason,
      p.reversedAt,
      p.createdAt,
      p.updatedAt,
      p.updatedAt,
    ]
  );
}

export async function runFullSync(options?: { forceRetry?: boolean }): Promise<SyncRunResult> {
  if (activeSyncPromise) return activeSyncPromise;
  activeSyncPromise = executeSync(options).finally(() => {
    activeSyncPromise = null;
  });
  return activeSyncPromise;
}

async function executeSync(options?: { forceRetry?: boolean }): Promise<SyncRunResult> {
  const db = await getDb();

  // Verify backend + DB are truly reachable (Wi-Fi connected does NOT guarantee backend up!)
  const health = await checkBackendHealth();
  if (!health.backendOk || health.databaseStatus !== 'connected') {
    await setSyncMeta('last_sync_status', 'failed');
    await setSyncMeta('last_sync_error', health.message);
    return {
      success: false,
      pushedCount: 0,
      pulledCount: 0,
      conflictCount: await syncQueueRepo.getConflictCount(),
      failedCount: await syncQueueRepo.getPendingCount(),
      lastSyncedAt: await getSyncMeta('last_sync_at'),
      errorMessage: health.message,
    };
  }

  let pushedCount = 0;
  let failedCount = 0;

  try {
    // 1. If manual "Sync Now", clear retry backoff timers so failed items retry immediately
    if (options?.forceRetry) {
      await db.runAsync(
        `UPDATE sync_queue SET next_retry_at = NULL WHERE status IN ('pending', 'failed')`
      );
    }

    // 2. PUSH pending local mutations in dependency order
    const ready = await syncQueueRepo.listReadyMutations(100);
    ready.sort((a, b) => {
      const orderDiff = (ENTITY_ORDER[a.entity_type] ?? 9) - (ENTITY_ORDER[b.entity_type] ?? 9);
      return orderDiff !== 0 ? orderDiff : a.created_at.localeCompare(b.created_at);
    });

    if (ready.length > 0) {
      const payload: SyncPushMutation[] = ready.map((row) => ({
        mutationId: row.mutation_id,
        entityType: row.entity_type,
        operation: row.operation,
        entityId: row.entity_id,
        baseUpdatedAt: row.base_updated_at,
        clientUpdatedAt: row.client_updated_at,
        payload: JSON.parse(row.payload_json),
      }));

      const pushRes = (
        await apiClient.post<ApiResponse<{ serverTime: string; results: SyncPushResultItem[] }>>(
          '/sync/push',
          { mutations: payload },
          { timeout: 30000 }
        )
      ).data.data;
      const rowMap = new Map(ready.map((r) => [r.mutation_id, r]));

      await db.withTransactionAsync(async () => {
        for (const r of pushRes.results) {
          const orig = rowMap.get(r.mutationId);
          if (!orig) continue;

          if (r.status === 'synced' || r.status === 'already_synced') {
            pushedCount += 1;
            await db.runAsync(`DELETE FROM sync_queue WHERE mutation_id = ?`, [r.mutationId]);

            // Update local entity with server-assigned codes, totals, and timestamps
            if (r.entityType === 'farmer' && r.record) {
              const rec = r.record as SyncPullPayload['farmers'][number];
              await db.runAsync(
                `UPDATE farmers SET sync_status = 'synced', farmer_code = ?, server_updated_at = ?, updated_at = ? WHERE id = ?`,
                [rec.farmerCode, rec.updatedAt, rec.updatedAt, r.entityId]
              );
            } else if (r.entityType === 'work_entry' && r.record) {
              const rec = r.record as SyncPullPayload['workEntries'][number];
              await db.runAsync(
                `UPDATE work_entries SET sync_status = 'synced', work_code = ?, rate = ?, amount_charged = ?, server_updated_at = ?, updated_at = ? WHERE id = ?`,
                [rec.workCode, rec.rate, rec.amountCharged, rec.updatedAt, rec.updatedAt, r.entityId]
              );
            } else if (r.entityType === 'payment' && r.record) {
              const rec = r.record as { receiptNumber?: string; updatedAt?: string; id?: string };
              // If server created payment under a different UUID (legacy idempotency), remap gracefully
              await db.runAsync(
                `UPDATE payments SET sync_status = 'synced', receipt_number = COALESCE(?, receipt_number), server_updated_at = COALESCE(?, updated_at) WHERE id = ?`,
                [rec.receiptNumber ?? null, rec.updatedAt ?? null, r.entityId]
              );
              await db.runAsync(
                `UPDATE payment_allocations SET sync_status = 'synced' WHERE payment_id = ?`,
                [r.entityId]
              );
            } else if (r.entityType === 'business_settings' && r.record) {
              const rec = r.record as { updatedAt?: string };
              await db.runAsync(
                `UPDATE business_settings SET sync_status = 'synced', server_updated_at = COALESCE(?, updated_at)`,
                [rec.updatedAt ?? null]
              );
            }
          } else if (r.status === 'conflict') {
            await db.runAsync(
              `UPDATE sync_queue SET status = 'conflict', last_error = ? WHERE mutation_id = ?`,
              [r.errorMessage ?? 'Server record is newer', r.mutationId]
            );
            await db.runAsync(
              `INSERT INTO sync_conflicts (
                id, mutation_id, entity_type, entity_id, local_payload_json,
                server_record_json, reason, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                createUuid(),
                r.mutationId,
                r.entityType,
                r.entityId,
                orig.payload_json,
                JSON.stringify(r.serverRecord ?? {}),
                r.errorMessage ?? 'Modified on another device',
                new Date().toISOString(),
              ]
            );
          } else {
            failedCount += 1;
            const nextAttempts = orig.attempts + 1;
            const nextRetryAt = new Date(Date.now() + computeBackoffMs(nextAttempts)).toISOString();
            await db.runAsync(
              `UPDATE sync_queue SET status = 'failed', attempts = ?, next_retry_at = ?, last_error = ? WHERE mutation_id = ?`,
              [nextAttempts, nextRetryAt, r.errorMessage ?? 'Sync error', r.mutationId]
            );
          }
        }
      });
    }

    // 3. PULL latest server changes incrementally
    const lastSyncAt = await getSyncMeta('last_sync_at');
    const pull = (
      await apiClient.get<ApiResponse<SyncPullPayload>>('/sync/pull', {
        params: lastSyncAt ? { since: lastSyncAt } : undefined,
        timeout: 25000,
      })
    ).data.data;

    let pulledCount = 0;
    await db.withTransactionAsync(async () => {
      // Work types
      for (const wt of pull.workTypes) {
        await db.runAsync(
          `INSERT INTO work_types (id, name, hindi_label, default_rate, default_unit, is_custom, is_active, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name, hindi_label = excluded.hindi_label,
             default_rate = excluded.default_rate, default_unit = excluded.default_unit,
             is_active = excluded.is_active, sort_order = excluded.sort_order`,
          [
            wt.id,
            wt.name,
            wt.hindiLabel,
            wt.defaultRate,
            wt.defaultUnit,
            wt.isCustom ? 1 : 0,
            wt.isActive ? 1 : 0,
            wt.sortOrder,
          ]
        );
      }

      // Business settings (only overwrite if no pending local edit)
      const localSettings = await db.getFirstAsync<{ sync_status: string }>(
        `SELECT sync_status FROM business_settings LIMIT 1`
      );
      if (!localSettings || localSettings.sync_status === 'synced') {
        const s = pull.businessSettings;
        await db.runAsync(`DELETE FROM business_settings`);
        await db.runAsync(
          `INSERT INTO business_settings (
            id, business_name, owner_name, phone, alternate_phone, address, village,
            district, state, logo_url, invoice_prefix, receipt_prefix, statement_prefix,
            invoice_footer_note, upi_id, timezone, currency_code,
            rotavator_sukha_rate, rotavator_kado_rate, cultivator_sukha_rate, cultivator_kado_rate,
            default_work_type_id, default_land_condition, updated_at, server_updated_at, sync_status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')`,
          [
            s.id,
            s.businessName,
            s.ownerName,
            s.phone,
            s.alternatePhone,
            s.address,
            s.village,
            s.district,
            s.state,
            s.logoUrl,
            s.invoicePrefix,
            s.receiptPrefix,
            s.statementPrefix,
            s.invoiceFooterNote,
            s.upiId,
            s.timezone,
            s.currencyCode,
            s.rotavatorSukhaRate,
            s.rotavatorKadoRate,
            s.cultivatorSukhaRate,
            s.cultivatorKadoRate,
            s.defaultWorkTypeId,
            s.defaultLandCondition,
            s.updatedAt,
            s.updatedAt,
          ]
        );
      }

      for (const f of pull.farmers) {
        await upsertServerFarmer(db, f);
        pulledCount += 1;
      }
      for (const w of pull.workEntries) {
        await upsertServerWork(db, w);
        pulledCount += 1;
      }
      for (const p of pull.payments) {
        await upsertServerPayment(db, p);
        pulledCount += 1;
      }
      for (const a of pull.paymentAllocations) {
        await db.runAsync(
          `INSERT INTO payment_allocations (id, payment_id, work_entry_id, allocated_amount, is_reversed, reversed_at, created_at, sync_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'synced')
           ON CONFLICT(id) DO UPDATE SET
             allocated_amount = excluded.allocated_amount,
             is_reversed = excluded.is_reversed,
             reversed_at = excluded.reversed_at,
             sync_status = 'synced'`,
          [a.id, a.paymentId, a.workEntryId, a.allocatedAmount, a.isReversed ? 1 : 0, a.reversedAt, a.createdAt]
        );
      }
    });

    await setSyncMeta('last_sync_at', pull.serverTime);
    const conflictCount = await syncQueueRepo.getConflictCount();
    const statusLabel = conflictCount > 0 ? 'conflict' : failedCount > 0 ? 'failed' : 'success';
    await setSyncMeta('last_sync_status', statusLabel);
    await setSyncMeta('last_sync_error', failedCount > 0 ? `${failedCount} record(s) failed to sync` : '');

    return {
      success: failedCount === 0,
      pushedCount,
      pulledCount,
      conflictCount,
      failedCount,
      lastSyncedAt: pull.serverTime,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Sync failed due to network or server error';
    await setSyncMeta('last_sync_status', 'failed');
    await setSyncMeta('last_sync_error', msg);
    return {
      success: false,
      pushedCount,
      pulledCount: 0,
      conflictCount: await syncQueueRepo.getConflictCount(),
      failedCount: await syncQueueRepo.getPendingCount(),
      lastSyncedAt: await getSyncMeta('last_sync_at'),
      errorMessage: msg,
    };
  }
}

export async function resolveConflictKeepServer(conflictId: string): Promise<void> {
  const db = await getDb();
  const conflict = await db.getFirstAsync<{
    mutation_id: string;
    entity_type: string;
    entity_id: string;
    server_record_json: string;
  }>(`SELECT * FROM sync_conflicts WHERE id = ?`, [conflictId]);
  if (!conflict) return;

  const serverRec = JSON.parse(conflict.server_record_json);
  await db.withTransactionAsync(async () => {
    await db.runAsync(`DELETE FROM sync_queue WHERE mutation_id = ?`, [conflict.mutation_id]);
    await db.runAsync(`DELETE FROM sync_conflicts WHERE id = ?`, [conflictId]);
    if (conflict.entity_type === 'farmer') {
      await db.runAsync(`UPDATE farmers SET sync_status = 'synced' WHERE id = ?`, [conflict.entity_id]);
      await upsertServerFarmer(db, serverRec);
    } else if (conflict.entity_type === 'work_entry') {
      await db.runAsync(`UPDATE work_entries SET sync_status = 'synced' WHERE id = ?`, [conflict.entity_id]);
      await upsertServerWork(db, serverRec);
    } else if (conflict.entity_type === 'business_settings') {
      await db.runAsync(`UPDATE business_settings SET sync_status = 'synced'`);
    }
  });
}

export async function resolveConflictForceLocal(conflictId: string): Promise<SyncRunResult> {
  const db = await getDb();
  const conflict = await db.getFirstAsync<{
    mutation_id: string;
    entity_type: 'farmer' | 'work_entry' | 'payment' | 'business_settings';
    entity_id: string;
    local_payload_json: string;
  }>(`SELECT * FROM sync_conflicts WHERE id = ?`, [conflictId]);
  if (!conflict) return runFullSync();

  const pushRes = (
    await apiClient.post<ApiResponse<{ serverTime: string; results: SyncPushResultItem[] }>>(
      '/sync/push',
      {
        mutations: [
          {
            mutationId: conflict.mutation_id,
            entityType: conflict.entity_type,
            operation: 'update',
            entityId: conflict.entity_id,
            clientUpdatedAt: new Date().toISOString(),
            force: true,
            payload: JSON.parse(conflict.local_payload_json),
          },
        ],
      },
      { timeout: 30000 }
    )
  ).data.data;

  const item = pushRes.results[0];
  if (item && (item.status === 'synced' || item.status === 'already_synced')) {
    await db.withTransactionAsync(async () => {
      await db.runAsync(`DELETE FROM sync_queue WHERE mutation_id = ?`, [conflict.mutation_id]);
      await db.runAsync(`DELETE FROM sync_conflicts WHERE id = ?`, [conflictId]);
    });
  }

  return runFullSync({ forceRetry: true });
}
