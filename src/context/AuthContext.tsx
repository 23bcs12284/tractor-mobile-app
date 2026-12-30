import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AdminUser } from '../types/api';
import { authApi } from '../api/endpoints';
import { registerSessionExpiredHandler, extractApiError } from '../api/client';
import {
  clearAuthTokens,
  clearCachedAdminProfile,
  getAccessToken,
  getCachedAdminProfile,
  getRefreshToken,
  saveAuthTokens,
  saveCachedAdminProfile,
} from '../utils/storage';

interface AuthContextValue {
  admin: AdminUser | null;
  isBootstrapping: boolean;
  isAuthenticated: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: (revokeAll?: boolean) => Promise<void>;
  refreshAdmin: () => Promise<void>;
  clearLocalSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const queryClient = useQueryClient();

  const clearLocalSession = useCallback(async () => {
    await Promise.all([clearAuthTokens(), clearCachedAdminProfile()]);
    setAdmin(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    registerSessionExpiredHandler(() => {
      void clearCachedAdminProfile();
      setAdmin(null);
      queryClient.clear();
    });
  }, [queryClient]);

  useEffect(() => {
    let mounted = true;
    async function bootstrap() {
      try {
        const token = await getAccessToken();
        if (!token) {
          if (mounted) setAdmin(null);
          return;
        }
        // Restore cached non-sensitive profile immediately so app opens instantaneously offline!
        const cached = await getCachedAdminProfile();
        if (cached && mounted) {
          setAdmin(cached);
        }
        try {
          const me = await authApi.me();
          await saveCachedAdminProfile(me);
          if (mounted) setAdmin(me);
        } catch (err) {
          const apiErr = extractApiError(err);
          // ONLY wipe session on explicit server auth rejection (401/403).
          // If offline / timeout / unreachable, keep local session alive!
          if (apiErr.status === 401 || apiErr.status === 403) {
            await clearAuthTokens();
            await clearCachedAdminProfile();
            if (mounted) setAdmin(null);
          } else if (!cached && mounted) {
            setAdmin(null);
          }
        }
      } finally {
        if (mounted) setIsBootstrapping(false);
      }
    }
    void bootstrap();
    return () => {
      mounted = false;
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const session = await authApi.login({
      email: email.trim().toLowerCase(),
      password,
      deviceInfo: 'Tractor Manager Mobile',
    });
    await saveAuthTokens(session.accessToken, session.refreshToken);
    await saveCachedAdminProfile(session.admin);
    setAdmin(session.admin);
  };

  const signOut = async (revokeAll = false) => {
    try {
      const refreshToken = await getRefreshToken();
      await authApi.logout({ refreshToken: refreshToken ?? undefined, revokeAll });
    } catch {
      // Proceed with local secure token wipe even if server is temporarily unreachable
    }
    await clearLocalSession();
  };

  const refreshAdmin = async () => {
    const me = await authApi.me();
    setAdmin(me);
  };

  return (
    <AuthContext.Provider
      value={{
        admin,
        isBootstrapping,
        isAuthenticated: Boolean(admin),
        signIn,
        signOut,
        refreshAdmin,
        clearLocalSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
