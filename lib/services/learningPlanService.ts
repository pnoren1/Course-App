/**
 * Learning plan service — תכנית למידה קבוצתית
 *
 * Responsibilities:
 *  - Load a group's plan (plan row + periods + items) with bounded queries.
 *  - Build the effective per-entity view (deadlines, penalties, period maps).
 *  - Validate a whole-plan save payload (used by the admin API and tests).
 *
 * The client argument is intentionally generic (SupabaseClient-shaped): the
 * same functions work with the RLS client (student reads) and the admin
 * client (server-side management).
 */

import type {
  LearningPlan,
  LearningPlanPeriod,
  LearningPlanRow,
  LearningPlanPeriodRow,
  LearningPlanPeriodItemRow,
  LearningPlanSavePayload,
  EffectiveLearningPlan,
} from '@/lib/types/learning-plan';
import {
  periodDeadline,
} from '@/lib/utils/plan-deadline';

/** Minimal Supabase-like client shape used by the fetchers below. */
export interface PlanQueryClient {
  // The query-builder chain is intentionally loose so both the RLS client
  // and the admin client fit without depending on their full typings.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from(table: string): any;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00`);
  return !Number.isNaN(d.getTime());
}

function isPercent(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
}

// ---------------------------------------------------------------------------
// Row → domain mapping
// ---------------------------------------------------------------------------

export function buildLearningPlan(
  planRow: LearningPlanRow,
  periodRows: LearningPlanPeriodRow[],
  itemRows: LearningPlanPeriodItemRow[]
): LearningPlan {
  const sortedPeriods = [...periodRows].sort(
    (a, b) => a.order_index - b.order_index || a.starts_on.localeCompare(b.starts_on)
  );

  const periods: LearningPlanPeriod[] = sortedPeriods.map((p) => ({
    id: p.id,
    title: p.title,
    orderIndex: p.order_index,
    startsOn: p.starts_on,
    endsOn: p.ends_on,
    latePenaltyPercent: p.late_penalty_percent,
    lessonIds: [],
    assignmentIds: [],
  }));

  const periodIndex = new Map(periods.map((p, i) => [sortedPeriods[i].id, p]));

  for (const item of itemRows) {
    const period = periodIndex.get(item.period_id);
    if (!period) continue;
    if (item.lesson_id != null) period.lessonIds.push(item.lesson_id);
    if (item.assignment_id != null) period.assignmentIds.push(item.assignment_id);
  }

  return {
    id: planRow.id,
    groupId: planRow.group_id,
    latePenaltyPercent: planRow.late_penalty_percent,
    periods,
  };
}

// ---------------------------------------------------------------------------
// Effective plan
// ---------------------------------------------------------------------------

export function buildEffectivePlan(plan: LearningPlan): EffectiveLearningPlan {
  const assignmentDeadlines: Record<number, string> = {};
  const assignmentPenalties: Record<number, number> = {};
  const periodByAssignmentId: Record<number, LearningPlanPeriod> = {};
  const periodByLessonId: Record<string, LearningPlanPeriod> = {};

  for (const period of plan.periods) {
    const deadlineIso = periodDeadline(period).toISOString();
    const penalty =
      period.latePenaltyPercent ?? plan.latePenaltyPercent ?? 0;

    for (const assignmentId of period.assignmentIds) {
      assignmentDeadlines[assignmentId] = deadlineIso;
      assignmentPenalties[assignmentId] = penalty;
      periodByAssignmentId[assignmentId] = period;
    }
    for (const lessonId of period.lessonIds) {
      periodByLessonId[lessonId] = period;
    }
  }

  return {
    plan,
    assignmentDeadlines,
    assignmentPenalties,
    periodByAssignmentId,
    periodByLessonId,
  };
}

// ---------------------------------------------------------------------------
// Validation (whole-plan save payload)
// ---------------------------------------------------------------------------

export interface PlanValidationResult {
  valid: boolean;
  errors: string[];
}

