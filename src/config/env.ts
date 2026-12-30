import { Platform } from 'react-native';
import Config from 'react-native-config';

export type AppEnvironment = 'development' | 'staging' | 'production';

const rawEnv = (Config.APP_ENV || (__DEV__ ? 'development' : 'production')).trim().toLowerCase();

export const APP_ENV: AppEnvironment =
  rawEnv === 'production' || rawEnv === 'staging' ? rawEnv : 'development';

export const IS_DEV_DIAGNOSTICS_ENABLED = __DEV__ || APP_ENV === 'development';

export const API_TIMEOUT_MS = 15000;
export const HEALTH_CHECK_TIMEOUT_MS = 8000;

const defaultDevUrl =
  Platform.OS === 'android' ? 'http://10.0.2.2:4000/api' : 'http://localhost:4000/api';

const rawApiUrl = (Config.API_URL ?? '').trim();

export function isValidHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getApiUrlValidationError(url: string): string | null {
  if (!url) {
    return 'API_URL is not set in .env.';
  }
  if (!isValidHttpUrl(url)) {
    return `Invalid API base URL "${url}". Must start with http:// or https://`;
  }
  if (Platform.OS === 'android' && /:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(url)) {
    return 'localhost / 127.0.0.1 points to the Android device itself, not your Mac. Use your Mac LAN IP (physical phone) or 10.0.2.2 (emulator).';
  }
  return null;
}

/**
 * Centralized API base URL sourced strictly from .env via react-native-config.
 * NEVER place secrets, DB credentials, or JWT secrets in mobile .env.
 */
export const API_BASE_URL = (rawApiUrl || defaultDevUrl).replace(/\/+$/, '');
export const API_URL_SOURCE: 'env' | 'fallback' = rawApiUrl ? 'env' : 'fallback';
export const API_URL_WARNING = getApiUrlValidationError(API_BASE_URL);

if (__DEV__) {
  console.log(`[Config] APP_ENV=${APP_ENV} | API_BASE_URL=${API_BASE_URL} (source=${API_URL_SOURCE})`);
  if (API_URL_WARNING) {
    console.warn(`[Config] ${API_URL_WARNING}`);
  }
}
