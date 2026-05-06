import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import '../globals.css';
import { Providers } from '@/components/providers';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'Salis Apply',
  description: 'Submit your application for verification',
};

/**
 * Public Apply Layout
 *
 * This is a standalone layout for public forms that overrides the main dashboard layout.
 * It doesn't include the sidebar or any authentication requirements.
 */
export default function ApplyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className={inter.className}>
        <Providers>
          <main className="min-h-screen bg-slate-900">
            {children}
          </main>
        </Providers>
      </body>
    </html>
  );
}
