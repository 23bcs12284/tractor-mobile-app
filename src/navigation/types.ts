import { NavigatorScreenParams } from '@react-navigation/native';
import { Farmer, OfflineWorkDraft } from '../types/api';

export type AuthStackParamList = {
  Login: undefined;
  ForgotPassword: { email?: string } | undefined;
  ResetPassword: { token?: string } | undefined;
  Diagnostics: undefined;
};

export type BottomTabParamList = {
  DashboardTab: undefined;
  FarmersTab: undefined;
  AddWorkTab: { preselectedFarmer?: Farmer; draft?: OfflineWorkDraft } | undefined;
  PaymentsTab: undefined;
  MoreTab: undefined;
};

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<BottomTabParamList>;
  FarmerSearch: { selectMode?: boolean; onSelectReturnTo?: 'AddWork' | 'RecordPayment' } | undefined;
  AddEditFarmer: { farmerId?: string; prefillName?: string } | undefined;
  FarmerProfile: { farmerId: string };
  FarmerStatement: { farmerId: string; farmerName: string };
  AddEditWork: { workId?: string; farmerId?: string; farmerName?: string; draft?: OfflineWorkDraft } | undefined;
  WorkHistory: { farmerId?: string; paymentStatus?: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'OUTSTANDING' } | undefined;
  WorkDetail: { workId: string };
  RecordPayment: { farmerId?: string; farmerName?: string } | undefined;
  BulkAllocation: { farmerId: string; farmerName: string };
  PaymentDetail: { paymentId: string };
  Analytics: undefined;
  ReportsExport: undefined;
  Settings: undefined;
  AdminProfile: undefined;
  ChangePassword: undefined;
  Diagnostics: undefined;
};
