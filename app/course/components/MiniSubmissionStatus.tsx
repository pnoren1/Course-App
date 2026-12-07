'use client';

import { useState, useEffect } from 'react';
import { assignmentService } from '../../../lib/services/assignmentService';

interface MiniSubmissionStatusProps {
  userId: string;
  className?: string;
  onToggleDetails?: () => void;
}

export default function MiniSubmissionStatus({ userId, className = '', onToggleDetails }: MiniSubmissionStatusProps) {
  const [submissionRate, setSubmissionRate] = useState<number>(0);
  const [submittedCount, setSubmittedCount] = useState<number>(0);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchQuickStats = async () => {
      try {
        setLoading(true);
        
        const [submissions, allAssignments] = await Promise.all([
          assignmentService.getSubmissionsByUser(userId),
          assignmentService.getAllAssignments()
        ]);

        const submitted = submissions.length;
        const total = allAssignments.length;
        const rate = total > 0 ? (submitted / total) * 100 : 0;
        
        setSubmissionRate(rate);
        setSubmittedCount(submitted);
        setTotalCount(total);
      } catch (err) {
        console.error('Error fetching quick stats:', err);
        setSubmissionRate(0);
        setSubmittedCount(0);
        setTotalCount(0);
      } finally {
        setLoading(false);
      }
    };

    if (userId) {
      fetchQuickStats();
    }
  }, [userId]);

  if (loading) {
    return (
      <button 
        className={`inline-flex items-center gap-2 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-sm transition-colors ${className}`}
        disabled
      >
        <div className="w-4 h-4 bg-gray-200 rounded animate-pulse"></div>
        <span className="text-gray-400">טוען סטטוס...</span>
      </button>
    );
  }

  // More friendly approach - show neutral colors and focus on progress
  const getDisplayText = () => {
    if (totalCount === 0) return 'אין מטלות';
    // if (submittedCount === 0) return 'התחל הגשות';
    if (submittedCount === totalCount) return 'הושלם!';
    return `${submittedCount}/${totalCount} מטלות`;
  };

  const isComplete = totalCount > 0 && submittedCount === totalCount;
  const percent = Math.round(submissionRate);

  return (
    <button
      onClick={onToggleDetails}
      className={`inline-flex items-center gap-2.5 px-3 py-1.5 bg-white border rounded-lg text-sm font-medium transition-colors hover:bg-slate-50 ${
        isComplete ? 'border-emerald-200 text-emerald-700' : 'border-slate-200 text-slate-700'
      } ${className}`}
      title="לחץ לצפייה בפרטי ההתקדמות"
    >
      {totalCount > 0 && (
        <span className="relative w-14 h-1.5 rounded-full bg-slate-100 overflow-hidden" aria-hidden>
          <span
            className={`absolute inset-y-0 right-0 rounded-full ${isComplete ? 'bg-emerald-500' : 'bg-indigo-500'}`}
            style={{ width: `${percent}%` }}
          />
        </span>
      )}
      <span className="tabular-nums">{getDisplayText()}</span>
      <svg className="w-3 h-3 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
      </svg>
    </button>
  );
}
