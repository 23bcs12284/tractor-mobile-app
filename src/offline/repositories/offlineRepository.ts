import Decimal from 'decimal.js';
import {
  AnalyticsData,
  BusinessSettings,
  DashboardSummary,
  DateFilterValue,
  DerivedPaymentStatus,
  Farmer,
  FarmerStatement,
  LandCondition,
  PaginationMeta,
  PaymentMethod,
  PaymentRecord,
  WorkEntry,
  WorkType,
} from '../../types/api';
import {
  createUuid,
  getDb,
  normalizePhone,
  normalizeText,
} from '../database';
import {
  calculateWorkAmount,
  formatMinutesFriendly,
  moneyAdd,
  moneyMaxZero,
  moneySub,
  resolveConfiguredRate,
  SimplifiedWorkType,
  toDec,
} from '../../utils/money';
import { getTodayISO } from '../../utils/date';

export interface SyncQueueRow {
  mutation_id: string;
  entity_type: 'farmer' | 'work_entry' | 'payment' | 'business_settings';
  operation: 'create' | 'update' | 'delete';
  entity_id: string;
  base_updated_at: string | null;
  client_updated_at: string;
  payload_json: string;
  attempts: number;
  next_retry_at: string | null;
  last_error: string | null;
  status: 'pending' | 'in_flight' | 'failed' | 'conflict';
  created_at: string;
}

export interface SyncConflictRow {
  id: string;
  mutation_id: string;
  entity_type: string;
  entity_id: string;
  local_payload_json: string;
  server_record_json: string;
  reason: string;
  created_at: string;
}

function deriveStatus(charged: string, paid: string): DerivedPaymentStatus {
  const c = toDec(charged);
  const p = toDec(paid);
  if (p.lessThanOrEqualTo(0)) return 'UNPAID';
  if (p.greaterThanOrEqualTo(c)) return 'PAID';
  return 'PARTIALLY_PAID';
}

function buildMeta(page: number, limit: number, total: number): PaginationMeta {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
}

function resolveDateBounds(filter?: DateFilterValue): { start?: string; end?: string } {
  if (!filter) return {};
  if (filter.startDate || filter.endDate) {
    return { start: filter.startDate, end: filter.endDate };
  }
  const todayStr = getTodayISO();
  const [y, m, d] = todayStr.split('-').map(Number);
  const today = new Date(Date.UTC(y, m - 1, d));
  const fmt = (dt: Date) => dt.toISOString().slice(0, 10);
  const shift = (days: number) => new Date(today.getTime() + days * 86_400_000);

  switch (filter.preset) {
    case 'today':
      return { start: todayStr, end: todayStr };
    case 'yesterday': {
      const yStr = fmt(shift(-1));
      return { start: yStr, end: yStr };
    }
    case 'last_7_days':
      return { start: fmt(shift(-6)), end: todayStr };
    case 'last_30_days':
      return { start: fmt(shift(-29)), end: todayStr };
    case 'this_month':
      return { start: fmt(new Date(Date.UTC(y, m - 1, 1))), end: todayStr };
    case 'previous_month':
      return {
        start: fmt(new Date(Date.UTC(y, m - 2, 1))),
        end: fmt(new Date(Date.UTC(y, m - 1, 0))),
      };
    case 'this_year':
      return { start: fmt(new Date(Date.UTC(y, 0, 1))), end: todayStr };
    default:
      return {};
  }
}

async function computeFarmerSummaries(farmerIds?: string[]) {
  const db = await getDb();
  const params = farmerIds && farmerIds.length > 0 ? farmerIds : [];
  const filterClause =
    params.length > 0
      ? `AND w.farmer_id IN (${params.map(() => '?').join(',')})`
      : '';

  const workRows = await db.getAllAsync<{
    id: string;
    farmer_id: string;
    work_date: string;
    amount_charged: string;
    paid_amount: number;
  }>(
    `SELECT
      w.id,
      w.farmer_id,
      w.work_date,
      w.amount_charged,
      COALESCE(SUM(CASE WHEN pa.is_reversed = 0 THEN CAST(pa.allocated_amount AS REAL) ELSE 0 END), 0) AS paid_amount
     FROM work_entries w
     LEFT JOIN payment_allocations pa ON pa.work_entry_id = w.id
     WHERE w.is_archived = 0 ${filterClause}
     GROUP BY w.id`,
    params
  );

  // Recompute paid amounts with exact decimal.js from raw allocation rows
  const allocRows = await db.getAllAsync<{
    work_entry_id: string;
    allocated_amount: string;
  }>(
    `SELECT work_entry_id, allocated_amount FROM payment_allocations WHERE is_reversed = 0`
  );
  const paidByWork = new Map<string, Decimal>();
  for (const a of allocRows) {
    paidByWork.set(
      a.work_entry_id,
      (paidByWork.get(a.work_entry_id) ?? new Decimal(0)).plus(toDec(a.allocated_amount))
    );
  }

  const payDates = await db.getAllAsync<{ farmer_id: string; last_payment_date: string }>(
    `SELECT farmer_id, MAX(payment_date) AS last_payment_date FROM payments WHERE status = 'ACTIVE' GROUP BY farmer_id`
  );
  const lastPayMap = new Map(payDates.map((p) => [p.farmer_id, p.last_payment_date]));

  const map = new Map<
    string,
    {
      totalWorkEntries: number;
      totalBilled: string;
      totalReceived: string;
      outstandingBalance: string;
      lastWorkDate: string | null;
      lastPaymentDate: string | null;
      oldestPendingWorkDate: string | null;
    }
  >();

  for (const w of workRows) {
    const existing = map.get(w.farmer_id) ?? {
      totalWorkEntries: 0,
      totalBilled: '0.00',
      totalReceived: '0.00',
      outstandingBalance: '0.00',
      lastWorkDate: null,
      lastPaymentDate: lastPayMap.get(w.farmer_id) ?? null,
      oldestPendingWorkDate: null,
    };
    const paid = paidByWork.get(w.id) ?? new Decimal(0);
    const charged = toDec(w.amount_charged);
    existing.totalWorkEntries += 1;
    existing.totalBilled = moneyAdd(existing.totalBilled, charged.toFixed(2));
    existing.totalReceived = moneyAdd(existing.totalReceived, paid.toFixed(2));
    if (!existing.lastWorkDate || w.work_date > existing.lastWorkDate) {
      existing.lastWorkDate = w.work_date;
    }
    if (charged.greaterThan(paid)) {
      if (!existing.oldestPendingWorkDate || w.work_date < existing.oldestPendingWorkDate) {
        existing.oldestPendingWorkDate = w.work_date;
      }
    }
    map.set(w.farmer_id, existing);
  }

  for (const [fId, s] of map.entries()) {
    s.outstandingBalance = moneyMaxZero(moneySub(s.totalBilled, s.totalReceived));
    map.set(fId, s);
  }

  return { map, lastPayMap };
}

