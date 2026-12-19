'use client';

import { useMemo, useState } from 'react';
import { formatDualDate } from '@/lib/utils/date-utils';
import { toDayKey } from '@/lib/utils/plan-deadline';
import { SubmissionStatus } from '@/lib/types/submission-status';

export interface PlanPeriodView {
  id: string;
  title: string;
  orderIndex: number;
  startsOn: string;
  endsOn: string;
  lessonIds: string[];
  assignmentIds: number[];
}

export interface PlanSubmissionView {
  status: string;
  is_late?: boolean | null;
}

interface LearningPlanPanelProps {
  periods: PlanPeriodView[];
  lessonTitleById: Record<string, string>;
  assignmentTitleById: Record<number, string>;
  courseDeadlineIso?: string | null;
  watchedLessonIds?: Set<string>;
  submissionByAssignmentId?: Record<number, PlanSubmissionView | undefined>;
  now?: Date;
}

function rangeLabel(startsOn: string, endsOn: string): string {
  const start = formatDualDate(startsOn);
  const end = formatDualDate(endsOn);
  if (startsOn === endsOn) {
    return `${start.hebrew} (${start.gregorian})`;
  }
  return `${start.hebrew} – ${end.hebrew} (${start.gregorian} עד ${end.gregorian})`;
}

function assignmentStatusLabel(submission: PlanSubmissionView | undefined): { label: string; className: string } {
  if (!submission) {
    return { label: 'טרם הוגשה', className: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
  if (submission.status === SubmissionStatus.APPROVED) {
    return { label: 'אושרה', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  if (submission.status === SubmissionStatus.NEEDS_REVISION) {
    return { label: 'דורשת תיקון', className: 'bg-yellow-50 text-yellow-700 border-yellow-200' };
  }
  if (submission.is_late) {
    return { label: 'הוגשה באיחור', className: 'bg-red-50 text-red-700 border-red-200' };
  }
  return { label: 'הוגשה', className: 'bg-blue-50 text-blue-700 border-blue-200' };
}

/**
 * Learning-plan panel for the course page.
 * Shows the current meeting with its progress and an expandable list of all
 * meetings in the plan's table structure. Deliberately shows NO grades —
 * a grade is revealed only on the assignment card after approval.
 */
export default function LearningPlanPanel({
  periods,
  lessonTitleById,
  assignmentTitleById,
  courseDeadlineIso,
  watchedLessonIds,
  submissionByAssignmentId = {},
  now
}: LearningPlanPanelProps) {
  const [expanded, setExpanded] = useState(false);

  const todayKey = useMemo(() => toDayKey(now ?? new Date()), [now]);

  const current = useMemo(
    () => periods.find((p) => p.startsOn <= todayKey && todayKey <= p.endsOn) ?? null,
    [periods, todayKey]
  );

  const upcoming = useMemo(
    () =>
      [...periods]
        .filter((p) => p.startsOn > todayKey)
        .sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0] ?? null,
    [periods, todayKey]
  );

  if (!periods || periods.length === 0) return null;

  const sorted = [...periods].sort((a, b) => a.orderIndex - b.orderIndex);

  const currentLessonsWatched = current
    ? current.lessonIds.filter((id) => watchedLessonIds?.has(id)).length
    : 0;
  const currentLessonTotal = current ? current.lessonIds.length : 0;

  return (
    <section className="mb-6 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden" aria-label="תכנית הלמידה">
      <div className="bg-gradient-to-l from-indigo-50 to-white px-5 py-4 border-b border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-indigo-600 text-white">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7V3m8 4V3m-9 8h10M6 21h12a2 2 0 002-2V7a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900">תכנית הלמידה של הקבוצה</h2>
              <p className="text-xs text-slate-500">
                {current
                  ? `מפגש נוכחי: ${current.orderIndex} — ${current.title}`
                  : upcoming
                    ? `המפגש הקרוב: ${upcoming.orderIndex} — ${upcoming.title}`
                    : 'כל המפגשים הסתיימו'}
              </p>
            </div>
          </div>
          <button
            onClick={() => setExpanded((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium"
            aria-expanded={expanded}
          >
            {expanded ? 'סגירת התכנית' : 'הצגת כל המפגשים'}
          </button>
        </div>
      </div>

      <div className="px-5 py-4">
        {current && (
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 px-4 py-3">
            <p className="text-sm font-medium text-slate-800 mb-1">
              מפגש {current.orderIndex}: {current.title}
            </p>
            <p className="text-xs text-slate-500 mb-2">{rangeLabel(current.startsOn, current.endsOn)}</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <span>
                שיעורים שנצפו במפגש: <span className="font-semibold tabular-nums">{currentLessonsWatched}/{currentLessonTotal}</span>
              </span>
              {current.assignmentIds.map((assignmentId) => {
                const submission = submissionByAssignmentId[assignmentId];
                const status = assignmentStatusLabel(submission);
                return (
                  <span key={assignmentId} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium ${status.className}`}>
                    {assignmentTitleById[assignmentId] ?? `מטלה ${assignmentId}`}
                    {' · '}
                    {status.label}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {courseDeadlineIso && (
          <p className="mt-3 text-xs text-slate-500">
            מועד אחרון להגשת מטלות בקורס: {formatDualDate(courseDeadlineIso).hebrew} ({formatDualDate(courseDeadlineIso).gregorian})
          </p>
        )}

        {expanded && (
          <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs">
                <tr>
                  <th className="px-3 py-2 text-center">מפגש</th>
                  <th className="px-3 py-2 text-right">נושא ותוכן</th>
                  <th className="px-3 py-2 text-right">מטלה</th>
                  <th className="px-3 py-2 text-right">טווח תאריכים</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sorted.map((period) => (
                  <tr key={period.id} className={current && current.id === period.id ? 'bg-indigo-50/60' : ''}>
                    <td className="px-3 py-2 text-center font-semibold tabular-nums">{period.orderIndex}</td>
                    <td className="px-3 py-2">
                      <p className="font-medium text-slate-800">{period.title}</p>
                      <ul className="mt-1 space-y-0.5 text-xs text-slate-500 list-disc pr-4">
                        {period.lessonIds.map((lessonId) => (
                          <li key={lessonId}>
                            {lessonTitleById[lessonId] ?? `שיעור ${lessonId}`}
                            {watchedLessonIds?.has(lessonId) ? ' ✓' : ''}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {period.assignmentIds.length === 0 ? (
                        <span className="text-slate-400">אין מטלה</span>
                      ) : (
                        period.assignmentIds.map((assignmentId) => {
                          const submission = submissionByAssignmentId[assignmentId];
                          const status = assignmentStatusLabel(submission);
                          return (
                            <span key={assignmentId} className="block mb-1">
                              <span className="text-slate-700">{assignmentTitleById[assignmentId] ?? `מטלה ${assignmentId}`}</span>
                              <span className={`mr-2 inline-flex px-1.5 py-0.5 rounded border text-[11px] ${status.className}`}>{status.label}</span>
                            </span>
                          );
                        })
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-600 whitespace-nowrap">{rangeLabel(period.startsOn, period.endsOn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
