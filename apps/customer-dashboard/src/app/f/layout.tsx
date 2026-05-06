import type { Metadata } from 'next';
import '../globals.css';

export const metadata: Metadata = {
  title: 'Salis Form',
  description: 'Secure verification form powered by Salis Platform',
};

/**
 * Public Form Layout
 *
 * Minimal layout for public forms - no sidebar, no authentication required.
 * Inherits global styles but provides a clean, focused form experience.
 */
export default function PublicFormLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-slate-900">
      {children}
    </div>
  );
}