// =======================================================
// FARMERS REPOSITORY
// =======================================================
export const farmerRepo = {
  async list(params: {
    page?: number;
    limit?: number;
    search?: string;
    includeArchived?: boolean;
    onlyWithBalance?: boolean;
    pendingDays?: number;
    sortBy?: 'name' | 'createdAt' | 'balance' | 'lastWorkDate';
    sortOrder?: 'asc' | 'desc';
  } = {}): Promise<{ data: Farmer[]; meta: PaginationMeta }> {
    const db = await getDb();
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(100, Math.max(1, params.limit ?? 20));
    const whereParts: string[] = [];
    const args: (string | number)[] = [];

    if (!params.includeArchived) {
      whereParts.push('is_archived = 0');
    }
    if (params.search && params.search.trim().length > 0) {
      const q = params.search.trim().toLowerCase();
      const digits = q.replace(/\D/g, '');
      whereParts.push(
        '(normalized_name LIKE ? OR normalized_village LIKE ? OR LOWER(farmer_code) LIKE ? OR (? != "" AND normalized_phone LIKE ?))'
      );
      args.push(`%${q}%`, `%${q}%`, `%${q}%`, digits, `%${digits}%`);
    }

    const whereSql = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';
    const rows = await db.getAllAsync<{
      id: string;
      farmer_code: string;
      name: string;
      phone: string | null;
      village: string | null;
      address: string | null;
      notes: string | null;
      is_archived: number;
      created_at: string;
      updated_at: string;
    }>(`SELECT * FROM farmers ${whereSql} ORDER BY name ASC`, args);

    const { map, lastPayMap } = await computeFarmerSummaries();

    let enriched: Farmer[] = rows.map((r) => {
      const s = map.get(r.id);
      return {
        id: r.id,
        farmerCode: r.farmer_code,
        name: r.name,
        phone: r.phone,
        village: r.village,
        address: r.address,
        notes: r.notes,
        isArchived: Boolean(r.is_archived),
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        totalWorkEntries: s?.totalWorkEntries ?? 0,
        totalBilled: s?.totalBilled ?? '0.00',
        totalReceived: s?.totalReceived ?? '0.00',
        outstandingBalance: s?.outstandingBalance ?? '0.00',
        lastWorkDate: s?.lastWorkDate ?? null,
        lastPaymentDate: s?.lastPaymentDate ?? lastPayMap.get(r.id) ?? null,
        oldestPendingWorkDate: s?.oldestPendingWorkDate ?? null,
      };
    });

    if (params.onlyWithBalance || params.pendingDays) {
      enriched = enriched.filter((f) => toDec(f.outstandingBalance).greaterThan(0));
    }
    if (params.pendingDays) {
      const [y, m, d] = getTodayISO().split('-').map(Number);
      const cutoff = new Date(Date.UTC(y, m - 1, d) - params.pendingDays * 86_400_000)
        .toISOString()
        .slice(0, 10);
      enriched = enriched.filter(
        (f) => f.oldestPendingWorkDate !== null && f.oldestPendingWorkDate <= cutoff
      );
    }

    const dir = params.sortOrder === 'desc' ? -1 : 1;
    enriched.sort((a, b) => {
      if (params.sortBy === 'balance') {
        return toDec(a.outstandingBalance).comparedTo(toDec(b.outstandingBalance)) * dir;
      }
      if (params.sortBy === 'lastWorkDate') {
        return (a.lastWorkDate ?? '').localeCompare(b.lastWorkDate ?? '') * dir;
      }
      if (params.sortBy === 'createdAt') {
        return a.createdAt.localeCompare(b.createdAt) * dir;
      }
      return a.name.localeCompare(b.name) * dir;
    });

    const total = enriched.length;
    const start = (page - 1) * limit;
    return {
      data: enriched.slice(start, start + limit),
      meta: buildMeta(page, limit, total),
    };
  },

  async search(params: { q: string; page?: number; limit?: number }) {
    return this.list({
      search: params.q,
      page: params.page ?? 1,
      limit: params.limit ?? 20,
      sortBy: params.q.trim() ? 'name' : 'createdAt',
      sortOrder: params.q.trim() ? 'asc' : 'desc',
    });
  },

  async getById(id: string): Promise<Farmer | null> {
    const db = await getDb();
    const r = await db.getFirstAsync<{
      id: string;
      farmer_code: string;
      name: string;
      phone: string | null;
      village: string | null;
      address: string | null;
      notes: string | null;
      is_archived: number;
      created_at: string;
      updated_at: string;
    }>(`SELECT * FROM farmers WHERE id = ?`, [id]);
    if (!r) return null;

    const { map, lastPayMap } = await computeFarmerSummaries([id]);
    const s = map.get(id);
    return {
      id: r.id,
      farmerCode: r.farmer_code,
      name: r.name,
      phone: r.phone,
      village: r.village,
      address: r.address,
      notes: r.notes,
      isArchived: Boolean(r.is_archived),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      totalWorkEntries: s?.totalWorkEntries ?? 0,
      totalBilled: s?.totalBilled ?? '0.00',
      totalReceived: s?.totalReceived ?? '0.00',
      outstandingBalance: s?.outstandingBalance ?? '0.00',
      lastWorkDate: s?.lastWorkDate ?? null,
      lastPaymentDate: s?.lastPaymentDate ?? lastPayMap.get(id) ?? null,
      oldestPendingWorkDate: s?.oldestPendingWorkDate ?? null,
    };
  },

  async create(input: {
    name: string;
    phone?: string | null;
    village?: string | null;
    address?: string | null;
    notes?: string | null;
    confirmDuplicate?: boolean;
  }): Promise<Farmer> {
    const db = await getDb();
    const cleanName = input.name.trim().replace(/\s+/g, ' ');
    const normName = normalizeText(cleanName);
    const normPhone = normalizePhone(input.phone);

    if (!input.confirmDuplicate) {
      const dup = await db.getFirstAsync<{ name: string; farmer_code: string }>(
        `SELECT name, farmer_code FROM farmers
         WHERE is_archived = 0 AND (normalized_name = ? OR (? IS NOT NULL AND normalized_phone = ?))
         LIMIT 1`,
        [normName, normPhone, normPhone]
      );
      if (dup) {
        const err = new Error(
          `A farmer matching "${dup.name}" (${dup.farmer_code}) already exists locally.`
        ) as Error & { code?: string };
        err.code = 'POSSIBLE_DUPLICATE_FARMER';
        throw err;
      }
    }

    const id = createUuid();
    const mutationId = `frm-create-${id}`;
    const now = new Date().toISOString();
    const localCode = `FRM-L${id.slice(0, 4).toUpperCase()}`;

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO farmers (
          id, farmer_code, name, normalized_name, phone, normalized_phone,
          village, normalized_village, address, notes, is_archived,
          created_at, updated_at, server_updated_at, sync_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, NULL, 'pending_create')`,
        [
          id,
          localCode,
          cleanName,
          normName,
          input.phone?.trim() || null,
          normPhone,
          input.village?.trim() || null,
          input.village?.trim() ? normalizeText(input.village) : null,
          input.address?.trim() || null,
          input.notes?.trim() || null,
          now,
          now,
        ]
      );

      await db.runAsync(
        `INSERT INTO sync_queue (
          mutation_id, entity_type, operation, entity_id, base_updated_at,
          client_updated_at, payload_json, attempts, status, created_at
        ) VALUES (?, 'farmer', 'create', ?, NULL, ?, ?, 0, 'pending', ?)`,
        [
          mutationId,
          id,
          now,
          JSON.stringify({
            name: cleanName,
            phone: input.phone?.trim() || null,
            village: input.village?.trim() || null,
            address: input.address?.trim() || null,
            notes: input.notes?.trim() || null,
          }),
          now,
        ]
      );
    });

    return (await this.getById(id))!;
  },

  async update(
    id: string,
    input: {
      name?: string;
      phone?: string | null;
      village?: string | null;
      address?: string | null;
      notes?: string | null;
    }
  ): Promise<Farmer> {
    const db = await getDb();
    const existing = await db.getFirstAsync<{
      name: string;
      phone: string | null;
      village: string | null;
      address: string | null;
      notes: string | null;
      server_updated_at: string | null;
      sync_status: string;
    }>(`SELECT name, phone, village, address, notes, server_updated_at, sync_status FROM farmers WHERE id = ?`, [
      id,
    ]);
    if (!existing) throw new Error('Farmer not found locally.');

    const nextName = input.name !== undefined ? input.name.trim().replace(/\s+/g, ' ') : existing.name;
    const nextPhone = input.phone !== undefined ? input.phone?.trim() || null : existing.phone;
    const nextVillage = input.village !== undefined ? input.village?.trim() || null : existing.village;
    const nextAddress = input.address !== undefined ? input.address?.trim() || null : existing.address;
    const nextNotes = input.notes !== undefined ? input.notes?.trim() || null : existing.notes;
    const now = new Date().toISOString();
    const isPendingCreate = existing.sync_status === 'pending_create';
    const nextSyncStatus = isPendingCreate ? 'pending_create' : 'pending_update';

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE farmers SET
          name = ?, normalized_name = ?, phone = ?, normalized_phone = ?,
          village = ?, normalized_village = ?, address = ?, notes = ?,
          updated_at = ?, sync_status = ?
         WHERE id = ?`,
        [
          nextName,
          normalizeText(nextName),
          nextPhone,
          normalizePhone(nextPhone),
          nextVillage,
          nextVillage ? normalizeText(nextVillage) : null,
          nextAddress,
          nextNotes,
          now,
          nextSyncStatus,
          id,
        ]
      );

      if (isPendingCreate) {
        // Coalesce into existing pending create mutation
        await db.runAsync(
          `UPDATE sync_queue SET payload_json = ?, client_updated_at = ?, status = 'pending', next_retry_at = NULL
           WHERE entity_type = 'farmer' AND entity_id = ? AND operation = 'create'`,
          [
            JSON.stringify({
              name: nextName,
              phone: nextPhone,
              village: nextVillage,
              address: nextAddress,
              notes: nextNotes,
            }),
            now,
            id,
          ]
        );
      } else {
        await db.runAsync(
          `INSERT INTO sync_queue (
            mutation_id, entity_type, operation, entity_id, base_updated_at,
            client_updated_at, payload_json, attempts, status, created_at
          ) VALUES (?, 'farmer', 'update', ?, ?, ?, ?, 0, 'pending', ?)`,
          [
            `frm-upd-${createUuid()}`,
            id,
            existing.server_updated_at,
            now,
            JSON.stringify({
              name: nextName,
              phone: nextPhone,
              village: nextVillage,
              address: nextAddress,
              notes: nextNotes,
            }),
            now,
          ]
        );
      }
    });

    return (await this.getById(id))!;
  },

  async archive(id: string): Promise<Farmer> {
    const db = await getDb();
    const existing = await db.getFirstAsync<{
      server_updated_at: string | null;
      sync_status: string;
    }>(`SELECT server_updated_at, sync_status FROM farmers WHERE id = ?`, [id]);
    if (!existing) throw new Error('Farmer not found locally.');

    const now = new Date().toISOString();
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE farmers SET is_archived = 1, archived_at = ?, updated_at = ?, sync_status = 'pending_delete' WHERE id = ?`,
        [now, now, id]
      );

      if (existing.sync_status === 'pending_create') {
        // Never uploaded to server yet — simply drop its pending create
        await db.runAsync(
          `DELETE FROM sync_queue WHERE entity_type = 'farmer' AND entity_id = ? AND operation = 'create'`,
          [id]
        );
      } else {
        await db.runAsync(
          `INSERT INTO sync_queue (
            mutation_id, entity_type, operation, entity_id, base_updated_at,
            client_updated_at, payload_json, attempts, status, created_at
          ) VALUES (?, 'farmer', 'delete', ?, ?, ?, '{}', 0, 'pending', ?)`,
          [`frm-del-${createUuid()}`, id, existing.server_updated_at, now, now]
        );
      }
    });

    return (await this.getById(id))!;
  },
};

// =======================================================
// SETTINGS REPOSITORY
// =======================================================
export const settingsRepo = {
  async get(): Promise<BusinessSettings> {
    const db = await getDb();
    const row = await db.getFirstAsync<{
      id: string;
      business_name: string;
      owner_name: string;
      phone: string | null;
      alternate_phone: string | null;
      address: string | null;
      village: string | null;
      district: string | null;
      state: string | null;
      logo_url: string | null;
      invoice_prefix: string;
      receipt_prefix: string;
      statement_prefix: string;
      invoice_footer_note: string | null;
      upi_id: string | null;
      timezone: string;
      currency_code: string;
      rotavator_sukha_rate: string | null;
      rotavator_kado_rate: string | null;
      cultivator_sukha_rate: string | null;
      cultivator_kado_rate: string | null;
      default_work_type_id: string | null;
      default_land_condition: LandCondition | null;
    }>(`SELECT * FROM business_settings LIMIT 1`);

    if (!row) {
      return {
        id: 'local-default',
        businessName: 'Tractor & Agricultural Services',
        ownerName: 'Kundan Kumar',
        phone: null,
        alternatePhone: null,
        address: null,
        village: null,
        district: null,
        state: null,
        logoUrl: null,
        invoicePrefix: 'INV',
        receiptPrefix: 'RCP',
        statementPrefix: 'STM',
        invoiceFooterNote: 'Dhanyawad! Thank you for your business.',
        upiId: null,
        timezone: 'Asia/Kolkata',
        currencyCode: 'INR',
        rotavatorSukhaRate: null,
        rotavatorKadoRate: null,
        cultivatorSukhaRate: null,
        cultivatorKadoRate: null,
        defaultWorkTypeId: null,
        defaultLandCondition: null,
      };
    }

    return {
      id: row.id,
      businessName: row.business_name,
      ownerName: row.owner_name,
      phone: row.phone,
      alternatePhone: row.alternate_phone,
      address: row.address,
      village: row.village,
      district: row.district,
      state: row.state,
      logoUrl: row.logo_url,
      invoicePrefix: row.invoice_prefix,
      receiptPrefix: row.receipt_prefix,
      statementPrefix: row.statement_prefix,
      invoiceFooterNote: row.invoice_footer_note,
      upiId: row.upi_id,
      timezone: row.timezone,
      currencyCode: row.currency_code,
      rotavatorSukhaRate: row.rotavator_sukha_rate,
      rotavatorKadoRate: row.rotavator_kado_rate,
      cultivatorSukhaRate: row.cultivator_sukha_rate,
      cultivatorKadoRate: row.cultivator_kado_rate,
      defaultWorkTypeId: row.default_work_type_id,
      defaultLandCondition: row.default_land_condition,
    };
  },

  async update(patch: Partial<BusinessSettings>): Promise<BusinessSettings> {
    const db = await getDb();
    const current = await this.get();
    const existingRow = await db.getFirstAsync<{ id: string; server_updated_at: string | null }>(
      `SELECT id, server_updated_at FROM business_settings LIMIT 1`
    );
    const id = existingRow?.id ?? createUuid();
    const now = new Date().toISOString();
    const merged: BusinessSettings = { ...current, ...patch, id };

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO business_settings (
          id, business_name, owner_name, phone, alternate_phone, address, village,
          district, state, logo_url, invoice_prefix, receipt_prefix, statement_prefix,
          invoice_footer_note, upi_id, timezone, currency_code,
          rotavator_sukha_rate, rotavator_kado_rate, cultivator_sukha_rate, cultivator_kado_rate,
          default_work_type_id, default_land_condition, updated_at, server_updated_at, sync_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_update')
        ON CONFLICT(id) DO UPDATE SET
          business_name = excluded.business_name,
          owner_name = excluded.owner_name,
          phone = excluded.phone,
          village = excluded.village,
          district = excluded.district,
          state = excluded.state,
          upi_id = excluded.upi_id,
          invoice_footer_note = excluded.invoice_footer_note,
          rotavator_sukha_rate = excluded.rotavator_sukha_rate,
          rotavator_kado_rate = excluded.rotavator_kado_rate,
          cultivator_sukha_rate = excluded.cultivator_sukha_rate,
          cultivator_kado_rate = excluded.cultivator_kado_rate,
          updated_at = excluded.updated_at,
          sync_status = 'pending_update'`,
        [
          id,
          merged.businessName,
          merged.ownerName,
          merged.phone ?? null,
          merged.alternatePhone ?? null,
          merged.address ?? null,
          merged.village ?? null,
          merged.district ?? null,
          merged.state ?? null,
          merged.logoUrl ?? null,
          merged.invoicePrefix,
          merged.receiptPrefix,
          merged.statementPrefix,
          merged.invoiceFooterNote ?? null,
          merged.upiId ?? null,
          merged.timezone,
          merged.currencyCode,
          merged.rotavatorSukhaRate ?? null,
          merged.rotavatorKadoRate ?? null,
          merged.cultivatorSukhaRate ?? null,
          merged.cultivatorKadoRate ?? null,
          merged.defaultWorkTypeId ?? null,
          merged.defaultLandCondition ?? null,
          now,
          existingRow?.server_updated_at ?? null,
        ]
      );

      await db.runAsync(
        `DELETE FROM sync_queue WHERE entity_type = 'business_settings' AND status = 'pending'`
      );
      await db.runAsync(
        `INSERT INTO sync_queue (
          mutation_id, entity_type, operation, entity_id, base_updated_at,
          client_updated_at, payload_json, attempts, status, created_at
        ) VALUES (?, 'business_settings', 'update', ?, ?, ?, ?, 0, 'pending', ?)`,
        [
          `set-upd-${createUuid()}`,
          id,
          existingRow?.server_updated_at ?? null,
          now,
          JSON.stringify(patch),
          now,
        ]
      );
    });

    return this.get();
  },

  async listWorkTypes(): Promise<WorkType[]> {
    const db = await getDb();
    const rows = await db.getAllAsync<{
      id: string;
      name: string;
      hindi_label: string | null;
      default_rate: string | null;
      default_unit: string | null;
      is_custom: number;
      is_active: number;
      sort_order: number;
    }>(`SELECT * FROM work_types WHERE is_active = 1 ORDER BY sort_order ASC, name ASC`);

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      hindiLabel: r.hindi_label,
      defaultRate: r.default_rate,
      defaultUnit: r.default_unit,
      isCustom: Boolean(r.is_custom),
      isActive: Boolean(r.is_active),
      sortOrder: r.sort_order,
    }));
  },
};

