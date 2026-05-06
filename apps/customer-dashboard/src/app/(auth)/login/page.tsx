'use client';

import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { useTenant } from '@/lib/tenant-context';
import { Spinner } from '@/components/ui';

/**
 * Build the login URL for a given organization slug.
 * Handles localhost dev, hosting platforms, and production domains.
 */
function buildOrgLoginUrl(orgSlug: string, email?: string): string {
  const port = window.location.port ? `:${window.location.port}` : '';
  const protocol = window.location.protocol;
  const hostname = window.location.hostname;

  let baseUrl: string;
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    baseUrl = `${protocol}//${orgSlug}.localhost${port}/login`;
  } else {
    const parts = hostname.split('.');
    const baseDomain = parts.length >= 2 ? parts.slice(-2).join('.') : hostname;
    baseUrl = `${protocol}//${orgSlug}.${baseDomain}${port}/login`;
  }

  // Pre-fill email on the subdomain login page
  if (email) {
    return `${baseUrl}?email=${encodeURIComponent(email)}`;
  }
  return baseUrl;
}

/**
 * Get the base domain suffix for display (e.g., ".salisverify.com")
 */
function getBaseDomainSuffix(): string {
  if (typeof window === 'undefined') return '.salisverify.com';
  const hostname = window.location.hostname;
  if (hostname === 'localhost') {
    return '.localhost' + (window.location.port ? `:${window.location.port}` : '');
  }
  const parts = hostname.split('.');
  return '.' + (parts.length >= 2 ? parts.slice(-2).join('.') : hostname);
}

/**
 * Combined login form for bare domain (salisverify.com/login).
 * Collects organization + email + password, then redirects to the tenant subdomain.
 */
