"use client";

import AdminLayout from '@/app/components/AdminLayout';
import AdminLearningPlanManager from '@/app/components/AdminLearningPlanManager';

export default function LearningPlansPage() {
  return (
    <AdminLayout
      title="תכניות למידה"
      description="הגדרת פרקי זמן, מועדי הגשה ועונש איחור לכל קבוצה"
      icon={
        <svg className="w-5 h-5 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7V3m8 4V3m-9 8h10M6 21h12a2 2 0 002-2V7a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      }
    >
      <AdminLearningPlanManager />
    </AdminLayout>
  );
}
