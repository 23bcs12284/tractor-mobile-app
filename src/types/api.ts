export type LandCondition = 'SUKHA' | 'GEELA' | 'KADHO' | 'OTHER';
export type PaymentMethod = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'OTHER';
export type PaymentRecordStatus = 'ACTIVE' | 'REVERSED';
export type DerivedPaymentStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID';
export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'previous_month'
  | 'this_year'
  | 'custom';

export interface DateFilterValue {
  preset?: DatePreset;
  startDate?: string;
  endDate?: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface ApiResponse<T> {
  success: true;
  message?: string;
  data: T;
  meta?: PaginationMeta;
}

export interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  lastLoginAt: string | null;
  passwordChangedAt: string | null;
  createdAt: string;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
  admin: AdminUser;
}

export interface Farmer {
  id: string;
  farmerCode: string;
  name: string;
  phone: string | null;
  village: string | null;
  address: string | null;
  notes?: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt?: string;
  totalWorkEntries: number;
  totalBilled: string;
  totalReceived: string;
  outstandingBalance: string;
  lastWorkDate: string | null;
  lastPaymentDate: string | null;
  oldestPendingWorkDate: string | null;
  matchScore?: number;
}

export interface WorkType {
  id: string;
  name: string;
  hindiLabel: string | null;
  defaultRate: string | null;
  defaultUnit: string | null;
  isCustom: boolean;
  isActive: boolean;
  sortOrder: number;
}

export interface WorkEntry {
  id: string;
  workCode: string;
  farmerId: string;
  farmerName: string;
  farmerCode: string;
  farmerPhone: string | null;
  farmerVillage: string | null;
  workTypeId: string | null;
  workTypeName: string;
  landCondition: LandCondition;
  landConditionNote: string | null;
  workDate: string;
  durationMinutes: number;
  durationFormatted: string;
  decimalHours: string;
  rate: string | null;
  landArea: string | null;
  landAreaUnit: string | null;
  amountCharged: string;
  amountPaid: string;
  pendingAmount: string;
  paymentStatus: DerivedPaymentStatus;
  notes: string | null;
  isArchived: boolean;
  archiveReason: string | null;
  createdAt: string;
  updatedAt: string;
  allocations?: Array<{
    id: string;
    paymentId: string;
    allocatedAmount: string;
    isReversed: boolean;
    reversedAt: string | null;
    createdAt: string;
    payment: {
      id: string;
      receiptNumber: string;
      paymentDate: string;
      paymentMethod: PaymentMethod;
      amountReceived: string;
      reference: string | null;
      status: PaymentRecordStatus;
      reversalReason: string | null;
    };
  }>;
}

export interface PaymentAllocationItem {
  id: string;
  workEntryId: string;
  allocatedAmount: string;
  isReversed: boolean;
  reversedAt: string | null;
  workEntry: {
    id: string;
    workCode: string;
    workDate: string;
    workTypeName: string;
    amountCharged: string;
  };
}

export interface PaymentRecord {
  id: string;
  receiptNumber: string;
  farmerId: string;
  farmer: {
    id: string;
    farmerCode: string;
    name: string;
    phone?: string | null;
    village?: string | null;
  };
  paymentDate: string;
  amountReceived: string;
  allocatedTotal: string;
  unallocatedAmount: string;
  paymentMethod: PaymentMethod;
  reference: string | null;
  notes: string | null;
  status: PaymentRecordStatus;
  reversalReason: string | null;
  reversedAt: string | null;
  createdAt: string;
  allocations: PaymentAllocationItem[];
}

export interface DashboardSummary {
  filter: {
    preset: string | null;
    startDate: string | null;
    endDate: string | null;
    timezone: string;
  };
  totalFarmers: number;
  totalWorkEntries: number;
  totalBilled: string;
  totalCollected: string;
  overallTotalBilled: string;
  overallTotalReceived: string;
  totalOutstandingBalance: string;
  todayCollection: string;
  thisMonthCollection: string;
  agingCounts: {
    pending7Days: number;
    pending30Days: number;
    pending60Days: number;
  };
}