export function validatePlanPayload(payload: unknown): PlanValidationResult {
  const errors: string[] = [];
  const p = payload as Partial<LearningPlanSavePayload> | null | undefined;

  if (!p || typeof p !== 'object') {
    return { valid: false, errors: ['חסר גוף הבקשה'] };
  }

  if (!p.groupId || typeof p.groupId !== 'string') {
    errors.push('נדרש מזהה קבוצה');
  }

  if (!isPercent(p.latePenaltyPercent as number)) {
    errors.push('אחוז עונש האיחור חייב להיות מספר בין 0 ל־100');
  }

  if (p.courseDeadline !== undefined && p.courseDeadline !== null) {
    if (typeof p.courseDeadline !== 'string' || Number.isNaN(new Date(p.courseDeadline).getTime())) {
      errors.push('מועד הקורס אינו תאריך תקין');
    }
  }

  if (!Array.isArray(p.periods)) {
    errors.push('נדרשת רשימת פרקי זמן');
    return { valid: false, errors };
  }

  const seenLessons = new Set<string>();
  const seenAssignments = new Set<number>();

  p.periods.forEach((period, index) => {
    const label = `פרק ${index + 1}`;

    if (!period || typeof period !== 'object') {
      errors.push(`${label}: נתוני פרק שגויים`);
      return;
    }

    if (!period.title || !String(period.title).trim()) {
      errors.push(`${label}: נדרשת כותרת`);
    }

    if (!isValidDate(period.startsOn) || !isValidDate(period.endsOn)) {
      errors.push(`${label}: תאריכי ההתחלה/סיום חייבים להיות בפורמט YYYY-MM-DD`);
    } else if (period.endsOn < period.startsOn) {
      errors.push(`${label}: תאריך הסיום קודם לתאריך ההתחלה`);
    }

    if (
      period.latePenaltyPercent !== undefined &&
      period.latePenaltyPercent !== null &&
      !isPercent(period.latePenaltyPercent)
    ) {
      errors.push(`${label}: דריסת העונש חייבת להיות בין 0 ל־100`);
    }

    if (!Array.isArray(period.lessonIds) || !Array.isArray(period.assignmentIds)) {
      errors.push(`${label}: רשימות השיעורים והמטלות חייבות להיות מערכים`);
      return;
    }

    for (const lessonId of period.lessonIds) {
      const key = String(lessonId);
      if (seenLessons.has(key)) {
        errors.push(`${label}: השיעור ${key} מופיע יותר מפעם אחת בתכנית`);
      }
      seenLessons.add(key);
    }

    for (const assignmentId of period.assignmentIds) {
      if (seenAssignments.has(assignmentId)) {
        errors.push(`${label}: המטלה ${assignmentId} מופיעה יותר מפעם אחת בתכנית`);
      }
      seenAssignments.add(assignmentId);
    }
  });

  return { valid: errors.length === 0, errors };
}

export interface PlanWriteModel {
  planInsert: { group_id: string; late_penalty_percent: number };
  periodInserts: {
    title: string;
    order_index: number;
    starts_on: string;
    ends_on: string;
    late_penalty_percent: number | null;
  }[];
  /** Items referencing their period by index into periodInserts. */
  itemInserts: { periodIndex: number; lesson_id?: string; assignment_id?: number }[];
}

/** Map a validated save payload to the rows the admin PUT writes. */
export function buildWriteModel(payload: LearningPlanSavePayload): PlanWriteModel {
  const periodInserts = payload.periods.map((period, index) => ({
    title: period.title.trim(),
    order_index: index + 1,
    starts_on: period.startsOn,
    ends_on: period.endsOn,
    late_penalty_percent:
      period.latePenaltyPercent === undefined || period.latePenaltyPercent === null
        ? null
        : period.latePenaltyPercent
  }));

  const itemInserts: PlanWriteModel['itemInserts'] = [];
  payload.periods.forEach((period, periodIndex) => {
    period.lessonIds.forEach((lessonId) => {
      itemInserts.push({ periodIndex, lesson_id: lessonId });
    });
    period.assignmentIds.forEach((assignmentId) => {
      itemInserts.push({ periodIndex, assignment_id: assignmentId });
    });
  });

  return {
    planInsert: {
      group_id: payload.groupId,
      late_penalty_percent: payload.latePenaltyPercent
    },
    periodInserts,
    itemInserts
  };
}

