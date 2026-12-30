import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { Platform } from 'react-native';
import {
  API_BASE_URL,
  API_TIMEOUT_MS,
  API_URL_WARNING,
  HEALTH_CHECK_TIMEOUT_MS,
  isValidHttpUrl,
} from '../config/env';
import {
  clearAuthTokens,
  getAccessToken,
  getRefreshToken,
  saveAuthTokens,
} from '../utils/storage';

export type ApiErrorCode =
  | 'INVALID_API_URL'
  | 'TIMEOUT'
  | 'CONNECTION_REFUSED'
  | 'HOST_UNREACHABLE'
  | 'CLEARTEXT_BLOCKED'
  | 'DATABASE_DISCONNECTED'
  | 'NETWORK_ERROR'
  | 'CANCELLED'
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'SERVER_ERROR'
  | string;

export interface ApiErrorShape {
  message: string;
  hint?: string;
  code?: ApiErrorCode;
  status?: number;
  details?: unknown;
}

export interface DiagnosticLogEntry {
  id: string;
  timestamp: string;
  method: string;
  url: string;
  status?: number;
  code?: string;
  message: string;
  durationMs?: number;
}

export interface HealthCheckResult {
  reachable: boolean;
  backendOk: boolean;
  databaseStatus: 'connected' | 'disconnected' | 'unknown';
  httpStatus?: number;
  responseTimeMs: number;
  message: string;
  hint?: string;
  checkedAt: string;
  environment?: string;
  uptimeSeconds?: number;
}

// =======================================================
// Sanitized In-Memory Diagnostic Error Logs (Dev Only)
// Never stores passwords, authorization headers, or tokens.
// =======================================================
const MAX_DIAGNOSTIC_LOGS = 40;
let diagnosticLogs: DiagnosticLogEntry[] = [];

export function getDiagnosticLogs(): DiagnosticLogEntry[] {
  return [...diagnosticLogs];
}

export function clearDiagnosticLogs(): void {
  diagnosticLogs = [];
}

function recordDiagnosticLog(entry: Omit<DiagnosticLogEntry, 'id' | 'timestamp'>): void {
  if (!__DEV__) return;
  diagnosticLogs = [
    {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    },
    ...diagnosticLogs,
  ].slice(0, MAX_DIAGNOSTIC_LOGS);
}

const SENSITIVE_KEYS = new Set([
  'password',
  'currentPassword',
  'newPassword',
  'refreshToken',
  'accessToken',
  'token',
  'authorization',
]);

function redactForLog(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data;
  if (Array.isArray(data)) return `[Array(${data.length})]`;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    clean[k] = SENSITIVE_KEYS.has(k) || SENSITIVE_KEYS.has(k.toLowerCase()) ? '[REDACTED]' : v;
  }
  return clean;
}

// =======================================================
// Axios Clients
// =======================================================
type RequestWithMeta = InternalAxiosRequestConfig & {
  _retry?: boolean;
  _startedAt?: number;
};

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: API_TIMEOUT_MS,
  headers: {
    'Content-Type': 'application/json',
  },
});

const healthClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: HEALTH_CHECK_TIMEOUT_MS,
  headers: {
    'Content-Type': 'application/json',
  },
});

let onSessionExpiredCallback: (() => void) | null = null;
export function registerSessionExpiredHandler(cb: () => void): void {
  onSessionExpiredCallback = cb;
}

// Single-flight token refresh lock so parallel 401s trigger only ONE refresh request
let refreshPromise: Promise<string | null> | null = null;

async function attemptRefresh(): Promise<string | null> {
  const storedRefresh = await getRefreshToken();
  if (!storedRefresh) return null;

  try {
    const res = await axios.post(
      `${API_BASE_URL}/auth/refresh`,
      { refreshToken: storedRefresh },
      { timeout: 10000 }
    );
    const { accessToken, refreshToken } = res.data.data;
    await saveAuthTokens(accessToken, refreshToken);
    return accessToken;
  } catch {
    await clearAuthTokens();
    onSessionExpiredCallback?.();
    return null;
  }
}

