import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { Providers } from '@/components/providers';
import { ConditionalLayout } from '@/components/layout/ConditionalLayout';
import { ToastProvider } from '@/components/ui';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'SALIS KYB - Verification Orchestration Platform',
  description: 'Build, automate, and scale KYB and KYC verification workflows for Saudi Arabia. Visual workflow builder, BYOK encryption, multi-tenant isolation.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className={inter.className}>
        <Providers>
          <ToastProvider>
            <ConditionalLayout>
              {children}
            </ConditionalLayout>
          </ToastProvider>
        </Providers>
      </body>
    </html>
  );
}
