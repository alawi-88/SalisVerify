import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Public paths that don't require authentication
 */
const PUBLIC_PATHS = [
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/f/', // Public form routes
  '/apply/', // Legacy public form routes
];

/**
 * Static asset paths to skip
 */
const STATIC_PATHS = ['/_next', '/favicon.ico', '/api/'];

/**
 * Non-tenant subdomains to ignore
 */
const RESERVED_SUBDOMAINS = ['www', 'app', 'api', 'admin'];

/**
 * Check if a path is public (doesn't require auth).
 * On tenant subdomains, '/' is the dashboard (protected).
 * On bare domain, '/' is the landing page (public).
 */
function isPublicPath(pathname: string, subdomain: string | null): boolean {
  if (pathname === '/') return !subdomain; // Protected on tenant subdomains
  return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(path));
}

/**
 * Check if a path is a static asset
 */
function isStaticPath(pathname: string): boolean {
  return STATIC_PATHS.some((path) => pathname.startsWith(path));
}

/**
 * Extract subdomain from hostname
 *
 * Examples:
 * - localhost:3001 → null (dev mode, use default)
 * - acme.localhost:3001 → "acme" (dev with subdomain)
 * - acme.salisverify.com → "acme" (production)
 * - www.salisverify.com → null (main site)
 * - app.salisverify.com → null (main app)
 */
function extractSubdomain(hostname: string): string | null {
  // Remove port if present
  const hostnameWithoutPort = hostname.split(':')[0];

  // Special case for localhost with subdomain: acme.localhost
  if (hostnameWithoutPort.endsWith('.localhost')) {
    const parts = hostnameWithoutPort.split('.');
    if (parts.length >= 2) {
      const subdomain = parts[0];
      // Skip reserved subdomains
      if (RESERVED_SUBDOMAINS.includes(subdomain)) {
        return null;
      }
      return subdomain;
    }
  }

  // For production domains: acme.salisverify.com
  const parts = hostnameWithoutPort.split('.');
  if (parts.length >= 3) {
    const subdomain = parts[0];
    // Skip reserved subdomains
    if (RESERVED_SUBDOMAINS.includes(subdomain)) {
      return null;
    }
    return subdomain;
  }

  return null;
}

/**
 * Next.js Middleware for Route Protection and Tenant Resolution
 *
 * This middleware runs on every request and:
 * 1. Extracts tenant subdomain and sets it in cookies for SSR
 * 2. Allows public paths without authentication
 * 3. Redirects unauthenticated users to login for protected paths
 * 4. Redirects authenticated users away from auth pages
 *
 * Note: This is a lightweight check using cookies. The actual token
 * validation happens in the AuthProvider on the client side.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip static assets
  if (isStaticPath(pathname)) {
    return NextResponse.next();
  }

  // Extract subdomain for tenant resolution
  const hostname = request.headers.get('host') || '';
  const subdomain = extractSubdomain(hostname);

  // Create response that we'll modify
  let response = NextResponse.next();

  // If we have a tenant subdomain, set it in cookie for client-side use
  if (subdomain) {
    response.cookies.set('tenant-slug', subdomain, {
      path: '/',
      maxAge: 60 * 60 * 24 * 30, // 30 days
      sameSite: 'strict',
    });
  }

  // Check for access token in cookies or localStorage (via header)
  // Note: We check cookies here since localStorage isn't available in middleware
  const accessToken = request.cookies.get('accessToken')?.value;

  // For public paths, allow access
  // Note: We no longer redirect /login → / in middleware even if a cookie exists,
  // because the cookie may be from a different subdomain (shared .salisverify.com domain)
  // while localStorage tokens are per-origin. The client-side AuthProvider handles
  // redirecting authenticated users away from /login after validating localStorage tokens.
  if (isPublicPath(pathname, subdomain)) {
    return response;
  }

  // For protected paths, check if user is authenticated
  // Note: The actual token validation happens client-side in AuthProvider
  // This middleware just provides a quick redirect for obviously unauthenticated users
  if (!accessToken) {
    // Store the original URL to redirect back after login
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('redirect', pathname);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

/**
 * Configure which paths the middleware runs on
 */
export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    '/((?!_next/static|_next/image|favicon.ico|public).*)',
  ],
};