apiClient.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  const req = config as RequestWithMeta;
  req._startedAt = Date.now();

  const token = await getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  if (__DEV__) {
    console.log(
      `[API ->] ${(config.method ?? 'GET').toUpperCase()} ${config.baseURL ?? ''}${config.url ?? ''}`,
      config.data ? redactForLog(config.data) : ''
    );
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => {
    if (__DEV__) {
      const req = response.config as RequestWithMeta;
      const ms = req._startedAt ? Date.now() - req._startedAt : undefined;
      console.log(
        `[API <-] ${response.status} ${(response.config.method ?? 'GET').toUpperCase()} ${response.config.url ?? ''}${ms !== undefined ? ` (${ms}ms)` : ''}`
      );
    }
    return response;
  },
  async (
    error: AxiosError<{
      message?: string;
      database?: string;
      error?: { code?: string; message?: string; details?: unknown };
    }>
  ) => {
    const originalRequest = error.config as RequestWithMeta | undefined;
    const ms = originalRequest?._startedAt ? Date.now() - originalRequest._startedAt : undefined;

    const isAuthEndpoint =
      originalRequest?.url?.includes('/auth/login') ||
      originalRequest?.url?.includes('/auth/refresh') ||
      originalRequest?.url?.includes('/auth/forgot-password') ||
      originalRequest?.url?.includes('/auth/reset-password');

    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isAuthEndpoint
    ) {
      originalRequest._retry = true;
      if (!refreshPromise) {
        refreshPromise = attemptRefresh().finally(() => {
          refreshPromise = null;
        });
      }
      const newAccessToken = await refreshPromise;
      if (newAccessToken) {
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
        return apiClient(originalRequest);
      }
    }

    const classified = extractApiError(error);
    if (__DEV__ && classified.code !== 'CANCELLED') {
      console.warn(
        `[API ERR] ${classified.status ?? classified.code ?? 'ERR'} ${(originalRequest?.method ?? 'GET').toUpperCase()} ${originalRequest?.url ?? ''}${ms !== undefined ? ` (${ms}ms)` : ''}: ${classified.message}`
      );
      recordDiagnosticLog({
        method: (originalRequest?.method ?? 'GET').toUpperCase(),
        url: `${originalRequest?.baseURL ?? ''}${originalRequest?.url ?? ''}`,
        status: classified.status,
        code: classified.code,
        message: classified.message,
        durationMs: ms,
      });
    }

    return Promise.reject(error);
  }
);

// =======================================================
// Structured Error Classifier
// =======================================================
export function extractApiError(err: unknown): ApiErrorShape {
  if (axios.isCancel(err)) {
    return { message: 'Request cancelled', code: 'CANCELLED' };
  }

  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const body = err.response?.data as
      | {
          message?: string;
          database?: string;
          error?: { code?: string; message?: string; details?: unknown };
        }
      | undefined;

    // Server responded with structured JSON error
    if (body?.error?.message) {
      return {
        message: body.error.message,
        code: body.error.code,
        status,
        details: body.error.details,
      };
    }

    // Server responded with degraded database status (e.g. /api/health 503)
    if (status === 503 && body?.database === 'disconnected') {
      return {
        message: 'Database connection failed. Backend is running, but PostgreSQL is unreachable.',
        hint: 'Check DATABASE_URL and network access in backend/.env.',
        code: 'DATABASE_DISCONNECTED',
        status,
      };
    }

    // Other HTTP status responses without body.error
    if (status !== undefined) {
      if (status === 400) {
        return { message: body?.message ?? 'Invalid request data (400).', code: 'VALIDATION_ERROR', status };
      }
      if (status === 401) {
        return {
          message: 'Authentication failed or session expired. Please sign in again.',
          code: 'UNAUTHORIZED',
          status,
        };
      }
      if (status === 403) {
        return { message: 'Access denied for this action (403).', code: 'FORBIDDEN', status };
      }
      if (status === 404) {
        return {
          message: 'API endpoint not found (404). Verify backend routes and API base URL.',
          code: 'NOT_FOUND',
          status,
        };
      }
      if (status >= 500) {
        return {
          message: body?.message ?? `Server error (${status}). Check backend terminal logs.`,
          code: 'SERVER_ERROR',
          status,
        };
      }
      return { message: body?.message ?? err.message ?? `HTTP error ${status}`, status };
    }

    // No response received — diagnose local connectivity cause accurately
    if (!isValidHttpUrl(API_BASE_URL)) {
      return {
        message: `Invalid API base URL: "${API_BASE_URL}".`,
        hint: 'Set API_URL in .env (e.g. http://<MAC_IP>:4000/api) and rebuild/restart Metro.',
        code: 'INVALID_API_URL',
      };
    }

    const rawMsg = (err.message || '').toLowerCase();
    const rawCode = (err.code || '').toUpperCase();

    if (rawCode === 'ECONNABORTED' || rawCode === 'ETIMEDOUT' || rawMsg.includes('timeout')) {
      return {
        message: `Request timed out reaching ${API_BASE_URL}.`,
        hint: 'Ensure your phone and Mac are on the same Wi-Fi, macOS firewall allows connections, and the backend is running on 0.0.0.0.',
        code: 'TIMEOUT',
      };
    }

    if (rawMsg.includes('cleartext') || rawMsg.includes('http traffic not permitted')) {
      return {
        message: 'Android blocked local HTTP (cleartext) traffic.',
        hint: 'Expo Go allows local HTTP. For custom dev builds/APKs, enable cleartext for local dev in Android network security config.',
        code: 'CLEARTEXT_BLOCKED',
      };
    }

    if (rawMsg.includes('econnrefused') || rawMsg.includes('connection refused')) {
      return {
        message: 'Backend server is not running or refused the connection.',
        hint: `Start the backend (npm run dev) and verify it listens on ${API_BASE_URL}.`,
        code: 'CONNECTION_REFUSED',
      };
    }

    if (
      Platform.OS === 'android' &&
      /:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(API_BASE_URL)
    ) {
      return {
        message: 'Device cannot reach the backend host (localhost points to the phone itself).',
        hint: 'Set API_URL in mobile/.env to your Mac LAN IP (physical phone) or http://10.0.2.2:4000/api (emulator), then restart Metro and rebuild the app.',
        code: 'HOST_UNREACHABLE',
      };
    }

    if (rawCode === 'ERR_NETWORK' || rawMsg.includes('network error')) {
      return {
        message: 'Device cannot reach the backend host.',
        hint:
          API_URL_WARNING ??
          `Verify backend is running at ${API_BASE_URL} (bound to 0.0.0.0), phone & Mac share the same Wi-Fi, and restart Expo with -c after changing mobile/.env.`,
        code: 'HOST_UNREACHABLE',
      };
    }

    return {
      message: 'Network error communicating with backend.',
      hint: `Check ${API_BASE_URL} and backend logs.`,
      code: 'NETWORK_ERROR',
    };
  }

  if (err instanceof Error) {
    return { message: err.message };
  }
  return { message: 'An unexpected error occurred' };
}

