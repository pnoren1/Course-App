/**
 * Learning plan types — תכנית למידה קבוצתית
 *
 * A plan belongs to exactly one group. It contains ordered periods
 * ("מפגשים"), each with a date range and a free selection of lessons
 * and assignments (crossing unit boundaries). A period only defines a
 * submission deadline for its assignments; course content stays open.
 */

/** Raw period item row: exactly one of lesson_id / assignment_id is set. */
export interface LearningPlanPeriodItemRow {
  id: string;
  period_id: string;
  lesson_id: string | null;
  assignment_id: number | null;
}

/** Raw period row as stored in `learning_plan_periods`. */
export interface LearningPlanPeriodRow {
  id: string;
  plan_id: string;
  title: string;
  order_index: number;
  starts_on: string; // YYYY-MM-DD
  ends_on: string; // YYYY-MM-DD
  late_penalty_percent: number | null;
}

/** Raw plan row as stored in `learning_plans`. */
export interface LearningPlanRow {
  id: string;
  group_id: string;
  late_penalty_percent: number;
}

/** A full plan as loaded for a group (plan + periods + items). */
export interface LearningPlan {
  id: string;
  groupId: string;
  latePenaltyPercent: number;
  periods: LearningPlanPeriod[];
}

export interface LearningPlanPeriod {
  id: string;
  title: string;
  orderIndex: number;
  startsOn: string; // YYYY-MM-DD
  endsOn: string; // YYYY-MM-DD (inclusive — deadline is end of this day)
  latePenaltyPercent: number | null;
  lessonIds: string[];
  assignmentIds: number[];
}

/**
 * Plan shape used for saving a whole plan through the admin API.
 * Periods are replaced wholesale on save.
 */
export interface LearningPlanSavePayload {
  groupId: string;
  courseDeadline?: string | null;
  latePenaltyPercent: number;
  periods: {
    title: string;
    startsOn: string;
    endsOn: string;
    latePenaltyPercent?: number | null;
    lessonIds: string[];
    assignmentIds: number[];
  }[];
}

/**
 * Effective per-entity view of a plan, ready for UI consumption.
 * Penalties resolve as: period override → plan default.
 */
export interface EffectiveLearningPlan {
  plan: LearningPlan;
  /** assignmentId → effective deadline (ISO, end of the period's last day) */
  assignmentDeadlines: Record<number, string>;
  /** assignmentId → effective late penalty percent (0–100) */
  assignmentPenalties: Record<number, number>;
  /** assignmentId → the period it belongs to (1-based meeting number via orderIndex) */
  periodByAssignmentId: Record<number, LearningPlanPeriod>;
  /** lessonId → the period it belongs to */
  periodByLessonId: Record<string, LearningPlanPeriod>;
}

/** Client-facing shape returned by /api/course/learning-plan. */
export type CourseLearningPlanResponse =
  | { hasPlan: false }
  | {
      hasPlan: true;
      plan: LearningPlan;
      courseDeadline: string | null;
      assignmentDeadlines: Record<number, string>;
      assignmentPenalties: Record<number, number>;
      periodByAssignmentId: Record<string, { id: string; title: string; orderIndex: number }>;
      periodByLessonId: Record<string, { id: string; title: string; orderIndex: number }>;
    };
