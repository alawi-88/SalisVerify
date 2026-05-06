/**
 * Auth API Client
 *
 * Handles all authentication-related API calls to the identity service.
 * Uses tenant context for multi-tenant support via subdomain resolution.
 */

import { getCurrentTenantId } from './tenant-context';
import { buildApiUrl } from './api-url';

export interface User {
  id: string;
  email: string;
  name: string;
  role: string;
  mfaEnabled: boolean;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: User;
  tenantId?: string;
  tenantSlug?: string;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterData {
  email: string;
  password: string;
  name: string;
  companyName: string;
}

class AuthApiClient {
  /**
   * Get tenant ID from TenantContext (subdomain-resolved) or fallback
   * Priority:
   * 1. Cookie (tenant-id) - set by TenantProvider after subdomain lookup
   * 2. localStorage (tenantId) - backward compatibility
   * 3. Default tenant for localhost development
   */
  private getTenantId(): string {
    return getCurrentTenantId();
  }

  private getHeaders(includeAuth = false): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-tenant-id': this.getTenantId(),
    };

    if (includeAuth && typeof window !== 'undefined') {
      const token = localStorage.getItem('accessToken');
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    }

    return headers;
  }

  /** Authenticate with email/password. Unwraps the API gateway envelope. */
  async login(credentials: LoginCredentials): Promise<AuthResponse> {
    const response = await fetch(buildApiUrl('v1/auth/login'), {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(credentials),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Login failed' }));
      throw new Error(error.message || 'Invalid credentials');
    }

    const result = await response.json();
    // Unwrap the response if it's wrapped in { success, data }
    return result.data || result;
  }

  /** Register a new user + tenant. Sets the tenant ID cookie on success. */
  async register(data: RegisterData): Promise<AuthResponse> {
    // Registration creates a new tenant - only Content-Type header needed
    const response = await fetch(buildApiUrl('v1/auth/register'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Registration failed' }));
      throw new Error(error.message || 'Registration failed');
    }

    const result = await response.json();
    // Unwrap the response if it's wrapped in { success, data }
    const authData = result.data || result;

    // If registration returns tenantId, set it for subsequent API calls
    if (authData.tenantId) {
      this.setTenantId(authData.tenantId);
    }

    return authData;
  }

  /** Exchange a refresh token for a new access + refresh token pair. */
  async refreshToken(refreshToken: string): Promise<AuthResponse> {
    const response = await fetch(buildApiUrl('v1/auth/refresh'), {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ refreshToken }),
    });

    if (!response.ok) {
      throw new Error('Token refresh failed');
    }

    const result = await response.json();
    // Unwrap the response if it's wrapped in { success, data }
    return result.data || result;
  }

  /** Notify the server of logout (fire-and-forget on the client side). */
  async logout(refreshToken: string): Promise<void> {
    await fetch(buildApiUrl('v1/auth/logout'), {
      method: 'POST',
      headers: this.getHeaders(true),
      body: JSON.stringify({ refreshToken }),
    });
  }

  /** Fetch the authenticated user's profile via `GET /auth/me`. */
  async getCurrentUser(): Promise<User> {
    const response = await fetch(buildApiUrl('v1/auth/me'), {
      method: 'GET',
      headers: this.getHeaders(true),
    });

    if (!response.ok) {
      throw new Error('Failed to get user');
    }

    const result = await response.json();
    // Unwrap the response if it's wrapped in { success, data }
    const data = result.data || result;
    return data.user || data;
  }

  async forgotPassword(email: string): Promise<void> {
    const response = await fetch(buildApiUrl('v1/auth/forgot-password'), {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ email }),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Request failed' }));
      throw new Error(error.message || 'Failed to send reset email');
    }
  }

  async resetPassword(token: string, password: string): Promise<void> {
    const response = await fetch(buildApiUrl('v1/auth/reset-password'), {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ token, password }),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Reset failed' }));
      throw new Error(error.message || 'Failed to reset password');
    }
  }

  setTenantId(tenantId: string) {
    if (typeof window !== 'undefined') {
      // Set in cookie for API calls
      const maxAge = 30 * 24 * 60 * 60; // 30 days
      document.cookie = `tenant-id=${tenantId}; path=/; max-age=${maxAge}; SameSite=Strict`;
      // Also set in localStorage for backward compatibility
      localStorage.setItem('tenantId', tenantId);
    }
  }
}

export const authApi = new AuthApiClient();