// =======================================================
// Development Health Diagnostics Runner
// =======================================================
export async function checkBackendHealth(): Promise<HealthCheckResult> {
  const checkedAt = new Date().toISOString();
  const start = Date.now();

  if (!isValidHttpUrl(API_BASE_URL)) {
    return {
      reachable: false,
      backendOk: false,
      databaseStatus: 'unknown',
      responseTimeMs: 0,
      message: `Invalid API base URL: "${API_BASE_URL}".`,
      hint: 'Set API_URL in .env and rebuild/restart Metro with `npm start -- --reset-cache`.',
      checkedAt,
    };
  }

  try {
    const res = await healthClient.get<{
      success?: boolean;
      message?: string;
      database?: string;
      environment?: string;
      uptimeSeconds?: number;
    }>('/health');
    const ms = Date.now() - start;
    const dbStatus =
      res.data?.database === 'connected'
        ? 'connected'
        : res.data?.database === 'disconnected'
          ? 'disconnected'
          : 'unknown';

    return {
      reachable: true,
      backendOk: Boolean(res.data?.success && res.status === 200),
      databaseStatus: dbStatus,
      httpStatus: res.status,
      responseTimeMs: ms,
      message: res.data?.message ?? 'Backend is running',
      checkedAt,
      environment: res.data?.environment,
      uptimeSeconds: res.data?.uptimeSeconds,
    };
  } catch (err) {
    const ms = Date.now() - start;
    const parsed = extractApiError(err);

    if (parsed.status === 503 && parsed.code === 'DATABASE_DISCONNECTED') {
      return {
        reachable: true,
        backendOk: false,
        databaseStatus: 'disconnected',
        httpStatus: 503,
        responseTimeMs: ms,
        message: parsed.message,
        hint: parsed.hint,
        checkedAt,
      };
    }

    recordDiagnosticLog({
      method: 'GET',
      url: `${API_BASE_URL}/health`,
      status: parsed.status,
      code: parsed.code,
      message: parsed.message,
      durationMs: ms,
    });

    return {
      reachable: parsed.status !== undefined,
      backendOk: false,
      databaseStatus: 'unknown',
      httpStatus: parsed.status,
      responseTimeMs: ms,
      message: parsed.message,
      hint: parsed.hint,
      checkedAt,
    };
  }
}
