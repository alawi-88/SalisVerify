import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'SALIS KYB - Authentication',
  description: 'Sign in to your SALIS account',
};

/**
 * Auth Layout
 *
 * Minimal layout for authentication pages - no sidebar, centered content.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}