// =======================================================
// WORK ENTRIES REPOSITORY
// =======================================================
export const workRepo = {
  async list(params: DateFilterValue & {
    page?: number;
    limit?: number;
    farmerId?: string;
    paymentStatus?: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'OUTSTANDING';
    includeArchived?: boolean;
    search?: string;
    sortBy?: 'workDate' | 'amountCharged' | 'createdAt';
    sortOrder?: 'asc' | 'desc';
  } = {}): Promise<{ data: WorkEntry[]; meta: PaginationMeta }> {
    const db = await getDb();
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(100, Math.max(1, params.limit ?? 20));
    const bounds = resolveDateBounds(params);

    const whereParts: string[] = [];
    const args: (string | number)[] = [];
    if (!params.includeArchived) whereParts.push('w.is_archived = 0');
    if (params.farmerId) {
      whereParts.push('w.farmer_id = ?');
      args.push(params.farmerId);
    }
    if (bounds.start) {
      whereParts.push('w.work_date >= ?');
      args.push(bounds.start);
    }
    if (bounds.end) {
      whereParts.push('w.work_date <= ?');
      args.push(bounds.end);
    }
    if (params.search && params.search.trim()) {
      const like = `%${params.search.trim().toLowerCase()}%`;
      whereParts.push(
        '(f.normalized_name LIKE ? OR LOWER(w.work_type_name) LIKE ? OR LOWER(w.work_code) LIKE ?)'
      );
      args.push(like, like, like);
    }

    const whereSql = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';
    const rows = await db.getAllAsync<{
      id: string;
      work_code: string;
      farmer_id: string;
      farmer_name: string;
      farmer_code: string;
      farmer_phone: string | null;
      farmer_village: string | null;
      work_type_id: string | null;
      work_type_name: string;
      land_condition: LandCondition;
      land_condition_note: string | null;
      work_date: string;
      duration_minutes: number;
      rate: string | null;
      land_area: string | null;
      land_area_unit: string | null;
      amount_charged: string;
      notes: string | null;
      is_archived: number;
      archive_reason: string | null;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT w.*, f.name AS farmer_name, f.farmer_code, f.phone AS farmer_phone, f.village AS farmer_village
       FROM work_entries w
       LEFT JOIN farmers f ON f.id = w.farmer_id
       ${whereSql}`,
      args
    );

    const allocs = await db.getAllAsync<{ work_entry_id: string; allocated_amount: string }>(
      `SELECT work_entry_id, allocated_amount FROM payment_allocations WHERE is_reversed = 0`
    );
    const paidMap = new Map<string, Decimal>();
    for (const a of allocs) {
      paidMap.set(
        a.work_entry_id,
        (paidMap.get(a.work_entry_id) ?? new Decimal(0)).plus(toDec(a.allocated_amount))
      );
    }

    let items: WorkEntry[] = rows.map((r) => {
      const paid = (paidMap.get(r.id) ?? new Decimal(0)).toFixed(2);
      const pending = moneyMaxZero(moneySub(r.amount_charged, paid));
      return {
        id: r.id,
        workCode: r.work_code,
        farmerId: r.farmer_id,
        farmerName: r.farmer_name ?? 'Unknown Farmer',
        farmerCode: r.farmer_code ?? '',
        farmerPhone: r.farmer_phone,
        farmerVillage: r.farmer_village,
        workTypeId: r.work_type_id,
        workTypeName: r.work_type_name,
        landCondition: r.land_condition,
        landConditionNote: r.land_condition_note,
        workDate: r.work_date,
        durationMinutes: r.duration_minutes,
        durationFormatted: formatMinutesFriendly(r.duration_minutes),
        decimalHours: (r.duration_minutes / 60).toFixed(2),
        rate: r.rate,
        landArea: r.land_area,
        landAreaUnit: r.land_area_unit,
        amountCharged: toDec(r.amount_charged).toFixed(2),
        amountPaid: paid,
        pendingAmount: pending,
        paymentStatus: deriveStatus(r.amount_charged, paid),
        notes: r.notes,
        isArchived: Boolean(r.is_archived),
        archiveReason: r.archive_reason,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
    });

    if (params.paymentStatus === 'OUTSTANDING') {
      items = items.filter((w) => toDec(w.pendingAmount).greaterThan(0));
    } else if (params.paymentStatus) {
      items = items.filter((w) => w.paymentStatus === params.paymentStatus);
    }

    const dir = params.sortOrder === 'asc' ? 1 : -1;
    items.sort((a, b) => {
      if (params.sortBy === 'amountCharged') {
        return toDec(a.amountCharged).comparedTo(toDec(b.amountCharged)) * dir;
      }
      if (params.sortBy === 'createdAt') {
        return a.createdAt.localeCompare(b.createdAt) * dir;
      }
      return (a.workDate.localeCompare(b.workDate) || a.createdAt.localeCompare(b.createdAt)) * dir;
    });

    const total = items.length;
    const start = (page - 1) * limit;
    return {
      data: items.slice(start, start + limit),
      meta: buildMeta(page, limit, total),
    };
  },

  async getById(id: string): Promise<WorkEntry | null> {
    const db = await getDb();
    const res = await this.list({ includeArchived: true, limit: 10000 });
    const entry = res.data.find((w) => w.id === id);
    if (!entry) return null;

    const allocRows = await db.getAllAsync<{
      id: string;
      payment_id: string;
      allocated_amount: string;
      is_reversed: number;
      reversed_at: string | null;
      created_at: string;
      receipt_number: string;
      payment_date: string;
      payment_method: PaymentMethod;
      amount_received: string;
      reference: string | null;
      status: 'ACTIVE' | 'REVERSED';
      reversal_reason: string | null;
    }>(
      `SELECT pa.*, p.receipt_number, p.payment_date, p.payment_method, p.amount_received,
              p.reference, p.status, p.reversal_reason
       FROM payment_allocations pa
       INNER JOIN payments p ON p.id = pa.payment_id
       WHERE pa.work_entry_id = ?
       ORDER BY pa.created_at DESC`,
      [id]
    );

    return {
      ...entry,
      allocations: allocRows.map((a) => ({
        id: a.id,
        paymentId: a.payment_id,
        allocatedAmount: a.allocated_amount,
        isReversed: Boolean(a.is_reversed),
        reversedAt: a.reversed_at,
        createdAt: a.created_at,
        payment: {
          id: a.payment_id,
          receiptNumber: a.receipt_number,
          paymentDate: a.payment_date,
          paymentMethod: a.payment_method,
          amountReceived: a.amount_received,
          reference: a.reference,
          status: a.status,
          reversalReason: a.reversal_reason,
        },
      })),
    };
  },

  async create(input: {
    farmerId: string;
    workDate?: string;
    workTypeName: SimplifiedWorkType;
    landCondition: 'SUKHA' | 'KADHO';
    durationMinutes: number;
    clientMutationId?: string | null;
  }): Promise<WorkEntry> {
    const settings = await settingsRepo.get();
    const { rate, label } = resolveConfiguredRate(settings, input.workTypeName, input.landCondition);
    if (!rate) {
      throw new Error(`Rate for ${label} is not configured in Settings.`);
    }
    if (!Number.isInteger(input.durationMinutes) || input.durationMinutes <= 0) {
      throw new Error('Working duration must be greater than 0 minutes.');
    }
    const amountCharged = calculateWorkAmount(rate, input.durationMinutes);
    const db = await getDb();
    const id = createUuid();
    const mutationId = input.clientMutationId || `wrk-create-${id}`;
    const now = new Date().toISOString();
    const workDate = input.workDate || getTodayISO();
    const localCode = `WRK-L${id.slice(0, 5).toUpperCase()}`;

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO work_entries (
          id, work_code, farmer_id, work_type_id, work_type_name, land_condition,
          work_date, duration_minutes, rate, amount_charged, client_mutation_id,
          is_archived, created_at, updated_at, server_updated_at, sync_status
        ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, NULL, 'pending_create')`,
        [
          id,
          localCode,
          input.farmerId,
          input.workTypeName,
          input.landCondition,
          workDate,
          input.durationMinutes,
          rate,
          amountCharged,
          mutationId,
          now,
          now,
        ]
      );

      await db.runAsync(
        `INSERT INTO sync_queue (
          mutation_id, entity_type, operation, entity_id, base_updated_at,
          client_updated_at, payload_json, attempts, status, created_at
        ) VALUES (?, 'work_entry', 'create', ?, NULL, ?, ?, 0, 'pending', ?)`,
        [
          mutationId,
          id,
          now,
          JSON.stringify({
            farmerId: input.farmerId,
            workDate,
            workTypeName: input.workTypeName,
            landCondition: input.landCondition,
            durationMinutes: input.durationMinutes,
          }),
          now,
        ]
      );
    });

    return (await this.getById(id))!;
  },

  async update(
    id: string,
    input: {
      farmerId?: string;
      workDate?: string;
      workTypeName: SimplifiedWorkType;
      landCondition: 'SUKHA' | 'KADHO';
      durationMinutes: number;
    }
  ): Promise<WorkEntry> {
    const db = await getDb();
    const existing = await db.getFirstAsync<{
      farmer_id: string;
      work_date: string;
      server_updated_at: string | null;
      sync_status: string;
    }>(`SELECT farmer_id, work_date, server_updated_at, sync_status FROM work_entries WHERE id = ?`, [id]);
    if (!existing) throw new Error('Work entry not found locally.');

    const settings = await settingsRepo.get();
    const { rate, label } = resolveConfiguredRate(settings, input.workTypeName, input.landCondition);
    if (!rate) {
      throw new Error(`Rate for ${label} is not configured in Settings.`);
    }
    const amountCharged = calculateWorkAmount(rate, input.durationMinutes);
    const now = new Date().toISOString();
    const isPendingCreate = existing.sync_status === 'pending_create';

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE work_entries SET
          farmer_id = ?, work_date = ?, work_type_name = ?, land_condition = ?,
          duration_minutes = ?, rate = ?, amount_charged = ?, updated_at = ?, sync_status = ?
         WHERE id = ?`,
        [
          input.farmerId ?? existing.farmer_id,
          input.workDate ?? existing.work_date,
          input.workTypeName,
          input.landCondition,
          input.durationMinutes,
          rate,
          amountCharged,
          now,
          isPendingCreate ? 'pending_create' : 'pending_update',
          id,
        ]
      );

      const payload = JSON.stringify({
        farmerId: input.farmerId ?? existing.farmer_id,
        workDate: input.workDate ?? existing.work_date,
        workTypeName: input.workTypeName,
        landCondition: input.landCondition,
        durationMinutes: input.durationMinutes,
      });

      if (isPendingCreate) {
        await db.runAsync(
          `UPDATE sync_queue SET payload_json = ?, client_updated_at = ?, status = 'pending', next_retry_at = NULL
           WHERE entity_type = 'work_entry' AND entity_id = ? AND operation = 'create'`,
          [payload, now, id]
        );
      } else {
        await db.runAsync(
          `INSERT INTO sync_queue (
            mutation_id, entity_type, operation, entity_id, base_updated_at,
            client_updated_at, payload_json, attempts, status, created_at
          ) VALUES (?, 'work_entry', 'update', ?, ?, ?, ?, 0, 'pending', ?)`,
          [`wrk-upd-${createUuid()}`, id, existing.server_updated_at, now, payload, now]
        );
      }
    });

    return (await this.getById(id))!;
  },

  async archive(id: string, reason?: string): Promise<WorkEntry> {
    const db = await getDb();
    const entry = await this.getById(id);
    if (!entry) throw new Error('Work entry not found locally.');
    if (toDec(entry.amountPaid).greaterThan(0)) {
      throw new Error(
        `Cannot archive this work entry because ₹${entry.amountPaid} is allocated to it. Reverse those payments first.`
      );
    }

    const row = await db.getFirstAsync<{ server_updated_at: string | null; sync_status: string }>(
      `SELECT server_updated_at, sync_status FROM work_entries WHERE id = ?`,
      [id]
    );
    const now = new Date().toISOString();

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE work_entries SET is_archived = 1, archived_at = ?, archive_reason = ?, updated_at = ?, sync_status = 'pending_delete' WHERE id = ?`,
        [now, reason ?? 'Archived locally', now, id]
      );

      if (row?.sync_status === 'pending_create') {
        await db.runAsync(
          `DELETE FROM sync_queue WHERE entity_type = 'work_entry' AND entity_id = ? AND operation = 'create'`,
          [id]
        );
      } else {
        await db.runAsync(
          `INSERT INTO sync_queue (
            mutation_id, entity_type, operation, entity_id, base_updated_at,
            client_updated_at, payload_json, attempts, status, created_at
          ) VALUES (?, 'work_entry', 'delete', ?, ?, ?, ?, 0, 'pending', ?)`,
          [
            `wrk-del-${createUuid()}`,
            id,
            row?.server_updated_at ?? null,
            now,
            JSON.stringify({ reason: reason ?? 'Archived locally' }),
            now,
          ]
        );
      }
    });

    return (await this.getById(id))!;
  },
};

