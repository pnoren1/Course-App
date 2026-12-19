/* eslint-disable @typescript-eslint/no-explicit-any -- test doubles keep Supabase chains loose */
import { describe, it, expect } from 'vitest';
import {
  buildLearningPlan,
  buildEffectivePlan,
  validatePlanPayload,
  buildWriteModel,
  buildSaveRpcArgs,
  fetchLearningPlanByGroup,
  fetchEffectivePlanByGroup,
} from './learningPlanService';
import type { LearningPlanRow, LearningPlanPeriodRow, LearningPlanPeriodItemRow } from '@/lib/types/learning-plan';

// ---------------------------------------------------------------------------
// Stub Supabase-shaped client
// ---------------------------------------------------------------------------

class StubQuery {
  constructor(private result: { data: any; error?: any }) {}
  select() { return this; }
  eq() { return this; }
  in() { return this; }
  order() { return this; }
  limit() { return this; }
  then(resolve: (r: any) => void) {
    return Promise.resolve(this.result).then(resolve);
  }
}

function makeClient(tables: Record<string, { data?: any[]; error?: any }>) {
  return {
    from(table: string) {
      const entry = tables[table] ?? {};
      return new StubQuery({ data: entry.data ?? [], error: entry.error });
    },
  };
}

// ---------------------------------------------------------------------------
// fixtures matching the sample group plan (IAM/S3 split across meetings 3–5)
// ---------------------------------------------------------------------------

const planRow: LearningPlanRow = {
  id: 'plan-1',
  group_id: 'group-1',
  late_penalty_percent: 20,
};

const periodRows: LearningPlanPeriodRow[] = [
  { id: 'per-3', plan_id: 'plan-1', title: 'IAM – meeting 3', order_index: 3, starts_on: '2026-01-10', ends_on: '2026-01-15', late_penalty_percent: null },
  { id: 'per-4', plan_id: 'plan-1', title: 'S3 – meeting 4', order_index: 4, starts_on: '2026-01-16', ends_on: '2026-01-22', late_penalty_percent: null },
  { id: 'per-5', plan_id: 'plan-1', title: 'S3 – meeting 5', order_index: 5, starts_on: '2026-01-16', ends_on: '2026-01-22', late_penalty_percent: 50 },
];

const itemRows: LearningPlanPeriodItemRow[] = [
  { id: 'i1', period_id: 'per-3', lesson_id: 'lesson-iam-1', assignment_id: null },
  { id: 'i2', period_id: 'per-3', lesson_id: 'lesson-iam-2', assignment_id: null },
  { id: 'i3', period_id: 'per-3', lesson_id: null, assignment_id: 3 },
  { id: 'i4', period_id: 'per-4', lesson_id: 'lesson-s3-1', assignment_id: null },
  { id: 'i5', period_id: 'per-5', lesson_id: 'lesson-s3-lab', assignment_id: null },
  { id: 'i6', period_id: 'per-5', lesson_id: null, assignment_id: 5 },
];

function errorsOf(result: { errors: string[] }): string {
  return result.errors.join(' | ');
}

// ---------------------------------------------------------------------------
// buildLearningPlan
// ---------------------------------------------------------------------------

describe('buildLearningPlan', () => {
  it('maps rows to periods sorted by order_index with their lesson/assignment ids', () => {
    const plan = buildLearningPlan(planRow, [periodRows[2], periodRows[0], periodRows[1]], itemRows);
    expect(plan.id).toBe('plan-1');
    expect(plan.groupId).toBe('group-1');
    expect(plan.latePenaltyPercent).toBe(20);
    expect(plan.periods.map((p) => p.orderIndex)).toEqual([3, 4, 5]);
    expect(plan.periods[0].lessonIds).toEqual(['lesson-iam-1', 'lesson-iam-2']);
    expect(plan.periods[0].assignmentIds).toEqual([3]);
    expect(plan.periods[2].latePenaltyPercent).toBe(50);
  });

  it('ignores items pointing to unknown periods', () => {
    const orphan: LearningPlanPeriodItemRow = { id: 'iX', period_id: 'nope', lesson_id: 'l', assignment_id: null };
    const plan = buildLearningPlan(planRow, periodRows.slice(0, 1), [itemRows[0], orphan]);
    expect(plan.periods[0].lessonIds).toEqual(['lesson-iam-1']);
  });
});

// ---------------------------------------------------------------------------
// buildEffectivePlan
// ---------------------------------------------------------------------------

