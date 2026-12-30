import * as Keychain from 'react-native-keychain';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LandCondition, OfflineWorkDraft } from '../types/api';

// =======================================================
// SENSITIVE AUTH TOKENS — STRICTLY React Native Keychain
// (Android Keystore / iOS Keychain) — NEVER AsyncStorage!
// =======================================================
const KEYCHAIN_SERVICE = 'com.tractormanager.app.auth';

export async function saveAuthTokens(accessToken: string, refreshToken: string): Promise<void> {
  await Keychain.setGenericPassword(
    'auth_tokens',
    JSON.stringify({ accessToken, refreshToken }),
    {
      service: KEYCHAIN_SERVICE,
      accessible: Keychain.ACCESSIBLE.AFTER_FIRST_UNLOCK,
    }
  );
}

async function readAuthTokens(): Promise<{ accessToken: string; refreshToken: string } | null> {
  try {
    const creds = await Keychain.getGenericPassword({ service: KEYCHAIN_SERVICE });
    if (!creds || !creds.password) return null;
    return JSON.parse(creds.password) as { accessToken: string; refreshToken: string };
  } catch {
    return null;
  }
}

export async function getAccessToken(): Promise<string | null> {
  const tokens = await readAuthTokens();
  return tokens?.accessToken ?? null;
}

export async function getRefreshToken(): Promise<string | null> {
  const tokens = await readAuthTokens();
  return tokens?.refreshToken ?? null;
}

export async function clearAuthTokens(): Promise<void> {
  await Keychain.resetGenericPassword({ service: KEYCHAIN_SERVICE });
}

// =======================================================
// NON-SENSITIVE UI PREFERENCES & DRAFTS — AsyncStorage
// =======================================================
const THEME_KEY = 'tms_theme_mode';
const RECENT_SEARCHES_KEY = 'tms_recent_farmer_searches';
const SMART_DEFAULTS_KEY = 'tms_smart_work_defaults';
const WORK_DRAFTS_KEY = 'tms_offline_work_drafts';
const FREQUENT_FARMERS_KEY = 'tms_frequent_farmers';
const CACHED_ADMIN_PROFILE_KEY = 'tms_cached_admin_profile';

export async function saveCachedAdminProfile(admin: {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  lastLoginAt: string | null;
  passwordChangedAt: string | null;
  createdAt: string;
}): Promise<void> {
  await AsyncStorage.setItem(CACHED_ADMIN_PROFILE_KEY, JSON.stringify(admin));
}

export async function getCachedAdminProfile() {
  try {
    const raw = await AsyncStorage.getItem(CACHED_ADMIN_PROFILE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function clearCachedAdminProfile(): Promise<void> {
  await AsyncStorage.removeItem(CACHED_ADMIN_PROFILE_KEY);
}

export type ThemeMode = 'system' | 'light' | 'dark';

export async function getStoredThemeMode(): Promise<ThemeMode> {
  const val = await AsyncStorage.getItem(THEME_KEY);
  return val === 'light' || val === 'dark' ? val : 'system';
}

export async function setStoredThemeMode(mode: ThemeMode): Promise<void> {
  await AsyncStorage.setItem(THEME_KEY, mode);
}

export async function getRecentSearches(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(RECENT_SEARCHES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function addRecentSearch(query: string): Promise<string[]> {
  const clean = query.trim();
  if (clean.length < 2) return getRecentSearches();
  const current = await getRecentSearches();
  const next = [clean, ...current.filter((q) => q.toLowerCase() !== clean.toLowerCase())].slice(
    0,
    8
  );
  await AsyncStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  return next;
}

export async function clearRecentSearches(): Promise<void> {
  await AsyncStorage.removeItem(RECENT_SEARCHES_KEY);
}

export interface SmartWorkDefaults {
  lastWorkTypeId?: string | null;
  lastWorkTypeName?: string;
  lastLandCondition?: LandCondition;
}

export async function getSmartWorkDefaults(): Promise<SmartWorkDefaults> {
  try {
    const raw = await AsyncStorage.getItem(SMART_DEFAULTS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export async function saveSmartWorkDefaults(defaults: SmartWorkDefaults): Promise<void> {
  await AsyncStorage.setItem(SMART_DEFAULTS_KEY, JSON.stringify(defaults));
}

export async function getWorkDrafts(): Promise<OfflineWorkDraft[]> {
  try {
    const raw = await AsyncStorage.getItem(WORK_DRAFTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function saveWorkDraft(draft: OfflineWorkDraft): Promise<OfflineWorkDraft[]> {
  const current = await getWorkDrafts();
  const next = [draft, ...current.filter((d) => d.id !== draft.id)].slice(0, 20);
  await AsyncStorage.setItem(WORK_DRAFTS_KEY, JSON.stringify(next));
  return next;
}

export async function deleteWorkDraft(draftId: string): Promise<OfflineWorkDraft[]> {
  const current = await getWorkDrafts();
  const next = current.filter((d) => d.id !== draftId);
  await AsyncStorage.setItem(WORK_DRAFTS_KEY, JSON.stringify(next));
  return next;
}

export interface CachedFrequentFarmer {
  id: string;
  farmerCode: string;
  name: string;
  phone: string | null;
  village: string | null;
  outstandingBalance?: string;
}

export async function recordFrequentFarmer(farmer: CachedFrequentFarmer): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(FREQUENT_FARMERS_KEY);
    const list: CachedFrequentFarmer[] = raw ? JSON.parse(raw) : [];
    const next = [farmer, ...list.filter((f) => f.id !== farmer.id)].slice(0, 6);
    await AsyncStorage.setItem(FREQUENT_FARMERS_KEY, JSON.stringify(next));
  } catch {
    // non-critical cache
  }
}

export async function getFrequentFarmers(): Promise<CachedFrequentFarmer[]> {
  try {
    const raw = await AsyncStorage.getItem(FREQUENT_FARMERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}
