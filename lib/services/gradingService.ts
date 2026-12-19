/**
 * Grading service — ציוני מטלות וציון קורס
 *
 * Rules (confirmed with the product owner):
 * - A submission that is approved grades 100; if it was submitted late
 *   (is_late snapshot), the grade is 100 * (1 - penalty/100).
 * - Admins may override the grade with any value 0–100.
 * - The course grade (course_grades.total_grade) is derived from
 *   ASSIGNMENTS ONLY: the average of assignment grades where a missing or
 *   unapproved submission counts as 0. Lesson viewing percentage is stored
 *   for display purposes and does not affect the total.
 */

import { computeAssignmentGrade } from '@/lib/utils/plan-deadline';
import { SubmissionStatus } from '@/lib/types/submission-status';

export const COURSE_ID = 'aws-course';

const MAX_ASSIGNMENTS = 2000;
const MAX_SUBMISSIONS_PER_USER = 2000;
const MAX_LESSONS = 2000;
const MAX_VIDEO_VIEWS_PER_USER = 10000;

/** Minimal admin-client shape used by this service (server-side only). */
export interface GradingQueryClient {
  // Intentionally loose query-builder chain (see learningPlanService).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from(table: string): any;
}

export interface GradeUpdate {
  submissionId: number;
  status: string;
  grade: number | null;
}

/** Adapt any admin Supabase client to the loose grading-query interface. */
export function asGradingClient(client: unknown): GradingQueryClient {
  return client as GradingQueryClient;
}

// ---------------------------------------------------------------------------
// Approval + grade setting
// ---------------------------------------------------------------------------

export async function approveSubmission(
  admin: GradingQueryClient,
  submissionId: number,
  reviewerId: string,
  overrideGrade?: number | null
): Promise<GradeUpdate> {
  if (
    overrideGrade !== undefined &&
    overrideGrade !== null &&
    (!Number.isFinite(overrideGrade) || overrideGrade < 0 || overrideGrade > 100)
  ) {
    throw new Error('דריסת הציון חייבת להיות מספר בין 0 ל־100');
  }

  const submissionResult = await admin
    .from('assignment_submissions')
    .select('id, user_id, is_late, late_penalty_percent')
    .eq('id', submissionId)
    .limit(1);

  const submission = submissionResult?.data?.[0];
  if (submissionResult?.error || !submission) {
    throw new Error('ההגשה לא נמצאה');
  }

  const grade =
    overrideGrade !== undefined && overrideGrade !== null
      ? Math.round(overrideGrade)
      : computeAssignmentGrade(Boolean(submission.is_late), submission.late_penalty_percent ?? null);

  const updateResult = await admin
    .from('assignment_submissions')
    .update({
      status: SubmissionStatus.APPROVED,
      grade,
      reviewed_at: new Date().toISOString(),
      reviewed_by: reviewerId
    })
    .eq('id', submissionId);

  if (updateResult?.error) {
    throw updateResult.error;
  }

  return {
    submissionId,
    status: SubmissionStatus.APPROVED,
    grade
  };
}

/** Reverting to a non-approved status clears the grade and review fields. */
export async function setSubmissionStatus(
  admin: GradingQueryClient,
  submissionId: number,
  status: string,
  reviewerId: string,
  overrideGrade?: number | null
): Promise<GradeUpdate> {
  if (status === SubmissionStatus.APPROVED) {
    return approveSubmission(admin, submissionId, reviewerId, overrideGrade);
  }

  const updateResult = await admin
    .from('assignment_submissions')
    .update({
      status,
      grade: null,
      reviewed_at: null,
      reviewed_by: null
    })
    .eq('id', submissionId);

  if (updateResult?.error) {
    throw updateResult.error;
  }

  return { submissionId, status, grade: null };
}

// ---------------------------------------------------------------------------
// Course grade recalculation (assignments only)
// ---------------------------------------------------------------------------

export interface CourseGradeSummary {
  totalAssignments: number;
  approvedAssignments: number;
  lessonCompletionPercentage: number;
  assignmentCompletionPercentage: number;
  totalGrade: number;
}

