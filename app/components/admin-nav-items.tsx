import type { ReactNode } from 'react';

/**
 * רשימת ניווטי פאנל הניהול - מקור אחד לתפריט העליון ולקוביות לוח הבקרה.
 * כל הפריטים (פרט ללוח הבקרה עצמו) מוצגים כקוביות בלוח הבקרה; התפריט העליון מציג רק חלק מהם (TOP_NAV_ORDER ב-AdminNavigation).
 */

export type AdminNavSection = 'daily' | 'tracking' | 'content' | 'communication';

export interface AdminNavItem {
  id: string;
  name: string;
  href: string;
  icon: ReactNode;
  description: string;
  orgAdminDescription?: string; // תיאור מיוחד למנהלי ארגון
  adminOnly?: boolean; // זמין רק למנהלי מערכת
  section?: AdminNavSection;
  /** מחלקות צבע לקובייה בלוח הבקרה (מחרוזות מלאות כדי ש-Tailwind יזהה אותן) */
  color: { bg: string; text: string; hoverBorder: string };
}

export const ADMIN_NAV_SECTIONS: { id: AdminNavSection; title: string }[] = [
  { id: 'daily', title: 'ניהול שוטף' },
  { id: 'tracking', title: 'מעקב ובקרה' },
  { id: 'content', title: 'תוכן הקורס' },
  { id: 'communication', title: 'תקשורת ומשובים' },
];

const svg = (...paths: string[]) => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    {paths.map((d, i) => (
      <path key={i} strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={d} />
    ))}
  </svg>
);