/** Arguments of the `save_learning_plan` DB function (atomic whole-plan save). */
export interface SaveLearningPlanRpcArgs {
  p_group_id: string;
  p_late_penalty_percent: number;
  p_periods: {
    title: string;
    starts_on: string;
    ends_on: string;
    late_penalty_percent: number | null;
    lesson_ids: string[];
    assignment_ids: number[];
  }[];
  p_update_deadline: boolean;
  p_course_deadline: string | null;
}

/** Map a validated save payload to the `save_learning_plan` RPC arguments. */
export function buildSaveRpcArgs(payload: LearningPlanSavePayload): SaveLearningPlanRpcArgs {
  const model = buildWriteModel(payload);
  return {
    p_group_id: model.planInsert.group_id,
    p_late_penalty_percent: model.planInsert.late_penalty_percent,
    p_periods: model.periodInserts.map((period, index) => ({
      title: period.title,
      starts_on: period.starts_on,
      ends_on: period.ends_on,
      late_penalty_percent: period.late_penalty_percent,
      lesson_ids: payload.periods[index].lessonIds.map(String),
      assignment_ids: payload.periods[index].assignmentIds.map(Number)
    })),
    p_update_deadline: payload.courseDeadline !== undefined,
    p_course_deadline: payload.courseDeadline ?? null
  };
}

/** Adapt any Supabase-like client to the loose plan-query interface. */
export function asPlanClient(client: unknown): PlanQueryClient {
  return client as PlanQueryClient;
}

// ---------------------------------------------------------------------------
// Fetchers (bounded queries — respect the 1000-row PostgREST cap)
// ---------------------------------------------------------------------------

const MAX_PLAN_ITEMS = 2000;
const MAX_PLAN_PERIODS = 200;

export async function fetchLearningPlanByGroup(
  client: PlanQueryClient,
  groupId: string
): Promise<LearningPlan | null> {
  const planResult = await client
    .from('learning_plans')
    .select('id, group_id, late_penalty_percent')
    .eq('group_id', groupId)
    .limit(1);

  const planRows: LearningPlanRow[] = planResult?.data ?? [];
  if (planResult?.error || planRows.length === 0) {
    if (planResult?.error) {
      console.error('Error fetching learning plan:', planResult.error);
    }
    return null;
  }
  const planRow = planRows[0];

  const periodResult = await client
    .from('learning_plan_periods')
    .select('id, plan_id, title, order_index, starts_on, ends_on, late_penalty_percent')
    .eq('plan_id', planRow.id)
    .order('order_index', { ascending: true })
    .limit(MAX_PLAN_PERIODS);

  const periodRows: LearningPlanPeriodRow[] = periodResult?.data ?? [];
  if (periodResult?.error) {
    console.error('Error fetching learning plan periods:', periodResult.error);
    throw periodResult.error;
  }

  const periodIds = periodRows.map((p) => p.id);
  let itemRows: LearningPlanPeriodItemRow[] = [];
  if (periodIds.length > 0) {
    const itemResult = await client
      .from('learning_plan_period_items')
      .select('id, period_id, lesson_id, assignment_id')
      .in('period_id', periodIds)
      .limit(MAX_PLAN_ITEMS);
    itemRows = itemResult?.data ?? [];
    if (itemResult?.error) {
      console.error('Error fetching learning plan items:', itemResult.error);
      throw itemResult.error;
    }
  }

  return buildLearningPlan(planRow, periodRows, itemRows);
}

/** Convenience: effective plan for a group (null when the group has no plan). */
export async function fetchEffectivePlanByGroup(
  client: PlanQueryClient,
  groupId: string | null | undefined
): Promise<EffectiveLearningPlan | null> {
  if (!groupId) return null;
  const plan = await fetchLearningPlanByGroup(client, groupId);
  return plan ? buildEffectivePlan(plan) : null;
}