export async function recalculateCourseGrade(
  admin: GradingQueryClient,
  userId: string,
  courseId: string = COURSE_ID
): Promise<CourseGradeSummary> {
  const assignmentsResult = await admin
    .from('assignments')
    .select('id')
    .limit(MAX_ASSIGNMENTS);
  const assignmentIds: number[] = (assignmentsResult?.data ?? []).map((a: { id: number }) => a.id);
  const totalAssignments = assignmentIds.length;

  const submissionsResult = await admin
    .from('assignment_submissions')
    .select('assignment_id, status, grade')
    .eq('user_id', userId)
    .limit(MAX_SUBMISSIONS_PER_USER);
  const submissions = submissionsResult?.data ?? [];

  const lessonsResult = await admin
    .from('lessons')
    .select('id')
    .limit(MAX_LESSONS);
  const totalLessons = (lessonsResult?.data ?? []).length;

  const viewsResult = await admin
    .from('video_views')
    .select('lesson_id')
    .eq('user_id', userId)
    .limit(MAX_VIDEO_VIEWS_PER_USER);
  const watchedLessonIds = new Set<string>(
    ((viewsResult?.data ?? []) as { lesson_id: string }[]).map((v) => String(v.lesson_id))
  );

  // Assignment grade average (missing/unapproved = 0) — assignments only.
  // Legacy rows approved before grades were stored carry grade = null; their
  // effective grade is 100 (on-time history), so they must not silently count
  // as zero in the total.
  const gradeByAssignment = new Map<number, number>();
  const approvedByAssignment = new Set<number>();
  const submissionRows = (submissions ?? []) as {
    assignment_id: number;
    status: string;
    grade: number | string | null;
  }[];
  for (const submission of submissionRows) {
    const isApproved = submission.status === SubmissionStatus.APPROVED;
    const grade = isApproved ? Number(submission.grade ?? 100) : 0;
    const current = gradeByAssignment.get(submission.assignment_id);
    if (current === undefined || grade > current) {
      gradeByAssignment.set(submission.assignment_id, grade);
    }
    if (isApproved) approvedByAssignment.add(submission.assignment_id);
  }

  let sum = 0;
  let approvedCount = 0;
  for (const id of assignmentIds) {
    sum += gradeByAssignment.get(id) ?? 0;
    if (approvedByAssignment.has(id)) approvedCount += 1;
  }

  const totalGrade = totalAssignments > 0 ? Math.round((sum / totalAssignments) * 100) / 100 : 0;
  const lessonCompletionPercentage =
    totalLessons > 0 ? Math.round((watchedLessonIds.size / totalLessons) * 10000) / 100 : 0;

  const upsertResult = await admin
    .from('course_grades')
    .upsert(
      {
        user_id: userId,
        course_id: courseId,
        lesson_completion_percentage: lessonCompletionPercentage,
        assignment_completion_percentage: totalGrade,
        total_grade: totalGrade,
        last_updated: new Date().toISOString()
      },
      { onConflict: 'user_id,course_id' }
    );

  if (upsertResult?.error) {
    throw upsertResult.error;
  }

  return {
    totalAssignments,
    approvedAssignments: approvedCount,
    lessonCompletionPercentage,
    assignmentCompletionPercentage: totalGrade,
    totalGrade
  };
}

/** Approve + recalculate in one call (used by admin API routes). */
export async function approveSubmissionAndRecalc(
  admin: GradingQueryClient,
  submissionId: number,
  reviewerId: string,
  overrideGrade?: number | null
): Promise<{ update: GradeUpdate; summary: CourseGradeSummary }> {
  const submissionResult = await admin
    .from('assignment_submissions')
    .select('user_id')
    .eq('id', submissionId)
    .limit(1);
  const submission = submissionResult?.data?.[0];
  if (submissionResult?.error || !submission) {
    throw new Error('ההגשה לא נמצאה');
  }

  const update = await approveSubmission(admin, submissionId, reviewerId, overrideGrade);
  const summary = await recalculateCourseGrade(admin, submission.user_id);
  return { update, summary };
}
