'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { clsx } from 'clsx';
import { useAuth } from '@/lib/auth-context';

const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || '0.1.0';

const navigation = [
  { name: 'Dashboard', href: '/', icon: '📊' },
  { name: 'Tenants', href: '/tenants', icon: '🏢' },
  { name: 'Providers', href: '/providers', icon: '🔌' },
  { name: 'Settings', href: '/settings', icon: '⚙️' },
  { name: 'Platform Stats', href: '/stats', icon: '📈' },
  { name: 'Audit Logs', href: '/audit', icon: '📋' },
];

// SALIS Logo Component - 3D Interlocking S ribbon shape
function SalisLogo() {
  return (
    <svg viewBox="0 0 100 100" className="w-10 h-10">
      <defs>
        <linearGradient id="adminDarkFace" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#7c3aed"/>
          <stop offset="100%" stopColor="#6d28d9"/>
        </linearGradient>
        <linearGradient id="adminDarkEdge" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#5b21b6"/>
          <stop offset="100%" stopColor="#4c1d95"/>
        </linearGradient>
        <linearGradient id="adminLightFace" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#a78bfa"/>
          <stop offset="100%" stopColor="#8b5cf6"/>
        </linearGradient>
        <linearGradient id="adminLightEdge" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#7c3aed"/>
          <stop offset="100%" stopColor="#6d28d9"/>
        </linearGradient>
      </defs>
      <path d="M8 50 L8 65 L50 95 L92 95 L92 80 L50 50 Z" fill="url(#adminLightFace)"/>
      <path d="M50 50 L92 80 L92 68 L50 38 Z" fill="url(#adminLightEdge)"/>
      <path d="M92 50 L92 35 L50 5 L8 5 L8 20 L50 50 Z" fill="url(#adminDarkFace)"/>
      <path d="M50 50 L8 20 L8 32 L50 62 Z" fill="url(#adminDarkEdge)"/>
    </svg>
  );
}

export function Sidebar({ isOpen, onClose }: { isOpen?: boolean; onClose?: () => void }) {
  const pathname = usePathname();
  const { user, logout } = useAuth();

  const handleNavClick = () => {
    // Close sidebar on mobile after nav
    if (onClose) onClose();
  };

  const sidebarContent = (
    <div className="w-64 bg-slate-900 border-r border-slate-800/50 flex flex-col h-full">
      {/* Logo */}
      <div className="h-16 flex items-center px-6 border-b border-slate-800/50 gap-3">
        <SalisLogo />
        <div>
          <span className="text-lg font-bold text-slate-100">SALIS</span>
          <p className="text-xs text-slate-500">Admin Console</p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-4 py-4 space-y-1">
        {navigation.map((item) => (
          <Link
            key={item.name}
            href={item.href}
            onClick={handleNavClick}
            className={clsx(
              'sidebar-link',
              pathname === item.href && 'active'
            )}
          >
            <span>{item.icon}</span>
            <span>{item.name}</span>
          </Link>
        ))}
      </nav>

      {/* User Info + Logout */}
      <div className="p-4 border-t border-slate-800/50 space-y-3">
        {user && (
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-purple-600/30 flex items-center justify-center text-sm font-medium text-purple-300">
              {user.name.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-slate-200 truncate">{user.name}</p>
              <p className="text-xs text-slate-500 truncate">{user.email}</p>
            </div>
          </div>
        )}
        <button
          onClick={logout}
          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-400 hover:text-red-400 hover:bg-slate-800/50 rounded-lg transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
          </svg>
          <span>Sign out</span>
        </button>
        <div className="text-xs text-slate-600">
          <p>Salis Platform v{APP_VERSION}</p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar - always visible */}
      <div className="hidden lg:flex">{sidebarContent}</div>

      {/* Mobile sidebar - overlay drawer */}
      {isOpen && (
        <>
          <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={onClose} />
          <div className="fixed inset-y-0 left-0 z-50 lg:hidden">{sidebarContent}</div>
        </>
      )}
    </>
  );
}
