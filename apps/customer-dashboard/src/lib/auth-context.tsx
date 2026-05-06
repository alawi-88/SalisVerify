'use client';

import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { authApi, User, LoginCredentials, RegisterData, AuthResponse } from './auth-api';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (credentials: LoginCredentials) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => void;
  refreshToken: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Public paths that don't require authentication
const PUBLIC_PATHS = ['/login', '/register', '/forgot-password', '/reset-password', '/f/', '/apply/'];

/**
 * Check if we're on a tenant subdomain (e.g., lean-node.salisverify.com)
 * vs the bare domain (salisverify.com, localhost).
 */
function isTenantSubdomain(): boolean {
  if (typeof window === 'undefined') return false;
  const hostname = window.location.hostname.split(':')[0];
  if (hostname === 'localhost') return false;
  if (hostname.endsWith('.localhost')) return true; // acme.localhost = tenant
  if (hostname.endsWith('.vercel.app') || hostname.endsWith('.railway.app')) return false;
  const parts = hostname.split('.');
  if (parts.length >= 3 && !['www', 'app', 'api', 'admin'].includes(parts[0])) return true;
  return false;
}

function isPublicPath(pathname: string): boolean {
  // On tenant subdomains, '/' is the dashboard (protected).
  // On bare domain, '/' is the landing page (public).
  if (pathname === '/') return !isTenantSubdomain();
  return PUBLIC_PATHS.some((path) => pathname.startsWith(path));
}

/**
 * Get the cookie domain so auth cookies are shared across tenant subdomains.
 *
 * - localhost / *.localhost → `.localhost`
 * - *.vercel.app / *.railway.app → `null` (no subdomain routing on hosting platforms)
 * - *.salisverify.com (production) → `.salisverify.com`
 */
function getCookieDomain(): string | null {
  if (typeof window === 'undefined') return null;
  const hostname = window.location.hostname;

  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    return '.localhost';
  }
  if (hostname.endsWith('.vercel.app') || hostname.endsWith('.railway.app')) {
    return null; // No subdomain routing on hosting platforms
  }
  // Production: extract parent domain (e.g., .salisverify.com)
  const parts = hostname.split('.');
  if (parts.length >= 2) {
    return '.' + parts.slice(-2).join('.');
  }
  return null;
}

/**
 * Build the tenant subdomain URL for post-registration redirect.
 * Handles local dev, hosting platforms, and production custom domains.
 */
function buildTenantUrl(tenantSlug: string): string {
  const port = window.location.port ? `:${window.location.port}` : '';
  const protocol = window.location.protocol;
  const hostname = window.location.hostname;

  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    // Local dev: tenant.localhost:3001
    return `${protocol}//${tenantSlug}.localhost${port}/`;
  }

  if (hostname.endsWith('.vercel.app') || hostname.endsWith('.railway.app')) {
    // Hosting platforms: can't create dynamic subdomains
    // Stay on same domain — tenant resolved via NEXT_PUBLIC_TENANT_SLUG or cookie
    return `${protocol}//${hostname}${port}/`;
  }

  // Production custom domain: tenant.salisverify.com
  // Extract base domain (last 2 parts: salisverify.com from customer.salisverify.com)
  const parts = hostname.split('.');
  const baseDomain = parts.length >= 2
    ? parts.slice(-2).join('.')
    : hostname;
  return `${protocol}//${tenantSlug}.${baseDomain}${port}/`;
}

