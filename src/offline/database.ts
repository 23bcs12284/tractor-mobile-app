import SQLite from 'react-native-sqlite-storage';
import { v4 as uuidv4 } from 'uuid';

SQLite.enablePromise(true);

const DB_NAME = 'tractor_manager_offline.db';

export type SQLParam = string | number | null;

export interface LocalDatabase {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: SQLParam[]): Promise<void>;
  getFirstAsync<T = Record<string, unknown>>(sql: string, params?: SQLParam[]): Promise<T | null>;
  getAllAsync<T = Record<string, unknown>>(sql: string, params?: SQLParam[]): Promise<T[]>;
  withTransactionAsync(fn: () => Promise<void>): Promise<void>;
}

let dbWrapper: LocalDatabase | null = null;
let initPromise: Promise<LocalDatabase> | null = null;

export function createUuid(): string {
  return uuidv4();
}

export async function getDb(): Promise<LocalDatabase> {
  if (dbWrapper) return dbWrapper;
  if (!initPromise) {
    initPromise = openAndMigrateDatabase();
  }
  dbWrapper = await initPromise;
  return dbWrapper;
}

async function openAndMigrateDatabase(): Promise<LocalDatabase> {
  const rawDb = await SQLite.openDatabase({ name: DB_NAME, location: 'default' });

  let txDepth = 0;

  const wrapper: LocalDatabase = {
    async execAsync(sql: string): Promise<void> {
      const statements = sql
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean);
      for (const stmt of statements) {
        await rawDb.executeSql(stmt);
      }
    },
    async runAsync(sql: string, params: SQLParam[] = []): Promise<void> {
      await rawDb.executeSql(sql, params);
    },
    async getFirstAsync<T = Record<string, unknown>>(
      sql: string,
      params: SQLParam[] = []
    ): Promise<T | null> {
      const [res] = await rawDb.executeSql(sql, params);
      if (res.rows.length === 0) return null;
      return res.rows.item(0) as T;
    },
    async getAllAsync<T = Record<string, unknown>>(
      sql: string,
      params: SQLParam[] = []
    ): Promise<T[]> {
      const [res] = await rawDb.executeSql(sql, params);
      const out: T[] = [];
      for (let i = 0; i < res.rows.length; i++) {
        out.push(res.rows.item(i) as T);
      }
      return out;
    },
    async withTransactionAsync(fn: () => Promise<void>): Promise<void> {
      if (txDepth > 0) {
        await fn();
        return;
      }
      txDepth += 1;
      await rawDb.executeSql('BEGIN IMMEDIATE TRANSACTION');
      try {
        await fn();
        await rawDb.executeSql('COMMIT');
      } catch (err) {
        await rawDb.executeSql('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        txDepth -= 1;
      }
    },
  };

  await wrapper.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = OFF;

    CREATE TABLE IF NOT EXISTS farmers (
      id TEXT PRIMARY KEY NOT NULL,
      farmer_code TEXT NOT NULL,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      phone TEXT,
      normalized_phone TEXT,
      village TEXT,
      normalized_village TEXT,
      address TEXT,
      notes TEXT,
      is_archived INTEGER NOT NULL DEFAULT 0,
      archived_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      server_updated_at TEXT,
      sync_status TEXT NOT NULL DEFAULT 'synced'
    );
    CREATE INDEX IF NOT EXISTS idx_local_farmers_name ON farmers(normalized_name);
    CREATE INDEX IF NOT EXISTS idx_local_farmers_phone ON farmers(normalized_phone);
    CREATE INDEX IF NOT EXISTS idx_local_farmers_archived ON farmers(is_archived);

    CREATE TABLE IF NOT EXISTS work_types (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      hindi_label TEXT,
      default_rate TEXT,
      default_unit TEXT,
      is_custom INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS work_entries (
      id TEXT PRIMARY KEY NOT NULL,
      work_code TEXT NOT NULL,
      farmer_id TEXT NOT NULL,
      work_type_id TEXT,
      work_type_name TEXT NOT NULL,
      land_condition TEXT NOT NULL,
      land_condition_note TEXT,
      work_date TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      rate TEXT,
      land_area TEXT,
      land_area_unit TEXT,
      amount_charged TEXT NOT NULL,
      notes TEXT,
      client_mutation_id TEXT,
      is_archived INTEGER NOT NULL DEFAULT 0,
      archived_at TEXT,
      archive_reason TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      server_updated_at TEXT,
      sync_status TEXT NOT NULL DEFAULT 'synced'
    );
    CREATE INDEX IF NOT EXISTS idx_local_work_farmer ON work_entries(farmer_id, is_archived);
    CREATE INDEX IF NOT EXISTS idx_local_work_date ON work_entries(work_date, is_archived);

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY NOT NULL,
      receipt_number TEXT NOT NULL,
      farmer_id TEXT NOT NULL,
      payment_date TEXT NOT NULL,
      amount_received TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      reference TEXT,
      notes TEXT,
      idempotency_key TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      reversal_reason TEXT,
      reversed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      server_updated_at TEXT,
      sync_status TEXT NOT NULL DEFAULT 'synced'
    );
    CREATE INDEX IF NOT EXISTS idx_local_payments_farmer ON payments(farmer_id);
    CREATE INDEX IF NOT EXISTS idx_local_payments_date ON payments(payment_date);

    CREATE TABLE IF NOT EXISTS payment_allocations (
      id TEXT PRIMARY KEY NOT NULL,
      payment_id TEXT NOT NULL,
      work_entry_id TEXT NOT NULL,
      allocated_amount TEXT NOT NULL,
      is_reversed INTEGER NOT NULL DEFAULT 0,
      reversed_at TEXT,
      created_at TEXT NOT NULL,
      sync_status TEXT NOT NULL DEFAULT 'synced'
    );
    CREATE INDEX IF NOT EXISTS idx_local_alloc_work ON payment_allocations(work_entry_id, is_reversed);
    CREATE INDEX IF NOT EXISTS idx_local_alloc_pay ON payment_allocations(payment_id);

    CREATE TABLE IF NOT EXISTS business_settings (
      id TEXT PRIMARY KEY NOT NULL,
      business_name TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      phone TEXT,
      alternate_phone TEXT,
      address TEXT,
      village TEXT,
      district TEXT,
      state TEXT,
      logo_url TEXT,
      invoice_prefix TEXT NOT NULL DEFAULT 'INV',
      receipt_prefix TEXT NOT NULL DEFAULT 'RCP',
      statement_prefix TEXT NOT NULL DEFAULT 'STM',
      invoice_footer_note TEXT,
      upi_id TEXT,
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      currency_code TEXT NOT NULL DEFAULT 'INR',
      rotavator_sukha_rate TEXT,
      rotavator_kado_rate TEXT,
      cultivator_sukha_rate TEXT,
      cultivator_kado_rate TEXT,
      default_work_type_id TEXT,
      default_land_condition TEXT,
      updated_at TEXT NOT NULL,
      server_updated_at TEXT,
      sync_status TEXT NOT NULL DEFAULT 'synced'
    );

    CREATE TABLE IF NOT EXISTS sync_queue (
      mutation_id TEXT PRIMARY KEY NOT NULL,
      entity_type TEXT NOT NULL,
      operation TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      base_updated_at TEXT,
      client_updated_at TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      next_retry_at TEXT,
      last_error TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sync_queue_status ON sync_queue(status, created_at);

    CREATE TABLE IF NOT EXISTS sync_conflicts (
      id TEXT PRIMARY KEY NOT NULL,
      mutation_id TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      local_payload_json TEXT NOT NULL,
      server_record_json TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_meta (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  return wrapper;
}

export async function getSyncMeta(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM sync_meta WHERE key = ?',
    [key]
  );
  return row?.value ?? null;
}

export async function setSyncMeta(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value]
  );
}

export function normalizeText(value: string | null | undefined): string {
  if (!value) return '';
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function normalizePhone(value: string | null | undefined): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}
