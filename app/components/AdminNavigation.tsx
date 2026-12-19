"use client";

import { useRouter, usePathname } from 'next/navigation';
import { useState } from 'react';
import { useUserRole } from '@/lib/hooks/useUserRole';
import {
  ADMIN_NAV_ITEMS,
  type AdminNavItem,
  isAdminNavItemDisabled,
  getAdminNavItemDescription,
} from '@/app/components/admin-nav-items';

// סדר הניווטים בתפריט העליון - רק השימושיים ביותר. כל השאר נגישים מקוביות לוח הבקרה.
const TOP_NAV_ORDER = ['dashboard', 'users', 'student-progress', 'submissions', 'reports', 'learning-plans'];

const navigationItems: AdminNavItem[] = TOP_NAV_ORDER
  .map((id) => ADMIN_NAV_ITEMS.find((item) => item.id === id))
  .filter((item): item is AdminNavItem => !!item);

interface AdminNavigationProps {
  className?: string;
}

export default function AdminNavigation({ className = '' }: AdminNavigationProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { role } = useUserRole();

  const isActive = (href: string) => {
    if (href === '/admin') {
      return pathname === '/admin';
    }
    return pathname.startsWith(href);
  };

  const shouldDisableItem = (item: AdminNavItem) => isAdminNavItemDisabled(item, role);
  const getItemDescription = (item: AdminNavItem) => getAdminNavItemDescription(item, role);

  return (
    <>
      {/* Desktop Navigation */}
      <nav className={`hidden lg:block bg-white border-b border-slate-200 ${className}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-2">
              {navigationItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    if (!shouldDisableItem(item)) {
                      router.push(item.href);
                    }
                  }}
                  disabled={shouldDisableItem(item)}
                  className={`
                    relative inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200
                    ${isActive(item.href)
                      ? 'bg-blue-50 text-blue-700 border border-blue-200'
                      : shouldDisableItem(item)
                      ? 'text-slate-400 cursor-not-allowed'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                    }
                  `}
                >
                  <span className={isActive(item.href) ? 'text-blue-600' : ''}>{item.icon}</span>
                  <span>{item.name}</span>
                  {isActive(item.href) && (
                    <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 rounded-full" />
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      </nav>

      {/* Mobile Navigation */}
      <div className="lg:hidden">
        {/* Mobile Menu Button */}
        <div className="bg-white border-b border-slate-200 px-4 py-3">
          <button
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="inline-flex items-center gap-2 px-3 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 rounded-lg text-sm font-medium transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
            תפריט ניהול
          </button>
        </div>

        {/* Mobile Menu Overlay */}
        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="fixed inset-0 bg-black bg-opacity-25" onClick={() => setIsMobileMenuOpen(false)} />
            <div className="fixed top-0 right-0 bottom-0 w-80 bg-white shadow-xl">
              <div className="flex items-center justify-between p-4 border-b border-slate-200">
                <h2 className="text-lg font-semibold text-slate-900">תפריט ניהול</h2>
                <button
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="p-2 text-slate-400 hover:text-slate-600"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <div className="p-4 space-y-2">
                {navigationItems.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      if (!shouldDisableItem(item)) {
                        router.push(item.href);
                        setIsMobileMenuOpen(false);
                      }
                    }}
                    disabled={shouldDisableItem(item)}
                    className={`
                      w-full flex items-center gap-3 px-3 py-3 rounded-lg text-sm transition-all duration-200
                      ${isActive(item.href)
                        ? 'bg-blue-50 text-blue-700 border border-blue-200'
                        : shouldDisableItem(item)
                        ? 'text-slate-400 cursor-not-allowed'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                      }
                    `}
                  >
                    <span className={isActive(item.href) ? 'text-blue-600' : ''}>{item.icon}</span>
                    <div className="flex-1 text-right">
                      <div className="font-medium">{item.name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">{getItemDescription(item)}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}