/**
 * Top-level authentication provider. Manages JWT tokens, automatic refresh,
 * and redirect logic for protected vs. public routes.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  /**
   * Persist access + refresh tokens in localStorage and set a cookie for
   * the Next.js middleware to enforce route protection server-side.
   *
   * @security WARNING: Tokens stored in localStorage are accessible to any JS
   * running on the page and are therefore vulnerable to XSS. Before production,
   * migrate token storage to HttpOnly cookies set by the backend so that
   * client-side scripts can never read the raw tokens.
   */
  const storeTokens = useCallback((response: AuthResponse) => {
    localStorage.setItem('accessToken', response.accessToken);
    localStorage.setItem('refreshToken', response.refreshToken);
    localStorage.setItem('tokenExpiry', String(Date.now() + response.expiresIn * 1000));
    // Also store as 'token' for backward compatibility with existing api.ts
    localStorage.setItem('token', response.accessToken);

    // Store user info so API interceptor can inject x-user-id / x-user-name headers
    if (response.user) {
      localStorage.setItem('userId', response.user.id);
      localStorage.setItem('userName', response.user.name || response.user.email);
    }

    // Set cookies for middleware route protection
    // SameSite=Lax allows the cookie to be sent on cross-subdomain navigations
    // (e.g., redirecting from salisverify.com/register to tenant.salisverify.com/)
    const maxAge = response.expiresIn;
    const cookieDomain = getCookieDomain();
    const domainAttr = cookieDomain ? `; domain=${cookieDomain}` : '';
    document.cookie = `accessToken=${response.accessToken}; path=/; max-age=${maxAge}; SameSite=Lax${domainAttr}`;
  }, []);

  // Clear tokens and user info from localStorage and cookies
  const clearTokens = useCallback(() => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('tokenExpiry');
    localStorage.removeItem('token');
    localStorage.removeItem('userId');
    localStorage.removeItem('userName');

    // Clear the cookie by setting expired date (must match domain used when setting)
    const cookieDomain = getCookieDomain();
    const domainAttr = cookieDomain ? `; domain=${cookieDomain}` : '';
    document.cookie = `accessToken=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT${domainAttr}`;
  }, []);

  // Refresh the access token
  const refreshToken = useCallback(async () => {
    const storedRefreshToken = localStorage.getItem('refreshToken');
    if (!storedRefreshToken) {
      throw new Error('No refresh token');
    }

    try {
      const response = await authApi.refreshToken(storedRefreshToken);
      storeTokens(response);
      setUser(response.user);
    } catch (error) {
      clearTokens();
      setUser(null);
      throw error;
    }
  }, [storeTokens, clearTokens]);

  // Check token and validate on mount
  useEffect(() => {
    const initAuth = async () => {
      const accessToken = localStorage.getItem('accessToken');
      const storedRefreshToken = localStorage.getItem('refreshToken');
      const tokenExpiry = localStorage.getItem('tokenExpiry');

      if (!accessToken || !storedRefreshToken) {
        setIsLoading(false);
        return;
      }

      // Check if token is expired or will expire soon (within 5 minutes)
      const expiryTime = tokenExpiry ? parseInt(tokenExpiry, 10) : 0;
      const isExpiringSoon = Date.now() > expiryTime - 5 * 60 * 1000;

      if (isExpiringSoon) {
        // Try to refresh the token
        try {
          await refreshToken();
        } catch {
          // Refresh failed, user needs to log in again
          clearTokens();
          setUser(null);
        }
      } else {
        // Token is still valid, try to get user info
        try {
          const currentUser = await authApi.getCurrentUser();
          setUser(currentUser);
          // Keep localStorage in sync for API interceptor
          if (currentUser) {
            localStorage.setItem('userId', currentUser.id);
            localStorage.setItem('userName', currentUser.name || currentUser.email);
          }
        } catch {
          // Token might be invalid, try refresh
          try {
            await refreshToken();
          } catch {
            clearTokens();
            setUser(null);
          }
        }
      }

      setIsLoading(false);
    };

    initAuth();
  }, [refreshToken, clearTokens]);

  // Set up token refresh interval
  useEffect(() => {
    if (!user) return;

    // Refresh token every 50 minutes (for 1-hour tokens)
    const interval = setInterval(
      async () => {
        try {
          await refreshToken();
        } catch {
          // Refresh failed, user will be logged out on next action
          console.error('Token refresh failed');
        }
      },
      50 * 60 * 1000
    );

    return () => clearInterval(interval);
  }, [user, refreshToken]);

  // Redirect based on auth state
  useEffect(() => {
    if (isLoading) return;

    const isPublic = isPublicPath(pathname);

    if (!user && !isPublic) {
      // Not logged in and trying to access protected route
      router.push('/login');
    } else if (user && (pathname === '/login' || pathname === '/register')) {
      // Logged in and on auth page — redirect to dashboard only on tenant subdomain
      // On bare domain (salisverify.com), / is the landing page, not dashboard
      const hostname = window.location.hostname;
      const parts = hostname.replace(':' + window.location.port, '').split('.');
      const isBareDomain = hostname === 'localhost' || parts.length <= 2;
      if (!isBareDomain) {
        window.location.href = '/';
      }
    }
  }, [user, isLoading, pathname, router]);

  const login = useCallback(
    async (credentials: LoginCredentials) => {
      const response = await authApi.login(credentials);
      storeTokens(response);
      setUser(response.user);
      window.location.href = '/';
    },
    [storeTokens]
  );

  const register = useCallback(
    async (data: RegisterData) => {
      const response = await authApi.register(data);
      storeTokens(response);
      setUser(response.user);

      // Redirect to tenant subdomain after registration
      if (response.tenantSlug) {
        localStorage.setItem('tenantSlug', response.tenantSlug);

        const tenantUrl = buildTenantUrl(response.tenantSlug);
        window.location.href = tenantUrl;
      } else {
        // Fallback if no slug (shouldn't happen)
        window.location.href = '/';
      }
    },
    [storeTokens]
  );

  const logout = useCallback(() => {
    const storedRefreshToken = localStorage.getItem('refreshToken');
    if (storedRefreshToken) {
      // Fire and forget - don't wait for server response
      authApi.logout(storedRefreshToken).catch(() => {});
    }
    clearTokens();
    setUser(null);
    // Use window.location to stay on current subdomain
    window.location.href = '/login';
  }, [clearTokens]);

  const value: AuthContextType = {
    user,
    isLoading,
    isAuthenticated: !!user,
    login,
    register,
    logout,
    refreshToken,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Hook to access the current auth state. Must be used inside `<AuthProvider>`. */
export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
