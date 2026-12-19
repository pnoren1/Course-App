"use client";

import Link from 'next/link';
import { SubmissionStatus } from '@/lib/types/submission-status';
import { useState, useEffect } from 'react';
import AdminLayout from '@/app/components/AdminLayout';
import SessionTimeoutProvider from '@/app/components/SessionTimeoutProvider';
import { rlsSupabase } from '@/lib/supabase';
import { useUserRole } from '@/lib/hooks/useUserRole';
import {
  ADMIN_NAV_ITEMS,
  ADMIN_NAV_SECTIONS,
  isAdminNavItemDisabled,
  getAdminNavItemDescription,
} from '@/app/components/admin-nav-items';

interface Stats {
  totalUsers: number;
  pendingSubmissions: number;
}

export default function AdminPage() {
  const { role } = useUserRole();
  const [stats, setStats] = useState<Stats>({
    totalUsers: 0,
    pendingSubmissions: 0
  });
  const [loadingStats, setLoadingStats] = useState(true);

  useEffect(() => {
    loadStats();
  }, []);

  const loadStats = async () => {
    try {
      // Load users count
      const { count: usersCount } = await rlsSupabase.raw
        .from('user_profile')
        .select('*', { count: 'exact', head: true });

      // Load pending submissions count (submitted status)
      const { count: pendingCount } = await rlsSupabase.raw
        .from('assignment_submissions')
        .select('*', { count: 'exact', head: true })
        .eq('status', SubmissionStatus.SUBMITTED);

      setStats({
        totalUsers: usersCount || 0,
        pendingSubmissions: pendingCount || 0
      });
    } catch (error) {
      console.error('Error loading stats:', error);
    } finally {
      setLoadingStats(false);
    }
  };

  return (
    <SessionTimeoutProvider>
      <AdminLayout 
        title="לוח בקרה" 
        description="סקירה כללית של המערכת"
        icon={
          <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2H5a2 2 0 00-2-2z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 5a2 2 0 012-2h4a2 2 0 012 2v0a2 2 0 01-2 2H10a2 2 0 01-2-2v0z" />
          </svg>
        }
      >
      <div className="space-y-4">
        {/* שורת מידע קומפקטית */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600">
          <span>
            משתמשים רשומים:{' '}
            <span className="font-semibold text-slate-900">{loadingStats ? '…' : stats.totalUsers}</span>
          </span>
          <Link
            href={`/admin/submissions?status=${SubmissionStatus.SUBMITTED}`}
            className="inline-flex items-center gap-1 text-orange-700 hover:text-orange-800 hover:underline"
          >
            הגשות ממתינות:{' '}
            <span className="font-semibold">{loadingStats ? '…' : stats.pendingSubmissions}</span>
            <span aria-hidden="true">←</span>
          </Link>
          {role === 'org_admin' && (
            <span className="text-xs text-slate-500">
              כמנהל ארגון ניתן לצפות בהגשות ובהתקדמות תלמידי הארגון. ניהול תוכן, משתמשים וארגונים זמין למנהלי מערכת בלבד.
            </span>
          )}
        </div>

        {/* כל אפשרויות הניהול - עמודה לכל קטגוריה */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {ADMIN_NAV_SECTIONS.map((section) => {
            const items = ADMIN_NAV_ITEMS.filter((item) => item.section === section.id);
            if (items.length === 0) return null;
            return (
              <section key={section.id} className="space-y-2">
                <h2 className="text-xs font-semibold text-slate-500">{section.title}</h2>
                {items.map((item) => {
                  const disabled = isAdminNavItemDisabled(item, role);
                  const description = getAdminNavItemDescription(item, role);
                  const content = (
                    <div className="flex items-center gap-3">
                      <div
                        className={`inline-flex shrink-0 items-center justify-center w-9 h-9 rounded-lg ${
                          disabled ? 'bg-slate-100 text-slate-400' : `${item.color.bg} ${item.color.text}`
                        }`}
                      >
                        {item.icon}
                      </div>
                      <div className="min-w-0">
                        <h3 className={`text-sm font-semibold ${disabled ? 'text-slate-400' : 'text-slate-900'}`}>
                          {item.name}
                        </h3>
                        <p className="text-xs text-slate-500 truncate">{description}</p>
                      </div>
                    </div>
                  );
                  return disabled ? (
                    <div
                      key={item.id}
                      aria-disabled="true"
                      title={description}
                      className="bg-slate-50 rounded-lg border border-slate-200 p-3 cursor-not-allowed"
                    >
                      {content}
                    </div>
                  ) : (
                    <Link
                      key={item.id}
                      href={item.href}
                      title={description}
                      className={`block bg-white rounded-lg border border-slate-200 p-3 transition-all hover:shadow-sm ${item.color.hoverBorder} focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}
                    >
                      {content}
                    </Link>
                  );
                })}
              </section>
            );
          })}
        </div>
      </div>
    </AdminLayout>
    </SessionTimeoutProvider>
  );
}