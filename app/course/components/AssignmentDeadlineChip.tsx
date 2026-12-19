'use client';

import { Fragment, useEffect, useState } from 'react';
import {
  getCountdownParts,
  formatCountdownHebrew,
} from '@/lib/utils/plan-deadline';
import { formatDualDate } from '@/lib/utils/date-utils';

interface AssignmentDeadlineChipProps {
  /** ISO deadline (end of the assignment's period day); null when the assignment has no period */
  deadlineIso: string | null | undefined;
  /** Effective late penalty percent (0–100) */
  penaltyPercent?: number | null;
  /** Group course deadline (final cutoff) shown in the late message */
  courseDeadlineIso?: string | null;
  /** When true (already submitted) the countdown is hidden */
  submitted?: boolean;
  /** Tick source for tests; defaults to a live 1s countdown in the browser */
  now?: Date;
}

/**
 * Countdown / late chip for a single assignment.
 * Visibility rules (confirmed): hidden when ≥7 days remain or when the
 * assignment has no period; orange for 3–7 days; red and pulsing within the
 * last 72 hours. While visible, the remaining time renders as four fixed
 * digit boxes (days / hours / minutes / seconds) ticking live every second —
 * zero-padded tabular digits keep the chip at a constant width so it never
 * shifts the assignment title next to it. The full sentence stays available
 * as the accessible label. After the deadline a red "late" badge explains
 * that submission is still possible until the course deadline with a
 * reduced grade.
 */
export default function AssignmentDeadlineChip({
  deadlineIso,
  penaltyPercent,
  courseDeadlineIso,
  submitted = false,
  now
}: AssignmentDeadlineChipProps) {
  const [currentNow, setCurrentNow] = useState<Date>(now ?? new Date());

  useEffect(() => {
    if (now || submitted || !deadlineIso) return;
    const timer = setInterval(() => setCurrentNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [now, submitted, deadlineIso]);

  if (submitted || !deadlineIso) return null;

  const countdown = getCountdownParts(deadlineIso, currentNow);
  const ariaLabel = `נותרו ${formatCountdownHebrew(countdown)} להגשת המטלה`;
  const days = countdown.days;

  if (countdown.expired) {
    const dual = courseDeadlineIso ? formatDualDate(courseDeadlineIso) : null;
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-100 text-red-800 border border-red-200 text-xs font-semibold animate-pulse">
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        {dual
          ? `איחור — ניתן להגיש עד ${dual.hebrew} בציון מופחת`
          : 'איחור — הגשה מעכשיו תיבדק בציון מופחת'}
        {typeof penaltyPercent === 'number' && penaltyPercent > 0 ? ` (הפחתה של ${penaltyPercent}%)` : ''}
      </span>
    );
  }

  if (days >= 7) return null;

  // Four fixed-width digit boxes, ticking every second. Zero padding +
  // tabular-nums keep the chip exactly as wide at 09 as at 59.
  const units = [
    { value: days, label: 'ימים' },
    { value: countdown.hours, label: 'שעות' },
    { value: countdown.minutes, label: 'דקות' },
    { value: countdown.seconds, label: 'שניות' }
  ];
  const boxClasses =
    days >= 3
      ? 'border-orange-200 bg-white/70 text-orange-800'
      : 'border-red-300 bg-white/80 text-red-700';
  const chipClasses =
    days >= 3
      ? 'bg-orange-50 border-orange-200'
      : 'bg-red-50 border-red-300 animate-pulse';

  return (
    <span
      role="timer"
      aria-label={ariaLabel}
      dir="ltr"
      className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-lg border text-xs tabular-nums ${chipClasses}`}
    >
      {units.map((unit, index) => (
        <Fragment key={unit.label}>
          {index > 0 && <span className="font-bold opacity-40">:</span>}
          <span
            className={`flex flex-col items-center justify-center w-9 py-0.5 rounded border ${boxClasses}`}
          >
            <span className="text-sm font-bold leading-none">
              {String(unit.value).padStart(2, '0')}
            </span>
            <span className="text-[9px] leading-none opacity-70 mt-0.5">{unit.label}</span>
          </span>
        </Fragment>
      ))}
    </span>
  );
}
