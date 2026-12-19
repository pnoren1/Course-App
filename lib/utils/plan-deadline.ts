/**
 * Pure deadline / late-submission logic for group learning plans.
 *
 * Semantics (confirmed with the product owner):
 * - A period's `ends_on` date is the submission deadline, inclusive:
 *   submitting at any hour on that day counts as ON TIME.
 * - All days are Israel calendar days (Asia/Jerusalem), regardless of the
 *   machine's time zone. The authoritative late flag is set by a DB trigger
 *   (supabase/migrations/server_side_late_submission.sql) using the DB clock.
 * - A submission on any later day is LATE and receives a reduced grade
 *   (100 * (1 - penalty/100)) once approved.
 * - An assignment that belongs to no period has no deadline and no penalty.
 * - Periods may overlap date ranges; each lesson/assignment belongs to at
 *   most one period per plan.
 */

import type { LearningPlan, LearningPlanPeriod } from '@/lib/types/learning-plan';
import { israelDayKey, israelEndOfDay, dayKeyDiff } from './israel-time';

/**
 * Israel calendar day key (YYYY-MM-DD) for a Date or ISO string.
 * Always Israel time, whatever the time zone of the machine running the code.
 */
export function toDayKey(value: Date | string): string {
  return israelDayKey(value);
}

/**
 * Deadline timestamp for a period: end of its last day in Israel
 * (23:59:59.999 Asia/Jerusalem), independent of the server's time zone.
 */
export function periodDeadline(period: LearningPlanPeriod): Date {
  return israelEndOfDay(period.endsOn);
}

/** Find the period of the plan that contains the given assignment, if any. */
export function resolveAssignmentPeriod(
  plan: LearningPlan | null | undefined,
  assignmentId: number
): LearningPlanPeriod | null {
  if (!plan) return null;
  return plan.periods.find((p) => p.assignmentIds.includes(assignmentId)) ?? null;
}

/** Find the period of the plan that contains the given lesson, if any. */
export function resolveLessonPeriod(
  plan: LearningPlan | null | undefined,
  lessonId: string | number
): LearningPlanPeriod | null {
  if (!plan) return null;
  const id = String(lessonId);
  return plan.periods.find((p) => p.lessonIds.includes(id)) ?? null;
}

/** ISO deadline (end of day) for an assignment, or null when it has no period. */
export function getAssignmentDeadline(
  plan: LearningPlan | null | undefined,
  assignmentId: number
): string | null {
  const period = resolveAssignmentPeriod(plan, assignmentId);
  return period ? periodDeadline(period).toISOString() : null;
}

/**
 * Late check — the deadline day itself (any hour) is still on time.
 * An assignment without a period is never late.
 */
export function isLateSubmission(
  submittedAt: Date | string,
  plan: LearningPlan | null | undefined,
  assignmentId: number
): boolean {
  const period = resolveAssignmentPeriod(plan, assignmentId);
  if (!period) return false;
  return toDayKey(submittedAt) > period.endsOn;
}

/** Effective penalty for an assignment: period override → plan default → 0. */
export function getEffectivePenalty(
  plan: LearningPlan | null | undefined,
  assignmentId: number
): number {
  const period = resolveAssignmentPeriod(plan, assignmentId);
  if (!plan || !period) return 0;
  const raw = period.latePenaltyPercent ?? plan.latePenaltyPercent ?? 0;
  return clampPercent(raw);
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

/**
 * Assignment grade: 100 when submitted on time; reduced by the penalty
 * percentage when submitted late. Late grade = round(100 * (1 - p/100)).
 */
export function computeAssignmentGrade(isLate: boolean, penaltyPercent: number | null | undefined): number {
  if (!isLate) return 100;
  const p = clampPercent(Number(penaltyPercent ?? 0));
  return Math.round(100 * (1 - p / 100));
}

/** Israel calendar days remaining until the deadline day; 0 on that day, negative after it. */
export function getDeadlineDaysRemaining(deadlineIso: string, now: Date = new Date()): number {
  return dayKeyDiff(israelDayKey(now), israelDayKey(deadlineIso));
}

/** Whole hours remaining until the deadline timestamp; negative after it. */
export function getDeadlineHoursRemaining(deadlineIso: string, now: Date = new Date()): number {
  const dl = new Date(deadlineIso);
  return Math.floor((dl.getTime() - now.getTime()) / (1000 * 60 * 60));
}

/** Broken-down time left until the deadline, clamped at zero once it passes. */
export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
}

/** Live countdown breakdown (days / hours / minutes / seconds) for a deadline. */
export function getCountdownParts(deadlineIso: string, now: Date = new Date()): CountdownParts {
  const diffMs = new Date(deadlineIso).getTime() - now.getTime();
  const totalSeconds = Math.max(0, Math.floor(diffMs / 1000));
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    expired: diffMs <= 0
  };
}

/** Zero-padded HH:MM:SS clock text for the sub-day part of a countdown. */
export function formatCountdownClock(parts: CountdownParts): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(parts.hours)}:${pad(parts.minutes)}:${pad(parts.seconds)}`;
}

/**
 * Full Hebrew countdown — every unit down to the second, e.g.
 * "5 ימים, 11 שעות, 59 דקות ו-59 שניות". Units that are zero are omitted,
 * so the deadline day reads "11 שעות, 30 דקות ו-5 שניות".
 */
export function formatCountdownHebrew(parts: CountdownParts): string {
  const segments: string[] = [];
  if (parts.days > 0) segments.push(parts.days === 1 ? 'יום אחד' : `${parts.days} ימים`);
  if (parts.hours > 0) segments.push(parts.hours === 1 ? 'שעה אחת' : `${parts.hours} שעות`);
  if (parts.minutes > 0) segments.push(parts.minutes === 1 ? 'דקה אחת' : `${parts.minutes} דקות`);
  if (parts.seconds > 0) segments.push(parts.seconds === 1 ? 'שנייה אחת' : `${parts.seconds} שניות`);
  if (segments.length === 0) return 'פחות משנייה';
  if (segments.length === 1) return segments[0];
  return `${segments.slice(0, -1).join(', ')} ו-${segments[segments.length - 1]}`;
}

/**
 * Current period of a plan for a given day (the period whose date range
 * contains the day). Overlapping ranges: the first match wins.
 */
export function getCurrentPeriod(
  plan: LearningPlan | null | undefined,
  now: Date | string = new Date()
): LearningPlanPeriod | null {
  if (!plan) return null;
  const day = toDayKey(now);
  return (
    plan.periods.find((p) => p.startsOn <= day && day <= p.endsOn) ?? null
  );
}