describe('buildEffectivePlan', () => {
  const plan = buildLearningPlan(planRow, periodRows, itemRows);
  const effective = buildEffectivePlan(plan);

  it('builds assignment deadline/penalty maps with period override winning', () => {
    expect(Object.keys(effective.assignmentDeadlines).sort()).toEqual(['3', '5']);
    expect(effective.assignmentPenalties[3]).toBe(20); // plan default
    expect(effective.assignmentPenalties[5]).toBe(50); // period override
    expect(effective.assignmentDeadlines[5]).toContain('2026-01-22');
  });

  it('maps periods by lesson and assignment ids', () => {
    expect(effective.periodByLessonId['lesson-s3-lab'].orderIndex).toBe(5);
    expect(effective.periodByAssignmentId[3].orderIndex).toBe(3);
  });

  it('exposes no deadlines for assignments outside the plan', () => {
    expect(effective.assignmentDeadlines[999]).toBeUndefined();
    expect(effective.assignmentPenalties[999]).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// validatePlanPayload
// ---------------------------------------------------------------------------

describe('validatePlanPayload', () => {
  const validPayload = {
    groupId: 'group-1',
    latePenaltyPercent: 20,
    courseDeadline: '2026-06-30T21:00:00Z',
    periods: [
      { title: 'מפגש 1', startsOn: '2026-01-01', endsOn: '2026-01-07', latePenaltyPercent: null, lessonIds: ['a'], assignmentIds: [] },
      { title: 'מפגש 2', startsOn: '2026-01-08', endsOn: '2026-01-08', latePenaltyPercent: 40, lessonIds: ['b'], assignmentIds: [1] },
    ],
  };

  it('accepts a valid payload with single-day periods', () => {
    const result = validatePlanPayload(validPayload);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('rejects missing group id and out-of-range penalty', () => {
    const payload = { ...validPayload, groupId: '', latePenaltyPercent: 150 };
    const result = validatePlanPayload(payload);
    expect(result.valid).toBe(false);
    const msg = errorsOf(result);
    expect(msg).toContain('קבוצה');
    expect(msg).toContain('0 ל־100');
  });

  it('rejects an end date before the start date', () => {
    const payload = {
      ...validPayload,
      periods: [{ title: 'מפגש', startsOn: '2026-02-10', endsOn: '2026-02-01', lessonIds: [], assignmentIds: [] }],
    };
    const result = validatePlanPayload(payload);
    expect(result.valid).toBe(false);
    expect(errorsOf(result)).toContain('תאריך הסיום קודם לתאריך ההתחלה');
  });

  it('rejects malformed dates', () => {
    const payload = {
      ...validPayload,
      periods: [{ title: 'מפגש', startsOn: '10/02/2026', endsOn: '2026-02-12', lessonIds: [], assignmentIds: [] }],
    };
    const result = validatePlanPayload(payload);
    expect(result.valid).toBe(false);
    expect(errorsOf(result)).toContain('YYYY-MM-DD');
  });

  it('rejects a lesson appearing in two periods', () => {
    const payload = {
      ...validPayload,
      periods: [
        { title: 'מפגש 1', startsOn: '2026-01-01', endsOn: '2026-01-07', lessonIds: ['dup'], assignmentIds: [] },
        { title: 'מפגש 2', startsOn: '2026-01-08', endsOn: '2026-01-14', lessonIds: ['dup'], assignmentIds: [] },
      ],
    };
    const result = validatePlanPayload(payload);
    expect(result.valid).toBe(false);
    expect(errorsOf(result)).toContain('יותר מפעם אחת');
  });

  it('rejects an assignment appearing in two periods', () => {
    const payload = {
      ...validPayload,
      periods: [
        { title: 'מפגש 1', startsOn: '2026-01-01', endsOn: '2026-01-07', lessonIds: [], assignmentIds: [7] },
        { title: 'מפגש 2', startsOn: '2026-01-08', endsOn: '2026-01-14', lessonIds: [], assignmentIds: [7] },
      ],
    };
    const result = validatePlanPayload(payload);
    expect(result.valid).toBe(false);
    expect(errorsOf(result)).toContain('המטלה 7');
  });

  it('rejects period penalty overrides outside 0–100', () => {
    const payload = {
      ...validPayload,
      periods: [{ title: 'מפגש', startsOn: '2026-01-01', endsOn: '2026-01-07', latePenaltyPercent: 101, lessonIds: [], assignmentIds: [] }],
    };
    const result = validatePlanPayload(payload);
    expect(result.valid).toBe(false);
    expect(errorsOf(result)).toContain('דריסת העונש');
  });

  it('rejects a missing period title', () => {
    const payload = {
      ...validPayload,
      periods: [{ title: '   ', startsOn: '2026-01-01', endsOn: '2026-01-07', lessonIds: [], assignmentIds: [] }],
    };
    const result = validatePlanPayload(payload);
    expect(result.valid).toBe(false);
    expect(errorsOf(result)).toContain('כותרת');
  });

  it('rejects a non-object payload outright', () => {
    expect(validatePlanPayload(null).valid).toBe(false);
    expect(validatePlanPayload(undefined).valid).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// buildWriteModel (payload → rows)
// ---------------------------------------------------------------------------

describe('buildWriteModel', () => {
  it('maps payload periods to ordered insert rows and items by period index', () => {
    const payload = {
      groupId: 'group-1',
      latePenaltyPercent: 20,
      periods: [
        { title: '  מפגש 1 ', startsOn: '2026-01-01', endsOn: '2026-01-07', latePenaltyPercent: null, lessonIds: ['a', 'b'], assignmentIds: [] },
        { title: 'מפגש 2', startsOn: '2026-01-08', endsOn: '2026-01-08', latePenaltyPercent: 40, lessonIds: [], assignmentIds: [9] },
      ],
    };
    const model = buildWriteModel(payload as any);
    expect(model.planInsert).toEqual({ group_id: 'group-1', late_penalty_percent: 20 });
    expect(model.periodInserts).toEqual([
      { title: 'מפגש 1', order_index: 1, starts_on: '2026-01-01', ends_on: '2026-01-07', late_penalty_percent: null },
      { title: 'מפגש 2', order_index: 2, starts_on: '2026-01-08', ends_on: '2026-01-08', late_penalty_percent: 40 },
    ]);
    expect(model.itemInserts).toEqual([
      { periodIndex: 0, lesson_id: 'a' },
      { periodIndex: 0, lesson_id: 'b' },
      { periodIndex: 1, assignment_id: 9 },
    ]);
  });
});

// ---------------------------------------------------------------------------
// fetchers
// ---------------------------------------------------------------------------

describe('fetchLearningPlanByGroup', () => {
  it('assembles the plan from the three bounded queries', async () => {
    const client = makeClient({
      learning_plans: { data: [planRow] },
      learning_plan_periods: { data: periodRows },
      learning_plan_period_items: { data: itemRows },
    });
    const plan = await fetchLearningPlanByGroup(client as any, 'group-1');
    expect(plan).not.toBeNull();
    expect(plan!.periods.length).toBe(3);
    expect(plan!.periods[1].lessonIds).toEqual(['lesson-s3-1']);
  });

  it('returns null when the group has no plan row', async () => {
    const client = makeClient({});
    expect(await fetchLearningPlanByGroup(client as any, 'group-1')).toBeNull();
  });

  it('returns null without a group id', async () => {
    const client = makeClient({});
    expect(await fetchEffectivePlanByGroup(client as any, null)).toBeNull();
    expect(await fetchEffectivePlanByGroup(client as any, undefined)).toBeNull();
  });

  it('returns null when the plan query errors', async () => {
    const client = makeClient({ learning_plans: { data: [], error: { message: 'boom' } } });
    expect(await fetchLearningPlanByGroup(client as any, 'group-1')).toBeNull();
  });

  it('fetchEffectivePlanByGroup wraps the built plan', async () => {
    const client = makeClient({
      learning_plans: { data: [planRow] },
      learning_plan_periods: { data: periodRows },
      learning_plan_period_items: { data: itemRows },
    });
    const effective = await fetchEffectivePlanByGroup(client as any, 'group-1');
    expect(effective).not.toBeNull();
    expect(effective!.assignmentPenalties[5]).toBe(50);
  });
});

// ---------------------------------------------------------------------------
// buildSaveRpcArgs (payload → save_learning_plan args)
// ---------------------------------------------------------------------------

describe('buildSaveRpcArgs', () => {
  const basePayload = {
    groupId: 'g1',
    latePenaltyPercent: 10,
    periods: [
      { title: '  מפגש 1 ', startsOn: '2026-01-01', endsOn: '2026-01-07', lessonIds: ['l1', 'l2'], assignmentIds: [5] },
      { title: 'מפגש 2', startsOn: '2026-01-08', endsOn: '2026-01-14', latePenaltyPercent: 20, lessonIds: [], assignmentIds: [6, 7] }
    ]
  };

  it('maps periods in order with trimmed titles and their items', () => {
    const args = buildSaveRpcArgs(basePayload);
    expect(args.p_group_id).toBe('g1');
    expect(args.p_late_penalty_percent).toBe(10);
    expect(args.p_periods).toEqual([
      { title: 'מפגש 1', starts_on: '2026-01-01', ends_on: '2026-01-07', late_penalty_percent: null, lesson_ids: ['l1', 'l2'], assignment_ids: [5] },
      { title: 'מפגש 2', starts_on: '2026-01-08', ends_on: '2026-01-14', late_penalty_percent: 20, lesson_ids: [], assignment_ids: [6, 7] }
    ]);
  });

  it('leaves the course deadline untouched when not provided', () => {
    const args = buildSaveRpcArgs(basePayload);
    expect(args.p_update_deadline).toBe(false);
    expect(args.p_course_deadline).toBeNull();
  });

  it('updates (or clears) the course deadline when provided', () => {
    expect(buildSaveRpcArgs({ ...basePayload, courseDeadline: '2026-03-01T00:00:00Z' })).toMatchObject({
      p_update_deadline: true,
      p_course_deadline: '2026-03-01T00:00:00Z'
    });
    expect(buildSaveRpcArgs({ ...basePayload, courseDeadline: null })).toMatchObject({
      p_update_deadline: true,
      p_course_deadline: null
    });
  });

  it('handles an empty plan', () => {
    expect(buildSaveRpcArgs({ ...basePayload, periods: [] }).p_periods).toEqual([]);
  });
});
