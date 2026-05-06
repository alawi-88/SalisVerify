'use client';

import { useState, useEffect } from 'react';

function getExampleSubdomain(): string {
  if (typeof window === 'undefined') return 'your-company.salisverify.com';
  const hostname = window.location.hostname;
  const port = window.location.port ? `:${window.location.port}` : '';
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    return `your-company.localhost${port}`;
  }
  const parts = hostname.split('.');
  const baseDomain = parts.length >= 2 ? parts.slice(-2).join('.') : hostname;
  return `your-company.${baseDomain}`;
}

function getRegisterUrl(): string {
  if (typeof window === 'undefined') return '/register';
  const hostname = window.location.hostname;
  const port = window.location.port ? `:${window.location.port}` : '';
  const protocol = window.location.protocol;
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    return `${protocol}//localhost${port}/register`;
  }
  const parts = hostname.split('.');
  const baseDomain = parts.length >= 2 ? parts.slice(-2).join('.') : hostname;
  return `${protocol}//${baseDomain}/register`;
}

export function SubdomainRequired() {
  const [exampleUrl, setExampleUrl] = useState('your-company.salisverify.com');
  const [registerUrl, setRegisterUrl] = useState('/register');

  useEffect(() => {
    setExampleUrl(getExampleSubdomain());
    setRegisterUrl(getRegisterUrl());
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-900">
      <div className="max-w-md text-center p-8">
        <div className="w-16 h-16 mx-auto mb-6 bg-amber-500/10 rounded-full flex items-center justify-center">
          <svg
            className="w-8 h-8 text-amber-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
        </div>
        <h1 className="text-2xl font-bold text-white mb-4">Organization Required</h1>
        <p className="text-slate-400 mb-6">
          To sign in, please access your organization's specific URL.
        </p>
        <p className="text-slate-500 text-sm mb-8">
          Your organization URL looks like: <br />
          <code className="text-purple-400 bg-slate-800 px-2 py-1 rounded mt-2 inline-block">
            {exampleUrl}
          </code>
        </p>
        <div className="space-y-3">
          <a
            href={registerUrl}
            className="block w-full px-4 py-3 bg-purple-600 hover:bg-purple-500 text-white font-medium rounded-lg transition-colors"
          >
            Create New Organization
          </a>
          <p className="text-slate-500 text-sm">
            Already have an account? Use your organization's URL to sign in.
          </p>
        </div>
      </div>
    </div>
  );
}
