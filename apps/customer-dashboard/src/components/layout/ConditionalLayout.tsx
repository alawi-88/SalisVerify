'use client';

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Image from 'next/image';
import { Sidebar } from './sidebar';

// Auth routes that use the (auth) layout group
const AUTH_ROUTES = ['/login', '/register', '/forgot-password', '/reset-password'];

// Public routes for forms (no auth required)
const PUBLIC_FORM_ROUTES = ['/f/', '/apply/'];

/**
 * Check if we're on the bare domain (no tenant subdomain)
 */
function isBareDomain(): boolean {
  if (typeof window === 'undefined') return false;
  const hostname = window.location.hostname.split(':')[0];

  // localhost without subdomain prefix
  if (hostname === 'localhost') return true;

  // Production: salisverify.com (2 parts or fewer)
  const parts = hostname.split('.');
  if (parts.length <= 2) return true;

  // Reserved subdomains treated as bare domain
  if (['www', 'app'].includes(parts[0])) return true;

  return false;
}

/**
 * Conditional Layout Component
 *
 * Renders different layouts based on the route:
 * - Auth routes: Minimal centered layout (handled by (auth) group layout)
 * - Public form routes: Minimal layout for /f/* and /apply/*
 * - Landing page: Full-bleed layout (no sidebar, no padding)
 * - Dashboard routes: Full layout with sidebar (responsive)
 */
export function ConditionalLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [bareDomain, setBareDomain] = useState(false);

  useEffect(() => {
    setBareDomain(isBareDomain());
  }, []);

  // Check if this is an auth route (login, register, etc.)
  const isAuthRoute = AUTH_ROUTES.some((route) => pathname === route || pathname.startsWith(route + '/'));

  // Check if this is a public form route
  const isPublicFormRoute = PUBLIC_FORM_ROUTES.some((route) => pathname.startsWith(route));

  // Landing page on bare domain — full-bleed, no wrapper
  const isLandingPage = pathname === '/' && bareDomain;

  if (isLandingPage) {
    return <>{children}</>;
  }

  // Auth routes and public form routes don't show the sidebar
  if (isAuthRoute || isPublicFormRoute) {
    return (
      <div className="min-h-screen bg-slate-900">
        {children}
      </div>
    );
  }

  // Dashboard layout with sidebar
  return (
    <div className="flex h-screen">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Mobile header with hamburger */}
        <div className="lg:hidden flex items-center h-14 px-4 border-b border-slate-800/50 bg-slate-900/95 backdrop-blur-xl">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2 text-slate-400 hover:text-slate-200 -ml-2"
            aria-label="Open menu"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <Image src="/logo.svg" alt="SALIS" width={100} height={30} className="ml-3 h-7 w-auto" priority />
        </div>
        <main className="flex-1 overflow-auto">
          <div className="min-h-screen p-4 lg:p-8">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
