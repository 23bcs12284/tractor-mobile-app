import { PermissionsAndroid, Platform } from 'react-native';
import Voice from '@react-native-voice/voice';
import { apiClient } from '../api/client';
import { ApiResponse } from '../types/api';

export type VoiceMode = 'work' | 'farmer' | 'payment' | 'search' | 'report' | 'general';

export interface MatchedFarmerCandidate {
  id: string;
  farmerCode: string;
  name: string;
  phone: string | null;
  village: string | null;
  score: number;
}

export interface VoiceInterpretationResult {
  originalText: string;
  detectedLanguage: 'hi' | 'hinglish' | 'en';
  englishText: string;
  provider: 'gemini' | 'openai' | 'rule_based';
  mode: VoiceMode;
  extracted: {
    farmerQuery?: string | null;
    matchedFarmers?: MatchedFarmerCandidate[];
    workTypeName?: 'Rotavator' | 'Cultivator' | null;
    landCondition?: 'SUKHA' | 'KADHO' | null;
    durationMinutes?: number | null;
    workDate?: string | null;
    notes?: string | null;
    name?: string | null;
    phone?: string | null;
    village?: string | null;
    address?: string | null;
    amountReceived?: string | null;
    paymentMethod?: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'OTHER' | null;
    searchQuery?: string | null;
    reportPreset?:
      | 'today'
      | 'yesterday'
      | 'last_7_days'
      | 'last_30_days'
      | 'this_month'
      | 'previous_month'
      | 'this_year'
      | null;
  };
  uncertainFields: string[];
  warnings: string[];
}

export const OFFLINE_VOICE_MESSAGE =
  'Voice recognition is unavailable offline. Please enter details manually.';

export const voiceApi = {
  interpret: async (text: string, mode: VoiceMode) =>
    (
      await apiClient.post<ApiResponse<VoiceInterpretationResult>>(
        '/voice/interpret',
        { text: text.trim(), mode },
        { timeout: 25000 }
      )
    ).data.data,
};

export async function checkMicPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  if (Platform.OS !== 'android') return 'undetermined';
  const granted = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
  return granted ? 'granted' : 'undetermined';
}

export async function requestMicPermission(): Promise<'granted' | 'denied' | 'never_ask_again'> {
  if (Platform.OS !== 'android') return 'granted';
  const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
    title: 'Microphone Permission',
    message:
      'Tractor Manager uses your microphone only while you record Hindi, Hinglish, or English voice entries.',
    buttonPositive: 'Allow',
    buttonNegative: 'Cancel',
  });
  if (res === PermissionsAndroid.RESULTS.GRANTED) return 'granted';
  if (res === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) return 'never_ask_again';
  return 'denied';
}

export { Voice };
