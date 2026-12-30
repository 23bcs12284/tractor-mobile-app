import { apiClient } from './client';
import {
  offlineDashboardApi,
  offlineFarmersApi,
  offlinePaymentsApi,
  offlineReportsApi,
  offlineSettingsApi,
  offlineWorkApi,
} from '../offline/dataService';
import {
  AdminUser,
  ApiResponse,
  AuthSession,
  BackupLog,
  BusinessSettings,
  LandCondition,
  PaymentMethod,
  WorkType,
} from '../types/api';

// =======================================================
// Direct Server APIs (Auth, Backups, Profile, Sync)
// =======================================================
export const authApi = {
  login: async (body: { email: string; password: string; deviceInfo?: string }) =>
    (await apiClient.post<ApiResponse<AuthSession>>('/auth/login', body)).data.data,
  logout: async (body: { refreshToken?: string; revokeAll?: boolean }) =>
    (await apiClient.post<ApiResponse<{ loggedOut: boolean }>>('/auth/logout', body)).data,
  me: async () => (await apiClient.get<ApiResponse<AdminUser>>('/auth/me')).data.data,
  forgotPassword: async (email: string) =>
    (await apiClient.post<ApiResponse<{ message: string }>>('/auth/forgot-password', { email }))
      .data,
  resetPassword: async (body: { token: string; newPassword: string }) =>
    (await apiClient.post<ApiResponse<{ message: string }>>('/auth/reset-password', body)).data,
  changePassword: async (body: { currentPassword: string; newPassword: string }) =>
    (await apiClient.post<ApiResponse<{ message: string }>>('/auth/change-password', body)).data,
};

export const backupsApi = {
  list: async () => (await apiClient.get<ApiResponse<BackupLog[]>>('/backups')).data.data,
  run: async () => (await apiClient.post<ApiResponse<BackupLog>>('/backups/run')).data.data,
  restoreDryRun: async (backupId: string) =>
    (
      await apiClient.post<
        ApiResponse<{
          dryRun: boolean;
          schemaVersion: string;
          exportedAt: string;
          previewCounts: Record<string, number>;
          message: string;
        }>
      >('/backups/restore', { backupId, confirmRestore: true, dryRun: true })
    ).data.data,
  restoreApply: async (backupId: string) =>
    (
      await apiClient.post<ApiResponse<{ dryRun: boolean; message: string }>>('/backups/restore', {
        backupId,
        confirmRestore: true,
        dryRun: false,
      })
    ).data.data,
};

// =======================================================
// Offline-First Repository Facades
// Every screen reads/writes SQLite first and syncs in background!
//   UI → Repository Layer → SQLite → Sync Service → Express API
// =======================================================
export const farmersApi = offlineFarmersApi;

export const workApi = {
  ...offlineWorkApi,
  createType: async (body: {
    name: string;
    hindiLabel?: string | null;
    defaultRate?: string | null;
    defaultUnit?: string | null;
  }) => (await apiClient.post<ApiResponse<WorkType>>('/work/types', body)).data.data,
};

export const paymentsApi = offlinePaymentsApi;
export const dashboardApi = offlineDashboardApi;
export const reportsApi = offlineReportsApi;

export const settingsApi = {
  ...offlineSettingsApi,
  updateProfile: async (body: { fullName?: string; phone?: string | null }) =>
    (await apiClient.put<ApiResponse<AdminUser>>('/settings/profile', body)).data.data,
};

// =======================================================
// Sync Contracts (used by syncService)
// =======================================================
export interface SyncPullPayload {
  serverTime: string;
  incremental: boolean;
  farmers: Array<{
    id: string;
    farmerCode: string;
    name: string;
    phone: string | null;
    village: string | null;
    address: string | null;
    notes: string | null;
    isArchived: boolean;
    archivedAt: string | null;
    createdAt: string;
    updatedAt: string;
  }>;
  workEntries: Array<{
    id: string;
    workCode: string;
    farmerId: string;
    workTypeId: string | null;
    workTypeName: string;
    landCondition: LandCondition;
    landConditionNote: string | null;
    workDate: string;
    durationMinutes: number;
    rate: string | null;
    landArea: string | null;
    landAreaUnit: string | null;
    amountCharged: string;
    notes: string | null;
    clientMutationId: string | null;
    isArchived: boolean;
    archivedAt: string | null;
    archiveReason: string | null;
    createdAt: string;
    updatedAt: string;
  }>;
  payments: Array<{
    id: string;
    receiptNumber: string;
    farmerId: string;
    paymentDate: string;
    amountReceived: string;
    paymentMethod: PaymentMethod;
    reference: string | null;
    notes: string | null;
    idempotencyKey: string | null;
    status: 'ACTIVE' | 'REVERSED';
    reversalReason: string | null;
    reversedAt: string | null;
    createdAt: string;
    updatedAt: string;
  }>;
  paymentAllocations: Array<{
    id: string;
    paymentId: string;
    workEntryId: string;
    allocatedAmount: string;
    isReversed: boolean;
    reversedAt: string | null;
    createdAt: string;
  }>;
  workTypes: WorkType[];
  businessSettings: BusinessSettings & { createdAt: string; updatedAt: string };
}

export interface SyncPushMutation {
  mutationId: string;
  entityType: 'farmer' | 'work_entry' | 'payment' | 'business_settings';
  operation: 'create' | 'update' | 'delete';
  entityId: string;
  baseUpdatedAt?: string | null;
  clientUpdatedAt: string;
  force?: boolean;
  payload: Record<string, unknown>;
}

export interface SyncPushResultItem {
  mutationId: string;
  entityType: SyncPushMutation['entityType'];
  entityId: string;
  operation: SyncPushMutation['operation'];
  status: 'synced' | 'already_synced' | 'conflict' | 'failed';
  record?: Record<string, unknown>;
  serverRecord?: Record<string, unknown>;
  errorCode?: string;
  errorMessage?: string;
}

export const syncApi = {
  pull: async (since?: string | null) =>
    (
      await apiClient.get<ApiResponse<SyncPullPayload>>('/sync/pull', {
        params: since ? { since } : undefined,
        timeout: 25000,
      })
    ).data.data,
  push: async (mutations: SyncPushMutation[]) =>
    (
      await apiClient.post<ApiResponse<{ serverTime: string; results: SyncPushResultItem[] }>>(
        '/sync/push',
        { mutations },
        { timeout: 30000 }
      )
    ).data.data,
};