// =======================================================
// PAYMENTS REPOSITORY
// =======================================================
export const paymentRepo = {
  async list(params: DateFilterValue & {
    page?: number;
    limit?: number;
    farmerId?: string;
    paymentMethod?: PaymentMethod;
    status?: 'ACTIVE' | 'REVERSED' | 'ALL';
  } = {}): Promise<{ data: PaymentRecord[]; meta: PaginationMeta }> {
    const db = await getDb();
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(100, Math.max(1, params.limit ?? 20));
    const bounds = resolveDateBounds(params);

    const whereParts: string[] = [];
    const args: string[] = [];
    if (params.farmerId) {
      whereParts.push('p.farmer_id = ?');
      args.push(params.farmerId);
    }
    if (params.paymentMethod) {
      whereParts.push('p.payment_method = ?');
      args.push(params.paymentMethod);
    }
    if (params.status && params.status !== 'ALL') {
      whereParts.push('p.status = ?');
      args.push(params.status);
    }
    if (bounds.start) {
      whereParts.push('p.payment_date >= ?');
      args.push(bounds.start);
    }
    if (bounds.end) {
      whereParts.push('p.payment_date <= ?');
      args.push(bounds.end);
    }

    const whereSql = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';
    const rows = await db.getAllAsync<{
      id: string;
      receipt_number: string;
      farmer_id: string;
      farmer_code: string;
      farmer_name: string;
      farmer_phone: string | null;
      farmer_village: string | null;
      payment_date: string;
      amount_received: string;
      payment_method: PaymentMethod;
      reference: string | null;
      notes: string | null;
      status: 'ACTIVE' | 'REVERSED';
      reversal_reason: string | null;
      reversed_at: string | null;
      created_at: string;
    }>(
      `SELECT p.*, f.farmer_code, f.name AS farmer_name, f.phone AS farmer_phone, f.village AS farmer_village
       FROM payments p
       LEFT JOIN farmers f ON f.id = p.farmer_id
       ${whereSql}
       ORDER BY p.payment_date DESC, p.created_at DESC`,
      args
    );

    const allocRows = await db.getAllAsync<{
      id: string;
      payment_id: string;
      work_entry_id: string;
      allocated_amount: string;
      is_reversed: number;
      reversed_at: string | null;
      work_code: string;
      work_date: string;
      work_type_name: string;
      amount_charged: string;
    }>(
      `SELECT pa.*, w.work_code, w.work_date, w.work_type_name, w.amount_charged
       FROM payment_allocations pa
       LEFT JOIN work_entries w ON w.id = pa.work_entry_id`
    );
    const allocByPay = new Map<string, typeof allocRows>();
    for (const a of allocRows) {
      const list = allocByPay.get(a.payment_id) ?? [];
      list.push(a);
      allocByPay.set(a.payment_id, list);
    }

    const mapped: PaymentRecord[] = rows.map((p) => {
      const pAllocs = allocByPay.get(p.id) ?? [];
      const activeTotal = moneyAdd(
        ...pAllocs.filter((a) => !a.is_reversed).map((a) => a.allocated_amount)
      );
      return {
        id: p.id,
        receiptNumber: p.receipt_number,
        farmerId: p.farmer_id,
        farmer: {
          id: p.farmer_id,
          farmerCode: p.farmer_code ?? '',
          name: p.farmer_name ?? 'Unknown Farmer',
          phone: p.farmer_phone,
          village: p.farmer_village,
        },
        paymentDate: p.payment_date,
        amountReceived: toDec(p.amount_received).toFixed(2),
        allocatedTotal: activeTotal,
        unallocatedAmount: moneyMaxZero(moneySub(p.amount_received, activeTotal)),
        paymentMethod: p.payment_method,
        reference: p.reference,
        notes: p.notes,
        status: p.status,
        reversalReason: p.reversal_reason,
        reversedAt: p.reversed_at,
        createdAt: p.created_at,
        allocations: pAllocs.map((a) => ({
          id: a.id,
          workEntryId: a.work_entry_id,
          allocatedAmount: a.allocated_amount,
          isReversed: Boolean(a.is_reversed),
          reversedAt: a.reversed_at,
          workEntry: {
            id: a.work_entry_id,
            workCode: a.work_code ?? '',
            workDate: a.work_date ?? '',
            workTypeName: a.work_type_name ?? '',
            amountCharged: a.amount_charged ?? '0.00',
          },
        })),
      };
    });

    const total = mapped.length;
    const start = (page - 1) * limit;
    return {
      data: mapped.slice(start, start + limit),
      meta: buildMeta(page, limit, total),
    };
  },

  async getById(id: string): Promise<PaymentRecord | null> {
    const res = await this.list({ status: 'ALL', limit: 10000 });
    return res.data.find((p) => p.id === id) ?? null;
  },

  async create(input: {
    farmerId: string;
    paymentDate: string;
    amountReceived: string;
    paymentMethod: PaymentMethod;
    reference?: string | null;
    notes?: string | null;
    idempotencyKey?: string;
    allocations?: Array<{ workEntryId: string; allocatedAmount: string }>;
    autoAllocate?: boolean;
  }): Promise<PaymentRecord> {
    const db = await getDb();
    const received = toDec(input.amountReceived).toDecimalPlaces(2);
    if (received.lessThanOrEqualTo(0)) {
      throw new Error('Payment amount must be greater than zero.');
    }

    const workRes = await workRepo.list({
      farmerId: input.farmerId,
      paymentStatus: 'OUTSTANDING',
      sortBy: 'workDate',
      sortOrder: 'asc',
      limit: 1000,
    });

    let finalAllocs: Array<{ workEntryId: string; allocatedAmount: string }> = [];

    if (input.allocations && input.allocations.length > 0) {
      const pendingMap = new Map(workRes.data.map((w) => [w.id, toDec(w.pendingAmount)]));
      let sum = new Decimal(0);
      for (const a of input.allocations) {
        const pending = pendingMap.get(a.workEntryId) ?? new Decimal(0);
        const amt = toDec(a.allocatedAmount).toDecimalPlaces(2);
        if (amt.greaterThan(pending)) {
          throw new Error(`Allocation exceeds pending balance of ₹${pending.toFixed(2)}.`);
        }
        if (amt.greaterThan(0)) {
          finalAllocs.push({ workEntryId: a.workEntryId, allocatedAmount: amt.toFixed(2) });
          sum = sum.plus(amt);
        }
      }
      if (sum.greaterThan(received)) {
        throw new Error('Total allocated amount exceeds payment amount received.');
      }
    } else if (input.autoAllocate !== false) {
      const totalPending = workRes.data.reduce<Decimal>(
        (acc, w) => acc.plus(toDec(w.pendingAmount)),
        new Decimal(0)
      );
      if (totalPending.lessThanOrEqualTo(0)) {
        throw new Error('No outstanding work entries found for this farmer.');
      }
      if (received.greaterThan(totalPending)) {
        throw new Error(
          `Payment amount (₹${received.toFixed(2)}) exceeds total pending balance (₹${totalPending.toFixed(2)}).`
        );
      }
      let rem = received;
      for (const w of workRes.data) {
        if (rem.lessThanOrEqualTo(0)) break;
        const p = toDec(w.pendingAmount);
        if (p.lessThanOrEqualTo(0)) continue;
        const take = Decimal.min(rem, p).toDecimalPlaces(2);
        finalAllocs.push({ workEntryId: w.id, allocatedAmount: take.toFixed(2) });
        rem = rem.minus(take);
      }
    }

    const id = createUuid();
    const mutationId = input.idempotencyKey || `pay-create-${id}`;
    const now = new Date().toISOString();
    const localReceipt = `RCP-L${id.slice(0, 5).toUpperCase()}`;

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO payments (
          id, receipt_number, farmer_id, payment_date, amount_received,
          payment_method, reference, notes, idempotency_key, status,
          created_at, updated_at, server_updated_at, sync_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, NULL, 'pending_create')`,
        [
          id,
          localReceipt,
          input.farmerId,
          input.paymentDate,
          received.toFixed(2),
          input.paymentMethod,
          input.reference?.trim() || null,
          input.notes?.trim() || null,
          mutationId,
          now,
          now,
        ]
      );

      for (const a of finalAllocs) {
        await db.runAsync(
          `INSERT INTO payment_allocations (
            id, payment_id, work_entry_id, allocated_amount, is_reversed, created_at, sync_status
          ) VALUES (?, ?, ?, ?, 0, ?, 'pending_create')`,
          [createUuid(), id, a.workEntryId, a.allocatedAmount, now]
        );
      }

      await db.runAsync(
        `INSERT INTO sync_queue (
          mutation_id, entity_type, operation, entity_id, base_updated_at,
          client_updated_at, payload_json, attempts, status, created_at
        ) VALUES (?, 'payment', 'create', ?, NULL, ?, ?, 0, 'pending', ?)`,
        [
          mutationId,
          id,
          now,
          JSON.stringify({
            farmerId: input.farmerId,
            paymentDate: input.paymentDate,
            amountReceived: received.toFixed(2),
            paymentMethod: input.paymentMethod,
            reference: input.reference?.trim() || null,
            notes: input.notes?.trim() || null,
            allocations: finalAllocs,
            autoAllocate: false,
          }),
          now,
        ]
      );
    });

    return (await this.getById(id))!;
  },

  async reverse(id: string, reason: string): Promise<PaymentRecord> {
    const db = await getDb();
    const row = await db.getFirstAsync<{ status: string; sync_status: string; server_updated_at: string | null }>(
      `SELECT status, sync_status, server_updated_at FROM payments WHERE id = ?`,
      [id]
    );
    if (!row) throw new Error('Payment not found locally.');
    if (row.status === 'REVERSED') throw new Error('This payment has already been reversed.');

    const now = new Date().toISOString();
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE payments SET status = 'REVERSED', reversal_reason = ?, reversed_at = ?, updated_at = ?, sync_status = 'pending_delete' WHERE id = ?`,
        [reason.trim(), now, now, id]
      );
      await db.runAsync(
        `UPDATE payment_allocations SET is_reversed = 1, reversed_at = ? WHERE payment_id = ?`,
        [now, id]
      );
      await db.runAsync(
        `INSERT INTO sync_queue (
          mutation_id, entity_type, operation, entity_id, base_updated_at,
          client_updated_at, payload_json, attempts, status, created_at
        ) VALUES (?, 'payment', 'delete', ?, ?, ?, ?, 0, 'pending', ?)`,
        [
          `pay-rev-${createUuid()}`,
          id,
          row.server_updated_at,
          now,
          JSON.stringify({ reason: reason.trim() }),
          now,
        ]
      );
    });

    return (await this.getById(id))!;
  },
};

