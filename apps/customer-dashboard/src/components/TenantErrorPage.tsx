'use client';

import { useState, useEffect } from 'react';

function getBaseUrl(path: string): string {
  if (typeof window === 'undefined') return path;
  const hostname = window.location.hostname;
  const port = window.location.port ? `:${window.location.port}` : '';
  const protocol = window.location.protocol;
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    return `${protocol}//localhost${port}${path}`;
  }
  const parts = hostname.split('.');
  const baseDomain = parts.length >= 2 ? parts.slice(-2).join('.') : hostname;
  return `${protocol}//${baseDomain}${path}`;
}

export function TenantErrorPage({ error }: { error: string }) {
  const [registerUrl, setRegisterUrl] = useState('/register');
  const [loginUrl, setLoginUrl] = useState('/login');

  useEffect(() => {
    setRegisterUrl(getBaseUrl('/register'));
    setLoginUrl(getBaseUrl('/login'));
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-900">
      <div className="max-w-md text-center p-8">
        <div className="w-16 h-16 mx-auto mb-6 bg-red-500/10 rounded-full flex items-center justify-center">
          <svg
            className="w-8 h-8 text-red-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
            />
          </svg>
        </div>
        <h1 className="text-2xl font-bold text-white mb-4">Organization Not Found</h1>
        <p className="text-slate-400 mb-8">{error}</p>
        <div className="space-y-3">
          <a
            href={registerUrl}
            className="block w-full px-4 py-3 bg-purple-600 hover:bg-purple-500 text-white font-medium rounded-lg transition-colors"
          >
            Create New Organization
          </a>
          <a
            href={loginUrl}
            className="block w-full px-4 py-3 bg-slate-800 hover:bg-slate-700 text-white font-medium rounded-lg transition-colors"
          >
            Sign In to Existing Account
          </a>
        </div>
      </div>
    </div>
  );
}
