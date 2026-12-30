import { runFullSync } from './syncService';
import {
  farmerRepo,
  paymentRepo,
  reportRepo,
  settingsRepo,
  workRepo,
} from './repositories/offlineRepository';
import {
  BusinessSettings,
  DateFilterValue,
  LandCondition,
  PaymentMethod,
} from '../types/api';
import { SimplifiedWorkType } from '../utils/money';

/**
 * Triggers a non-blocking background sync after local SQLite mutations.
 * Failures keep pending mutations safely queued in SQLite for automatic retry.
 */
function kickBackgroundSync(): void {
  setTimeout(() => {
    void runFullSync({ forceRetry: false }).catch(() => {
      // Swallowed safely; SyncContext reflects offline/pending/failed status
    });
  }, 50);
}

/**
 * Offline-First Repository Facade:
 *   UI → offlineData → SQLite Repository → Sync Queue → Sync Service → Express API
 */
export const offlineFarmersApi = {
  list: async (params: Parameters<typeof farmerRepo.list>[0] = {}) => {
    const res = await farmerRepo.list(params);
    return { success: true as const, data: res.data, meta: res.meta };
  },
  search: async (params: { q: string; page?: number; limit?: number }, _signal?: AbortSignal) => {
    const res = await farmerRepo.search(params);
    return { success: true as const, data: res.data, meta: res.meta };
  },
  getById: async (id: string) => {
    const f = await farmerRepo.getById(id);
    if (!f) throw new Error('Farmer not found locally.');
    return f;
  },
  create: async (body: Parameters<typeof farmerRepo.create>[0]) => {
    const f = await farmerRepo.create(body);
    kickBackgroundSync();
    return f;
  },
  update: async (id: string, body: Parameters<typeof farmerRepo.update>[1]) => {
    const f = await farmerRepo.update(id, body);
    kickBackgroundSync();
    return f;
  },
  archive: async (id: string) => {
    const f = await farmerRepo.archive(id);
    kickBackgroundSync();
    return f;
  },
  work: async (id: string, params: { page?: number; limit?: number; paymentStatus?: string } = {}) => {
    const res = await workRepo.list({
      farmerId: id,
      page: params.page,
      limit: params.limit,
      paymentStatus: params.paymentStatus as 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'OUTSTANDING' | undefined,
    });
    return { success: true as const, data: res.data, meta: res.meta };
  },
  payments: async (id: string, params: { page?: number; limit?: number } = {}) => {
    const res = await paymentRepo.list({ farmerId: id, ...params, status: 'ALL' });
    return { success: true as const, data: res.data, meta: res.meta };
  },
};

export const offlineWorkApi = {
  types: async () => settingsRepo.listWorkTypes(),
  list: async (params: Parameters<typeof workRepo.list>[0] = {}) => {
    const res = await workRepo.list(params);
    return { success: true as const, data: res.data, meta: res.meta };
  },
  getById: async (id: string) => {
    const w = await workRepo.getById(id);
    if (!w) throw new Error('Work entry not found locally.');
    return w;
  },
  create: async (body: {
    farmerId: string;
    workDate?: string;
    workTypeName: string;
    landCondition: LandCondition;
    durationMinutes?: number;
    clientMutationId?: string | null;
  }) => {
    const w = await workRepo.create({
      farmerId: body.farmerId,
      workDate: body.workDate,
      workTypeName: (body.workTypeName.toLowerCase() === 'cultivator'
        ? 'Cultivator'
        : 'Rotavator') as SimplifiedWorkType,
      landCondition: body.landCondition === 'KADHO' ? 'KADHO' : 'SUKHA',
      durationMinutes: body.durationMinutes ?? 0,
      clientMutationId: body.clientMutationId,
    });
    kickBackgroundSync();
    return w;
  },
  update: async (id: string, body: Record<string, unknown>) => {
    const wt = String(body.workTypeName ?? 'Rotavator');
    const cond = String(body.landCondition ?? 'SUKHA');
    const w = await workRepo.update(id, {
      farmerId: body.farmerId ? String(body.farmerId) : undefined,
      workDate: body.workDate ? String(body.workDate) : undefined,
      workTypeName: (wt.toLowerCase() === 'cultivator' ? 'Cultivator' : 'Rotavator') as SimplifiedWorkType,
      landCondition: cond === 'KADHO' ? 'KADHO' : 'SUKHA',
      durationMinutes: Number(body.durationMinutes ?? 0),
    });
    kickBackgroundSync();
    return w;
  },
  archive: async (id: string, reason?: string) => {
    const w = await workRepo.archive(id, reason);
    kickBackgroundSync();
    return w;
  },
};

export const offlinePaymentsApi = {
  list: async (params: Parameters<typeof paymentRepo.list>[0] = {}) => {
    const res = await paymentRepo.list(params);
    return { success: true as const, data: res.data, meta: res.meta };
  },
  getById: async (id: string) => {
    const p = await paymentRepo.getById(id);
    if (!p) throw new Error('Payment not found locally.');
    return p;
  },
  create: async (body: {
    farmerId: string;
    paymentDate: string;
    amountReceived: string;
    paymentMethod: PaymentMethod;
    reference?: string | null;
    notes?: string | null;
    idempotencyKey?: string;
    autoAllocate?: boolean;
  }) => {
    const p = await paymentRepo.create(body);
    kickBackgroundSync();
    return p;
  },
  allocate: async (body: {
    farmerId: string;
    paymentDate: string;
    amountReceived: string;
    paymentMethod: PaymentMethod;
    reference?: string | null;
    notes?: string | null;
    idempotencyKey: string;
    allocations: Array<{ workEntryId: string; allocatedAmount: string }>;
  }) => {
    const p = await paymentRepo.create({ ...body, autoAllocate: false });
    kickBackgroundSync();
    return p;
  },
  reverse: async (id: string, reason: string) => {
    const p = await paymentRepo.reverse(id, reason);
    kickBackgroundSync();
    return p;
  },
};

export const offlineDashboardApi = {
  summary: async (filter: DateFilterValue = {}) => reportRepo.getDashboardSummary(filter),
  recentWork: async (limit = 5) =>
    (await workRepo.list({ limit, sortBy: 'createdAt', sortOrder: 'desc' })).data,
  recentPayments: async (limit = 5) =>
    (await paymentRepo.list({ limit, status: 'ACTIVE' })).data,
  analytics: async (filter: DateFilterValue & { months?: number } = {}) =>
    reportRepo.getAnalytics(filter),
};

export const offlineReportsApi = {
  farmerStatement: async (farmerId: string, filter: DateFilterValue = {}) =>
    reportRepo.getFarmerStatement(farmerId, filter),
};

export const offlineSettingsApi = {
  get: async () => settingsRepo.get(),
  update: async (body: Partial<BusinessSettings>) => {
    const s = await settingsRepo.update(body);
    kickBackgroundSync();
    return s;
  },
};