function BareDomainLogin() {
  const [orgSlug, setOrgSlug] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [baseDomain, setBaseDomain] = useState('.salisverify.com');

  useEffect(() => {
    setBaseDomain(getBaseDomainSuffix());
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const slug = orgSlug.trim().toLowerCase().replace(/\s+/g, '-');
    if (!slug) {
      setError('Please enter your organization domain');
      return;
    }
    if (!email) {
      setError('Please enter your email address');
      return;
    }

    setIsSubmitting(true);

    // Redirect to the tenant's login page with email pre-filled
    // The subdomain login page will handle authentication
    window.location.href = buildOrgLoginUrl(slug, email);
  };

  return (
    <div className="space-y-6">
      {/* Logo */}
      <div className="text-center">
        <div className="flex items-center justify-center gap-2 mb-2">
          <div className="w-10 h-10 bg-gradient-to-br from-purple-500 to-purple-700 rounded-lg flex items-center justify-center">
            <span className="text-white font-bold text-xl">S</span>
          </div>
          <span className="text-2xl font-bold">
            <span className="text-purple-400">SALIS</span>
            <span className="text-slate-300">KYB</span>
          </span>
        </div>
        <p className="text-slate-400">Sign in to your account</p>
      </div>

      {/* Combined Login Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
            <p className="text-red-400 text-sm">{error}</p>
          </div>
        )}

        {/* Organization Field */}
        <div>
          <label htmlFor="orgSlug" className="block text-sm font-medium text-slate-300 mb-1">
            Organization
          </label>
          <div className="flex items-center">
            <input
              id="orgSlug"
              type="text"
              value={orgSlug}
              onChange={(e) => setOrgSlug(e.target.value)}
              required
              autoComplete="organization"
              autoFocus
              className="flex-1 px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-l-lg
                         text-slate-100 placeholder-slate-500
                         focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent
                         transition-colors"
              placeholder="your-company"
            />
            <span className="px-3 py-3 bg-slate-800 border border-l-0 border-slate-700 rounded-r-lg text-slate-500 text-sm whitespace-nowrap">
              {baseDomain}
            </span>
          </div>
        </div>

        {/* Email Field */}
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-slate-300 mb-1">
            Email address
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg
                       text-slate-100 placeholder-slate-500
                       focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent
                       transition-colors"
            placeholder="you@company.com"
          />
        </div>

        {/* Password Field */}
        <div>
          <label htmlFor="password" className="block text-sm font-medium text-slate-300 mb-1">
            Password
          </label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg
                       text-slate-100 placeholder-slate-500
                       focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent
                       transition-colors"
            placeholder="Enter your password (optional here)"
          />
          <p className="mt-1 text-xs text-slate-500">
            You can also enter your password on the next page
          </p>
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full px-4 py-3 bg-purple-600 hover:bg-purple-500
                     text-white font-medium rounded-lg
                     disabled:opacity-50 disabled:cursor-not-allowed
                     transition-colors flex items-center justify-center gap-2"
        >
          {isSubmitting ? (
            <>
              <Spinner size="sm" />
              <span>Redirecting...</span>
            </>
          ) : (
            <>
              Sign In
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
              </svg>
            </>
          )}
        </button>
      </form>

      {/* Register Link */}
      <p className="text-center text-slate-400 text-sm">
        Don&apos;t have an account?{' '}
        <a href="/register" className="text-purple-400 hover:text-purple-300 transition-colors">
          Create one
        </a>
      </p>
    </div>
  );
}

export default function LoginPage() {
  const { login, isLoading: authLoading } = useAuth();
  const { isDefaultTenant } = useTenant();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Pre-fill email from URL params (when redirected from bare domain login)
  useEffect(() => {
    const emailParam = searchParams.get('email');
    if (emailParam) {
      setEmail(emailParam);
    }
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);

    try {
      await login({ email, password });
    } catch (err) {
      setError((err as Error).message || 'Login failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (authLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Spinner size="lg" />
      </div>
    );
  }

  // Bare domain (no tenant subdomain) — show combined login form
  if (isDefaultTenant) {
    return <BareDomainLogin />;
  }

  return (
    <div className="space-y-6">
      {/* Logo */}
      <div className="text-center">
        <div className="flex items-center justify-center gap-2 mb-2">
          <div className="w-10 h-10 bg-gradient-to-br from-purple-500 to-purple-700 rounded-lg flex items-center justify-center">
            <span className="text-white font-bold text-xl">S</span>
          </div>
          <span className="text-2xl font-bold">
            <span className="text-purple-400">SALIS</span>
            <span className="text-slate-300">KYB</span>
          </span>
        </div>
        <p className="text-slate-400">Sign in to your account</p>
      </div>

      {/* Login Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Error Alert */}
        {error && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
            <p className="text-red-400 text-sm">{error}</p>
          </div>
        )}

        {/* Email Field */}
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-slate-300 mb-1">
            Email address
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            autoFocus={!email}
            className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg
                       text-slate-100 placeholder-slate-500
                       focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent
                       transition-colors"
            placeholder="you@company.com"
          />
        </div>

        {/* Password Field */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="password" className="block text-sm font-medium text-slate-300">
              Password
            </label>
            <a
              href="/forgot-password"
              className="text-sm text-purple-400 hover:text-purple-300 transition-colors"
            >
              Forgot password?
            </a>
          </div>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
            autoFocus={!!email}
            className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg
                       text-slate-100 placeholder-slate-500
                       focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent
                       transition-colors"
            placeholder="Enter your password"
          />
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full px-4 py-3 bg-purple-600 hover:bg-purple-500
                     text-white font-medium rounded-lg
                     disabled:opacity-50 disabled:cursor-not-allowed
                     transition-colors flex items-center justify-center gap-2"
        >
          {isSubmitting ? (
            <>
              <Spinner size="sm" />
              <span>Signing in...</span>
            </>
          ) : (
            'Sign in'
          )}
        </button>
      </form>

      {/* Register Link */}
      <p className="text-center text-slate-400 text-sm">
        Don&apos;t have an account?{' '}
        <a href="/register" className="text-purple-400 hover:text-purple-300 transition-colors">
          Create one
        </a>
      </p>
    </div>
  );
}