export interface AnalyticsData {
  filter: {
    startDate: string;
    endDate: string;
    timezone: string;
  };
  monthlySeries: Array<{
    month: string;
    label: string;
    revenue: string;
    collected: string;
    outstandingDelta: string;
    workCount: number;
    paymentCount: number;
  }>;
  outstandingTrend: Array<{
    month: string;
    label: string;
    cumulativeOutstanding: string;
  }>;
  workTypeDistribution: Array<{
    workTypeName: string;
    workCount: number;
    totalRevenue: string;
  }>;
  topFarmers: Array<{
    farmerId: string;
    farmerName: string;
    farmerCode: string;
    village: string | null;
    workCount: number;
    totalBilled: string;
    totalPaid: string;
    outstandingBalance: string;
  }>;
  paymentMethodBreakdown: Array<{
    paymentMethod: PaymentMethod;
    paymentCount: number;
    totalAmount: string;
  }>;
}

export interface BusinessSettings {
  id: string;
  businessName: string;
  ownerName: string;
  phone: string | null;
  alternatePhone: string | null;
  address: string | null;
  village: string | null;
  district: string | null;
  state: string | null;
  logoUrl: string | null;
  invoicePrefix: string;
  receiptPrefix: string;
  statementPrefix: string;
  invoiceFooterNote: string | null;
  upiId: string | null;
  timezone: string;
  currencyCode: string;
  rotavatorSukhaRate: string | null;
  rotavatorKadoRate: string | null;
  cultivatorSukhaRate: string | null;
  cultivatorKadoRate: string | null;
  defaultWorkTypeId: string | null;
  defaultLandCondition: LandCondition | null;
  defaultWorkType?: WorkType | null;
}

export interface FarmerStatement {
  statementNumber: string;
  generatedAt: string;
  period: { startDate: string | null; endDate: string | null; timezone: string };
  business: {
    businessName: string;
    ownerName: string;
    phone: string | null;
    alternatePhone: string | null;
    address: string | null;
    village: string | null;
    district: string | null;
    state: string | null;
    upiId: string | null;
    footerNote: string | null;
  };
  farmer: {
    id: string;
    farmerCode: string;
    name: string;
    phone: string | null;
    village: string | null;
    address: string | null;
  };
  summary: {
    totalWorkEntries: number;
    totalBilled: string;
    totalPaid: string;
    totalPaymentsReceived: string;
    pendingBalance: string;
  };
  workEntries: WorkEntry[];
  payments: Array<{
    id: string;
    receiptNumber: string;
    paymentDate: string;
    amountReceived: string;
    paymentMethod: PaymentMethod;
    reference: string | null;
    notes: string | null;
    allocations: Array<{
      workEntryId: string;
      workCode: string;
      workTypeName: string;
      allocatedAmount: string;
    }>;
  }>;
}

export interface BackupLog {
  id: string;
  fileName: string;
  format: string;
  scope: string;
  storageLocation: string;
  fileSizeBytes: number | null;
  checksumSha256: string | null;
  schemaVersion: string;
  recordCounts: Record<string, number> | null;
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'RESTORED';
  errorMessage: string | null;
  triggeredBy: string;
  createdAt: string;
  completedAt: string | null;
}

export interface OfflineWorkDraft {
  id: string;
  savedAt: string;
  farmerId?: string;
  farmerName?: string;
  workDate: string;
  workTypeId?: string | null;
  workTypeName: string;
  landCondition: LandCondition;
  durationMode: 'hm' | 'decimal';
  hours: string;
  minutes: string;
  decimalHours: string;
  rate: string;
  landArea: string;
  landAreaUnit: string;
  amountCharged: string;
  notes: string;
}
