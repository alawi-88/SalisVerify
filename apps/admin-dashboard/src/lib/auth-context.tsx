'use client';

import { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { adminApi } from './api';

interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

interface AuthContextType {
  user: AdminUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const PUBLIC_PATHS = ['/login'];

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();
  const refreshTimerRef = useRef<NodeJS.Timeout | null>(null);

  const isPublicPath = PUBLIC_PATHS.some((p) => pathname.startsWith(p));

  const clearAuth = useCallback(() => {
    localStorage.removeItem('adminToken');
    localStorage.removeItem('adminRefreshToken');
    setUser(null);
  }, []);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimerRef.current) clearInterval(refreshTimerRef.current);
    // Refresh every 50 minutes (token expires in 60)
    refreshTimerRef.current = setInterval(async () => {
      try {
        const refreshToken = localStorage.getItem('adminRefreshToken');
        if (!refreshToken) return;
        const data = await adminApi.auth.refresh(refreshToken);
        localStorage.setItem('adminToken', data.accessToken);
        localStorage.setItem('adminRefreshToken', data.refreshToken);
      } catch {
        clearAuth();
        router.push('/login');
      }
    }, 50 * 60 * 1000);
  }, [clearAuth, router]);

  // Validate session on mount
  useEffect(() => {
    const validateSession = async () => {
      const token = localStorage.getItem('adminToken');
      if (!token) {
        setIsLoading(false);
        if (!isPublicPath) router.push('/login');
        return;
      }

      try {
        const me = await adminApi.auth.me();
        setUser(me);
        scheduleRefresh();
      } catch {
        // Try refresh
        const refreshToken = localStorage.getItem('adminRefreshToken');
        if (refreshToken) {
          try {
            const data = await adminApi.auth.refresh(refreshToken);
            localStorage.setItem('adminToken', data.accessToken);
            localStorage.setItem('adminRefreshToken', data.refreshToken);
            const me = await adminApi.auth.me();
            setUser(me);
            scheduleRefresh();
          } catch {
            clearAuth();
            if (!isPublicPath) router.push('/login');
          }
        } else {
          clearAuth();
          if (!isPublicPath) router.push('/login');
        }
      } finally {
        setIsLoading(false);
      }
    };

    validateSession();
    return () => {
      if (refreshTimerRef.current) clearInterval(refreshTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const data = await adminApi.auth.login(email, password);
    localStorage.setItem('adminToken', data.accessToken);
    localStorage.setItem('adminRefreshToken', data.refreshToken);
    setUser(data.user);
    scheduleRefresh();
    router.push('/');
  }, [router, scheduleRefresh]);

  const logout = useCallback(async () => {
    try {
      const accessToken = localStorage.getItem('adminToken') || undefined;
      const refreshToken = localStorage.getItem('adminRefreshToken') || undefined;
      await adminApi.auth.logout(accessToken, refreshToken);
    } catch {
      // Logout even if API call fails
    } finally {
      clearAuth();
      if (refreshTimerRef.current) clearInterval(refreshTimerRef.current);
      router.push('/login');
    }
  }, [clearAuth, router]);

  return (
    <AuthContext.Provider value={{ user, isLoading, isAuthenticated: !!user, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
