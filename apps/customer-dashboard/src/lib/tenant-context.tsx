'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { buildApiUrl } from './api-url';

// Default tenant for local development without subdomain
const DEFAULT_TENANT_ID = '00000000-0000-0000-0000-000000000001';

interface TenantInfo {
  id: string;
  slug: string;
  name: string;
}

interface TenantContextType {
  tenantId: string;
  tenantSlug: string | null;
  tenantName: string | null;
  isLoading: boolean;
  error: string | null;
  isDefaultTenant: boolean;
  requiresSubdomain: boolean; // True when on base URL (no subdomain)
}

const TenantContext = createContext<TenantContextType | undefined>(undefined);

/**
 * Extract the tenant subdomain from a hostname.
 *
 * Resolution order:
 * 1. `NEXT_PUBLIC_TENANT_SLUG` env var (used for Vercel staging deployments)
 * 2. Subdomain from hostname (local dev: `acme.localhost`, production: `acme.salisverify.com`)
 *
 * Common infrastructure subdomains (`www`, `app`, `api`, `admin`) and
 * known hosting platform domains (`.vercel.app`) are excluded.
 *
 * @returns The tenant slug, or `null` when no tenant subdomain is present.
 */
function extractSubdomain(hostname: string): string | null {
  // 1. Environment variable override (for Vercel staging / preview deployments)
  const envSlug = process.env.NEXT_PUBLIC_TENANT_SLUG;
  if (envSlug) {
    return envSlug;
  }

  // Remove port if present
  const hostnameWithoutPort = hostname.split(':')[0];

  // Special case for localhost with subdomain: acme.localhost
  if (hostnameWithoutPort.endsWith('.localhost')) {
    const parts = hostnameWithoutPort.split('.');
    if (parts.length >= 2) {
      const subdomain = parts[0];
      // Skip common non-tenant subdomains
      if (['www', 'app', 'api', 'admin'].includes(subdomain)) {
        return null;
      }
      return subdomain;
    }
  }

  // Skip known hosting platform domains where subdomain isn't a tenant
  // e.g., salis-customer-dashboard.vercel.app — "salis-customer-dashboard" is not a tenant
  if (hostnameWithoutPort.endsWith('.vercel.app') || hostnameWithoutPort.endsWith('.railway.app')) {
    return null;
  }

  // For production domains: acme.salisverify.com
  const parts = hostnameWithoutPort.split('.');
  if (parts.length >= 3) {
    const subdomain = parts[0];
    // Skip common non-tenant subdomains
    if (['www', 'app', 'api', 'admin'].includes(subdomain)) {
      return null;
    }
    return subdomain;
  }

  return null;
}

/**
 * Get tenant ID from cookie (set by middleware or previous session)
 */
function getTenantIdFromCookie(): string | null {
  if (typeof document === 'undefined') return null;

  const cookie = document.cookie
    .split('; ')
    .find((row) => row.startsWith('tenant-id='));

  return cookie?.split('=')[1] || null;
}

/**
 * Set tenant ID in cookie
 */
function setTenantIdCookie(tenantId: string): void {
  if (typeof document === 'undefined') return;

  // Set cookie for 30 days
  const maxAge = 30 * 24 * 60 * 60;
  document.cookie = `tenant-id=${tenantId}; path=/; max-age=${maxAge}; SameSite=Strict`;
}

/**
 * Clear tenant ID cookie
 */
function clearTenantIdCookie(): void {
  if (typeof document === 'undefined') return;
  document.cookie = 'tenant-id=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
}

export function TenantProvider({ children }: { children: ReactNode }) {
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isDefaultTenant, setIsDefaultTenant] = useState(false);
  const [requiresSubdomain, setRequiresSubdomain] = useState(false);

  // Resolve tenant on mount
  useEffect(() => {
    const resolveTenant = async () => {
      try {
        setIsLoading(true);
        setError(null);

        // Check if we're in browser
        if (typeof window === 'undefined') {
          setIsLoading(false);
          return;
        }

        const hostname = window.location.hostname;
        const pathname = window.location.pathname;
        const subdomain = extractSubdomain(hostname);

        // SUBDOMAIN-FIRST RESOLUTION
        // If subdomain exists, use it as the source of truth
        if (subdomain) {
          // Look up tenant by subdomain/slug
          const response = await fetch(buildApiUrl(`v1/tenants/by-slug/${subdomain}`));

          if (!response.ok) {
            if (response.status === 404) {
              setError(`Organization "${subdomain}" not found`);
            } else {
              setError('Failed to load organization');
            }
            setIsLoading(false);
            return;
          }

          const tenantData = await response.json();
          // Handle wrapped response
          const data = tenantData.data || tenantData;

          setTenant({
            id: data.id,
            slug: data.slug,
            name: data.name,
          });
          setIsDefaultTenant(false);
          setRequiresSubdomain(false);

          // Cache the tenant ID for API calls
          setTenantIdCookie(data.id);

          // Also store in localStorage for backward compatibility
          localStorage.setItem('tenantId', data.id);
          setIsLoading(false);
          return;
        }

        // NO SUBDOMAIN — either a hosting platform domain or bare URL

        // Check what page we're on
        // Allow landing page and /register on base URL without subdomain
        // /login and protected routes require subdomain
        const isPublicPage = pathname === '/' || pathname === '/login' || pathname === '/register' || pathname.startsWith('/f/') || pathname.startsWith('/apply/');

        if (!isPublicPage) {
          // User is on base URL trying to access login or dashboard
          // Set flag to show "subdomain required" message
          setRequiresSubdomain(true);
          setIsLoading(false);
          return;
        }

        // For public pages (register), use a minimal tenant context
        // Registration will create a new tenant
        setTenant({ id: DEFAULT_TENANT_ID, slug: 'default', name: 'Demo Tenant' });
        setIsDefaultTenant(true);
        setRequiresSubdomain(false);
        setTenantIdCookie(DEFAULT_TENANT_ID);
        localStorage.setItem('tenantId', DEFAULT_TENANT_ID);
        setIsLoading(false);
      } catch (err) {
        setError('Failed to connect to server');
        console.error('Tenant resolution error:', err);
        setIsLoading(false);
      }
    };

    resolveTenant();
  }, []);

  // Compute the tenant ID (with fallback)
  const tenantId = tenant?.id || getTenantIdFromCookie() || DEFAULT_TENANT_ID;

  const value: TenantContextType = {
    tenantId,
    tenantSlug: tenant?.slug || null,
    tenantName: tenant?.name || null,
    isLoading,
    error,
    isDefaultTenant,
    requiresSubdomain,
  };

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}

export function useTenant() {
  const context = useContext(TenantContext);
  if (context === undefined) {
    throw new Error('useTenant must be used within a TenantProvider');
  }
  return context;
}

/**
 * Get the current tenant ID — usable outside React components (e.g. in Axios
 * interceptors). Resolution order: cookie → localStorage → default tenant UUID.
 */
export function getCurrentTenantId(): string {
  if (typeof window === 'undefined') {
    return DEFAULT_TENANT_ID;
  }

  // Check cookie first
  const cookieTenant = getTenantIdFromCookie();
  if (cookieTenant) return cookieTenant;

  // Fall back to localStorage
  const storedTenant = localStorage.getItem('tenantId');
  if (storedTenant) return storedTenant;

  // Default tenant for development
  return DEFAULT_TENANT_ID;
}
