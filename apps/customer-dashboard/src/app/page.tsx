'use client';

import { useTenant } from '@/lib/tenant-context';
import { useAuth } from '@/lib/auth-context';
import DashboardHome from './DashboardHome';
import LandingPage from '@/components/landing/LandingPage';
import { Spinner } from '@/components/ui';

export default function RootPage() {
  const { tenantSlug, isDefaultTenant, isLoading: tenantLoading } = useTenant();
  const { isAuthenticated, isLoading: authLoading } = useAuth();

  if (tenantLoading || authLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Spinner size="lg" />
      </div>
    );
  }

  // Bare domain (no subdomain) or default tenant → show landing page
  if (!tenantSlug || isDefaultTenant) {
    return <LandingPage />;
  }

  // Tenant subdomain — only show dashboard if authenticated
  // Auth-context will redirect to /login if not authenticated
  if (!isAuthenticated) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Spinner size="lg" />
      </div>
    );
  }

  return <DashboardHome />;
}
