'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { TenantProvider, useTenant } from '@/lib/tenant-context';
import { AuthProvider } from '@/lib/auth-context';
import { TenantErrorPage } from '@/components/TenantErrorPage';
import { SubdomainRequired } from '@/components/SubdomainRequired';

/**
 * Check if the current path is a public path that doesn't require tenant resolution
 * Public form paths like /f/{slug} use a global slug lookup instead of tenant-based routing
 */
function isPublicFormPath(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname;
  return pathname.startsWith('/f/') || pathname.startsWith('/apply/');
}

function LoadingSpinner() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-900">
      <div className="flex flex-col items-center gap-4">
        <div className="w-12 h-12 border-4 border-purple-500/30 border-t-purple-500 rounded-full animate-spin" />
        <p className="text-slate-400 text-sm">Loading organization...</p>
      </div>
    </div>
  );
}

function TenantErrorBoundary({ children }: { children: React.ReactNode }) {
  const { error, isLoading, requiresSubdomain } = useTenant();

  // For public form paths, skip tenant error handling entirely
  // These paths use global slug lookup, not tenant-based routing
  if (isPublicFormPath()) {
    return <>{children}</>;
  }

  if (isLoading) {
    return <LoadingSpinner />;
  }

  if (error) {
    return <TenantErrorPage error={error} />;
  }

  if (requiresSubdomain) {
    return <SubdomainRequired />;
  }

  return <>{children}</>;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000, // 1 minute
            refetchOnWindowFocus: false,
            retry: 1, // Only retry once on failure
            retryDelay: 1000, // Wait 1 second before retry
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <TenantProvider>
        <TenantErrorBoundary>
          <AuthProvider>{children}</AuthProvider>
        </TenantErrorBoundary>
      </TenantProvider>
    </QueryClientProvider>
  );
}