// =======================================================
// DASHBOARD, ANALYTICS & REPORTS (COMPUTED FROM SQLITE)
// =======================================================
export const reportRepo = {
  async getDashboardSummary(filter?: DateFilterValue): Promise<DashboardSummary> {
    const db = await getDb();
    const today = getTodayISO();
    const monthStart = `${today.slice(0, 7)}-01`;
    const bounds = resolveDateBounds(filter);

    const farmers = await farmerRepo.list({ limit: 10000 });
    const allWork = await workRepo.list({ limit: 10000 });
    const filteredWork = allWork.data.filter(
      (w) => (!bounds.start || w.workDate >= bounds.start) && (!bounds.end || w.workDate <= bounds.end)
    );
    const allPayments = await paymentRepo.list({ status: 'ACTIVE', limit: 10000 });
    const filteredPay = allPayments.data.filter(
      (p) =>
        (!bounds.start || p.paymentDate >= bounds.start) &&
        (!bounds.end || p.paymentDate <= bounds.end)
    );

    const totalBilled = moneyAdd(...filteredWork.map((w) => w.amountCharged));
    const totalCollected = moneyAdd(...filteredPay.map((p) => p.amountReceived));
    const overallTotalBilled = moneyAdd(...allWork.data.map((w) => w.amountCharged));
    const overallTotalReceived = moneyAdd(...allWork.data.map((w) => w.amountPaid));
    const totalOutstandingBalance = moneyMaxZero(moneySub(overallTotalBilled, overallTotalReceived));

    const todayCollection = moneyAdd(
      ...allPayments.data.filter((p) => p.paymentDate === today).map((p) => p.amountReceived)
    );
    const thisMonthCollection = moneyAdd(
      ...allPayments.data
        .filter((p) => p.paymentDate >= monthStart && p.paymentDate <= today)
        .map((p) => p.amountReceived)
    );

    const [y, m, d] = today.split('-').map(Number);
    const shiftStr = (days: number) =>
      new Date(Date.UTC(y, m - 1, d) - days * 86_400_000).toISOString().slice(0, 10);
    const c7 = shiftStr(7);
    const c30 = shiftStr(30);
    const c60 = shiftStr(60);

    let pending7Days = 0;
    let pending30Days = 0;
    let pending60Days = 0;
    for (const f of farmers.data) {
      if (toDec(f.outstandingBalance).greaterThan(0) && f.oldestPendingWorkDate) {
        if (f.oldestPendingWorkDate <= c7) pending7Days++;
        if (f.oldestPendingWorkDate <= c30) pending30Days++;
        if (f.oldestPendingWorkDate <= c60) pending60Days++;
      }
    }

    void db;
    return {
      filter: {
        preset: filter?.preset ?? null,
        startDate: bounds.start ?? null,
        endDate: bounds.end ?? null,
        timezone: 'Asia/Kolkata',
      },
      totalFarmers: farmers.meta.total,
      totalWorkEntries: filteredWork.length,
      totalBilled,
      totalCollected,
      overallTotalBilled,
      overallTotalReceived,
      totalOutstandingBalance,
      todayCollection,
      thisMonthCollection,
      agingCounts: { pending7Days, pending30Days, pending60Days },
    };
  },

  async getAnalytics(filter?: DateFilterValue & { months?: number }): Promise<AnalyticsData> {
    const months = Math.min(Math.max(filter?.months ?? 6, 3), 24);
    const bounds = resolveDateBounds(filter);
    const today = getTodayISO();
    const [ty, tm] = today.split('-').map(Number);
    const defaultStart = new Date(Date.UTC(ty, tm - months, 1)).toISOString().slice(0, 10);
    const startDate = bounds.start ?? defaultStart;
    const endDate = bounds.end ?? today;

    const workRes = await workRepo.list({ startDate, endDate, limit: 10000 });
    const payRes = await paymentRepo.list({ status: 'ACTIVE', startDate, endDate, limit: 10000 });

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const workByMonth = new Map<string, { rev: string; count: number }>();
    const wtMap = new Map<string, { count: number; rev: string }>();
    const farmerMap = new Map<string, { name: string; code: string; village: string | null; count: number; billed: string; paid: string }>();

    for (const w of workRes.data) {
      const mk = w.workDate.slice(0, 7);
      const wm = workByMonth.get(mk) ?? { rev: '0.00', count: 0 };
      wm.rev = moneyAdd(wm.rev, w.amountCharged);
      wm.count += 1;
      workByMonth.set(mk, wm);

      const wt = wtMap.get(w.workTypeName) ?? { count: 0, rev: '0.00' };
      wt.count += 1;
      wt.rev = moneyAdd(wt.rev, w.amountCharged);
      wtMap.set(w.workTypeName, wt);

      const fm = farmerMap.get(w.farmerId) ?? {
        name: w.farmerName,
        code: w.farmerCode,
        village: w.farmerVillage,
        count: 0,
        billed: '0.00',
        paid: '0.00',
      };
      fm.count += 1;
      fm.billed = moneyAdd(fm.billed, w.amountCharged);
      fm.paid = moneyAdd(fm.paid, w.amountPaid);
      farmerMap.set(w.farmerId, fm);
    }

    const payByMonth = new Map<string, { col: string; count: number }>();
    const pmMap = new Map<PaymentMethod, { count: number; total: string }>();
    for (const p of payRes.data) {
      const mk = p.paymentDate.slice(0, 7);
      const pm = payByMonth.get(mk) ?? { col: '0.00', count: 0 };
      pm.col = moneyAdd(pm.col, p.amountReceived);
      pm.count += 1;
      payByMonth.set(mk, pm);

      const mm = pmMap.get(p.paymentMethod) ?? { count: 0, total: '0.00' };
      mm.count += 1;
      mm.total = moneyAdd(mm.total, p.amountReceived);
      pmMap.set(p.paymentMethod, mm);
    }

    const monthlySeries: AnalyticsData['monthlySeries'] = [];
    const outstandingTrend: AnalyticsData['outstandingTrend'] = [];
    const [sy, sm] = startDate.split('-').map(Number);
    const [ey, em] = endDate.split('-').map(Number);
    const cursor = new Date(Date.UTC(sy, sm - 1, 1));
    const endCursor = new Date(Date.UTC(ey, em - 1, 1));
    let cumulative = '0.00';

    while (cursor.getTime() <= endCursor.getTime()) {
      const key = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}`;
      const label = `${monthNames[cursor.getUTCMonth()]} ${String(cursor.getUTCFullYear()).slice(-2)}`;
      const w = workByMonth.get(key) ?? { rev: '0.00', count: 0 };
      const p = payByMonth.get(key) ?? { col: '0.00', count: 0 };
      const delta = moneySub(w.rev, p.col);
      cumulative = moneyMaxZero(moneyAdd(cumulative, delta));

      monthlySeries.push({
        month: key,
        label,
        revenue: w.rev,
        collected: p.col,
        outstandingDelta: delta,
        workCount: w.count,
        paymentCount: p.count,
      });
      outstandingTrend.push({ month: key, label, cumulativeOutstanding: cumulative });
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }

    return {
      filter: { startDate, endDate, timezone: 'Asia/Kolkata' },
      monthlySeries,
      outstandingTrend,
      workTypeDistribution: Array.from(wtMap.entries())
        .map(([workTypeName, v]) => ({
          workTypeName,
          workCount: v.count,
          totalRevenue: v.rev,
        }))
        .sort((a, b) => toDec(b.totalRevenue).comparedTo(toDec(a.totalRevenue))),
      topFarmers: Array.from(farmerMap.entries())
        .map(([farmerId, f]) => ({
          farmerId,
          farmerName: f.name,
          farmerCode: f.code,
          village: f.village,
          workCount: f.count,
          totalBilled: f.billed,
          totalPaid: f.paid,
          outstandingBalance: moneyMaxZero(moneySub(f.billed, f.paid)),
        }))
        .sort((a, b) => b.workCount - a.workCount)
        .slice(0, 10),
      paymentMethodBreakdown: Array.from(pmMap.entries()).map(([paymentMethod, v]) => ({
        paymentMethod,
        paymentCount: v.count,
        totalAmount: v.total,
      })),
    };
  },

  async getFarmerStatement(farmerId: string, filter?: DateFilterValue): Promise<FarmerStatement> {
    const farmer = await farmerRepo.getById(farmerId);
    if (!farmer) throw new Error('Farmer not found.');
    const settings = await settingsRepo.get();
    const bounds = resolveDateBounds(filter);
    const workRes = await workRepo.list({
      farmerId,
      startDate: bounds.start,
      endDate: bounds.end,
      sortBy: 'workDate',
      sortOrder: 'asc',
      limit: 10000,
    });
    const payRes = await paymentRepo.list({
      farmerId,
      status: 'ACTIVE',
      startDate: bounds.start,
      endDate: bounds.end,
      limit: 10000,
    });

    const totalBilled = moneyAdd(...workRes.data.map((w) => w.amountCharged));
    const totalPaid = moneyAdd(...workRes.data.map((w) => w.amountPaid));
    const totalPaymentsReceived = moneyAdd(...payRes.data.map((p) => p.amountReceived));

    return {
      statementNumber: `${settings.statementPrefix}-${new Date().getFullYear()}-LOCAL`,
      generatedAt: new Date().toISOString(),
      period: {
        startDate: bounds.start ?? null,
        endDate: bounds.end ?? null,
        timezone: settings.timezone,
      },
      business: {
        businessName: settings.businessName,
        ownerName: settings.ownerName,
        phone: settings.phone,
        alternatePhone: settings.alternatePhone,
        address: settings.address,
        village: settings.village,
        district: settings.district,
        state: settings.state,
        upiId: settings.upiId,
        footerNote: settings.invoiceFooterNote,
      },
      farmer: {
        id: farmer.id,
        farmerCode: farmer.farmerCode,
        name: farmer.name,
        phone: farmer.phone,
        village: farmer.village,
        address: farmer.address,
      },
      summary: {
        totalWorkEntries: workRes.data.length,
        totalBilled,
        totalPaid,
        totalPaymentsReceived,
        pendingBalance: moneyMaxZero(moneySub(totalBilled, totalPaid)),
      },
      workEntries: workRes.data,
      payments: payRes.data.map((p) => ({
        id: p.id,
        receiptNumber: p.receiptNumber,
        paymentDate: p.paymentDate,
        amountReceived: p.amountReceived,
        paymentMethod: p.paymentMethod,
        reference: p.reference,
        notes: p.notes,
        allocations: p.allocations
          .filter((a) => !a.isReversed)
          .map((a) => ({
            workEntryId: a.workEntryId,
            workCode: a.workEntry.workCode,
            workTypeName: a.workEntry.workTypeName,
            allocatedAmount: a.allocatedAmount,
          })),
      })),
    };
  },
};

// =======================================================
// SYNC QUEUE & CONFLICTS HELPERS
// =======================================================
export const syncQueueRepo = {
  async getPendingCount(): Promise<number> {
    const db = await getDb();
    const row = await db.getFirstAsync<{ c: number }>(
      `SELECT COUNT(*) AS c FROM sync_queue WHERE status IN ('pending', 'failed', 'in_flight')`
    );
    return row?.c ?? 0;
  },

  async getConflictCount(): Promise<number> {
    const db = await getDb();
    const row = await db.getFirstAsync<{ c: number }>(`SELECT COUNT(*) AS c FROM sync_conflicts`);
    return row?.c ?? 0;
  },

  async listConflicts(): Promise<SyncConflictRow[]> {
    const db = await getDb();
    return db.getAllAsync<SyncConflictRow>(
      `SELECT * FROM sync_conflicts ORDER BY created_at DESC`
    );
  },

  async listReadyMutations(limit = 50): Promise<SyncQueueRow[]> {
    const db = await getDb();
    const now = new Date().toISOString();
    return db.getAllAsync<SyncQueueRow>(
      `SELECT * FROM sync_queue
       WHERE status IN ('pending', 'failed')
         AND (next_retry_at IS NULL OR next_retry_at <= ?)
       ORDER BY created_at ASC
       LIMIT ?`,
      [now, limit]
    );
  },
};