export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  {
    id: 'dashboard',
    name: 'לוח בקרה',
    href: '/admin',
    description: 'סקירה כללית של המערכת',
    color: { bg: 'bg-blue-100', text: 'text-blue-600', hoverBorder: 'hover:border-blue-300' },
    icon: svg(
      'M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2H5a2 2 0 00-2-2z',
      'M8 5a2 2 0 012-2h4a2 2 0 012 2v0a2 2 0 01-2 2H10a2 2 0 01-2-2v0z'
    ),
  },
  {
    id: 'users',
    name: 'ניהול משתמשים',
    href: '/admin/users',
    description: 'הוספה, עריכה וניהול משתמשים ותפקידים',
    orgAdminDescription: 'רק מנהלי מערכת יכולים לנהל משתמשים',
    adminOnly: true,
    section: 'daily',
    color: { bg: 'bg-blue-100', text: 'text-blue-600', hoverBorder: 'hover:border-blue-300' },
    icon: svg(
      'M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197m13.5-9a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z'
    ),
  },
  {
    id: 'groups',
    name: 'ארגונים וקבוצות',
    href: '/admin/groups',
    description: 'יצירה וניהול ארגונים וקבוצות',
    orgAdminDescription: 'רק מנהלי מערכת יכולים לנהל ארגונים וקבוצות',
    adminOnly: true,
    section: 'daily',
    color: { bg: 'bg-indigo-100', text: 'text-indigo-600', hoverBorder: 'hover:border-indigo-300' },
    icon: svg(
      'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z'
    ),
  },
  {
    id: 'learning-plans',
    name: 'תכניות למידה',
    href: '/admin/learning-plans',
    description: 'פרקי זמן, דד־ליינים ועונש איחור לכל קבוצה',
    orgAdminDescription: 'תכניות הלמידה של קבוצות הארגון',
    section: 'daily',
    color: { bg: 'bg-sky-100', text: 'text-sky-600', hoverBorder: 'hover:border-sky-300' },
    icon: svg('M8 7V3m8 4V3m-9 8h10M6 21h12a2 2 0 002-2V7a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z'),
  },
  {
    id: 'submissions',
    name: 'הגשות',
    href: '/admin/submissions',
    description: 'צפייה, בדיקה ומתן משוב להגשות המטלות',
    section: 'tracking',
    color: { bg: 'bg-orange-100', text: 'text-orange-600', hoverBorder: 'hover:border-orange-300' },
    icon: svg(
      'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
      'M15 12a3 3 0 11-6 0 3 3 0 016 0z'
    ),
  },
  {
    id: 'student-progress',
    name: 'התקדמות תלמידים',
    href: '/admin/student-progress',
    description: 'מעקב אחר סטטוס הגשות וצפייה בשיעורים',
    orgAdminDescription: 'מעקב אחר התקדמות תלמידי הארגון',
    section: 'tracking',
    color: { bg: 'bg-teal-100', text: 'text-teal-600', hoverBorder: 'hover:border-teal-300' },
    icon: svg(
      'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z'
    ),
  },
  {
    id: 'reports',
    name: 'דוחות',
    href: '/admin/reports',
    description: 'תמונת מצב לפי קבוצה והפקת דוח ציונים',
    orgAdminDescription: 'תמונת מצב של תלמידי הארגון והפקת דוח ציונים',
    section: 'tracking',
    color: { bg: 'bg-cyan-100', text: 'text-cyan-600', hoverBorder: 'hover:border-cyan-300' },
    icon: svg(
      'M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z'
    ),
  },
  {
    id: 'units',
    name: 'יחידות',
    href: '/admin/units',
    description: 'ניהול יחידות הקורס וסדרן',
    orgAdminDescription: 'רק מנהלי מערכת יכולים לנהל יחידות',
    adminOnly: true,
    section: 'content',
    color: { bg: 'bg-purple-100', text: 'text-purple-600', hoverBorder: 'hover:border-purple-300' },
    icon: svg(
      'M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10'
    ),
  },
  {
    id: 'lessons',
    name: 'שיעורים',
    href: '/admin/lessons',
    description: 'שיעורי וידאו ושיעורי קריאה בכל יחידה',
    orgAdminDescription: 'רק מנהלי מערכת יכולים לנהל שיעורים',
    adminOnly: true,
    section: 'content',
    color: { bg: 'bg-emerald-100', text: 'text-emerald-600', hoverBorder: 'hover:border-emerald-300' },
    icon: svg(
      'M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.746 0 3.332.477 4.5 1.253v13C19.832 18.477 18.246 18 16.5 18c-1.746 0-3.332.477-4.5 1.253'
    ),
  },
  {
    id: 'assignments',
    name: 'מטלות',
    href: '/admin/assignments',
    description: 'יצירה ועריכה של מטלות ליחידות הקורס',
    orgAdminDescription: 'רק מנהלי מערכת יכולים לנהל מטלות',
    adminOnly: true,
    section: 'content',
    color: { bg: 'bg-green-100', text: 'text-green-600', hoverBorder: 'hover:border-green-300' },
    icon: svg(
      'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4'
    ),
  },
  {
    id: 'feedback',
    name: 'משובים',
    href: '/admin/feedback',
    description: 'צפייה במשובים מהתלמידות',
    orgAdminDescription: 'רק מנהלי מערכת יכולים לצפות במשובים',
    adminOnly: true,
    section: 'communication',
    color: { bg: 'bg-pink-100', text: 'text-pink-600', hoverBorder: 'hover:border-pink-300' },
    icon: svg('M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z'),
  },
  {
    id: 'send-email',
    name: 'שליחת מיילים',
    href: '/admin/send-email',
    description: 'שליחת מיילים למשתמשים ולקבוצות',
    orgAdminDescription: 'רק מנהלי מערכת יכולים לשלוח מיילים',
    adminOnly: true,
    section: 'communication',
    color: { bg: 'bg-amber-100', text: 'text-amber-600', hoverBorder: 'hover:border-amber-300' },
    icon: svg(
      'M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z'
    ),
  },
];

export const isAdminNavItemDisabled = (item: AdminNavItem, role: string | null | undefined) =>
  !!item.adminOnly && role === 'org_admin';

export const getAdminNavItemDescription = (item: AdminNavItem, role: string | null | undefined) =>
  role === 'org_admin' && item.orgAdminDescription ? item.orgAdminDescription : item.description;
