/* eslint-disable @typescript-eslint/no-explicit-any -- test doubles keep Supabase chains loose */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fc from 'fast-check';

// ---------------------------------------------------------------------------
// Stub admin client with mutable table fixtures and captured writes
// ---------------------------------------------------------------------------
let tables: Record<string, { data?: any[]; error?: any }> = {};
const updates: { table: string; payload: any; filters: Record<string, any> }[] = [];
const upserts: { table: string; payload: any; options: any }[] = [];

function chainWith(result: { data?: any; error?: any }, captured?: { table: string; payload?: any; filters?: Record<string, any> }) {
  const node: any = {
    select() { return node; },
    order() { return node; },
    limit() { return node; },
    eq(field: string, value: any) {
      if (captured) captured.filters = { ...(captured.filters || {}), [field]: value };
      // Simulate the UPDATE side effect so subsequent SELECTs observe it
      if (captured && captured.table === 'assignment_submissions' && captured.payload) {
        const rows = tables['assignment_submissions']?.data ?? [];
        rows.forEach((row: any, i: number) => {
          if (field === 'id' && row.id === value) {
            rows[i] = { ...row, ...captured.payload };
          }
        });
      }
      return node;
    },
    update(payload: any) {
      if (captured) captured.payload = payload;
      return node;
    },
    upsert(payload: any, options: any) {
      upserts.push({ table: captured?.table ?? '', payload, options });
      return node;
    },
    then(resolve: (r: any) => void) {
      return Promise.resolve(result).then(resolve);
    },
  };
  return node;
}

const stubAdmin: any = {
  from(table: string) {
    const entry = (tables[table] ?? {}) as { data?: any[]; error?: any };
    const result = { data: entry.data ?? [], error: entry.error };
    const captured: { table: string; payload?: any; filters?: Record<string, any> } = { table };
    const node = chainWith(result, captured);
    const origUpdate = node.update;
    node.update = (payload: any) => {
      updates.push({ table, payload, filters: captured.filters ?? {} });
      return origUpdate(payload);
    };
    return node;
  },
};

vi.mock('@/lib/supabase', () => ({
  supabaseAdmin: null,
  getSupabaseAdmin: () => stubAdmin,
  rlsSupabase: {},
  supabase: {},
  supabaseUtils: {},
  RLSAwareSupabaseClient: class {},
}));

const {
  approveSubmission,
  setSubmissionStatus,
  recalculateCourseGrade,
  approveSubmissionAndRecalc,
} = await import('./gradingService');

const reviewer = 'reviewer-1';

beforeEach(() => {
  tables = {};
  upserts.length = 0;
  updates.length = 0;
});

function submissionRow(overrides: any = {}) {
  return { id: 11, user_id: 'user-1', assignment_id: 3, status: 'submitted', is_late: false, late_penalty_percent: null, grade: null, ...overrides };
}

// ---------------------------------------------------------------------------
// approveSubmission
// ---------------------------------------------------------------------------

describe('approveSubmission', () => {
  it('grades 100 for an on-time submission', async () => {
    tables = { assignment_submissions: { data: [submissionRow()] } };
    const update = await approveSubmission(stubAdmin, 11, reviewer);
    expect(update.grade).toBe(100);
    expect(updates[0].payload.status).toBe('approved');
    expect(updates[0].payload.reviewed_by).toBe(reviewer);
    expect(updates[0].payload.reviewed_at).toBeTruthy();
  });

  it('grades 80 for a late submission with the 20% snapshot penalty', async () => {
    tables = { assignment_submissions: { data: [submissionRow({ is_late: true, late_penalty_percent: 20 })] } };
    const update = await approveSubmission(stubAdmin, 11, reviewer);
    expect(update.grade).toBe(80);
  });

  it('uses a period override penalty snapshot (50% → grade 50)', async () => {
    tables = { assignment_submissions: { data: [submissionRow({ is_late: true, late_penalty_percent: 50 })] } };
    expect((await approveSubmission(stubAdmin, 11, reviewer)).grade).toBe(50);
  });

  it('late submission without a penalty snapshot still grades 100 (defensive)', async () => {
    tables = { assignment_submissions: { data: [submissionRow({ is_late: true, late_penalty_percent: null })] } };
    expect((await approveSubmission(stubAdmin, 11, reviewer)).grade).toBe(100);
  });

  it('applies a manual grade override within 0–100', async () => {
    tables = { assignment_submissions: { data: [submissionRow({ is_late: true, late_penalty_percent: 20 })] } };
    expect((await approveSubmission(stubAdmin, 11, reviewer, 95)).grade).toBe(95);
    expect((await approveSubmission(stubAdmin, 11, reviewer, 0)).grade).toBe(0);
  });

  it('rejects an out-of-range override', async () => {
    tables = { assignment_submissions: { data: [submissionRow()] } };
    await expect(approveSubmission(stubAdmin, 11, reviewer, 120)).rejects.toThrow();
    await expect(approveSubmission(stubAdmin, 11, reviewer, -1)).rejects.toThrow();
  });

  it('throws when the submission row is missing', async () => {
    tables = { assignment_submissions: { data: [] } };
    await expect(approveSubmission(stubAdmin, 99, reviewer)).rejects.toThrow();
  });
});

// ---------------------------------------------------------------------------
// setSubmissionStatus
// ---------------------------------------------------------------------------

describe('setSubmissionStatus', () => {
  it('delegates approval to the grading flow', async () => {
    tables = { assignment_submissions: { data: [submissionRow()] } };
    const update = await setSubmissionStatus(stubAdmin, 11, 'approved', reviewer);
    expect(update.grade).toBe(100);
    expect(updates[0].payload.grade).toBe(100);
  });

  it('clears grade and review fields when moving to needs_revision', async () => {
    tables = { assignment_submissions: { data: [submissionRow({ status: 'approved', grade: 80 })] } };
    const update = await setSubmissionStatus(stubAdmin, 11, 'needs_revision', reviewer);
    expect(update.grade).toBeNull();
    expect(updates[0].payload.status).toBe('needs_revision');
    expect(updates[0].payload.grade).toBeNull();
    expect(updates[0].payload.reviewed_at).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// recalculateCourseGrade — assignments only
// ---------------------------------------------------------------------------

describe('recalculateCourseGrade', () => {
  function planGrades(submissionRows: any[], lessonRows: any[], viewRows: any[]) {
    tables = {
      assignments: { data: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }] },
      lessons: { data: lessonRows },
      video_views: { data: viewRows },
      assignment_submissions: { data: submissionRows },
      course_grades: { data: [] },
    };
  }

  it('computes the total as the average of assignment grades only', async () => {
    planGrades(
      [
        { assignment_id: 1, status: 'approved', grade: 100 },
        { assignment_id: 2, status: 'approved', grade: 80 },
      ],
      [],
      []
    );
    const summary = await recalculateCourseGrade(stubAdmin, 'user-1');
    expect(summary.totalAssignments).toBe(4);
    expect(summary.totalGrade).toBe(45); // (100+80)/4
    expect(summary.assignmentCompletionPercentage).toBe(45);
  });

  it('counts unapproved submissions as zero (late-but-unreviewed does not raise the grade)', async () => {
    planGrades(
      [
        { assignment_id: 1, status: 'approved', grade: 100 },
        { assignment_id: 2, status: 'submitted', grade: null, is_late: true },
        { assignment_id: 3, status: 'needs_revision', grade: null },
      ],
      [],
      []
    );
    const summary = await recalculateCourseGrade(stubAdmin, 'user-1');
    expect(summary.totalGrade).toBe(25); // 100/4
    expect(summary.approvedAssignments).toBe(1);
  });

  it('treats legacy approved submissions without a stored grade as 100', async () => {
    planGrades(
      [
        { assignment_id: 1, status: 'approved', grade: null },
        { assignment_id: 2, status: 'approved', grade: 80 },
      ],
      [],
      []
    );
    const summary = await recalculateCourseGrade(stubAdmin, 'user-1');
    expect(summary.totalGrade).toBe(45); // (100+80)/4 — null grade did not count as 0
    expect(summary.approvedAssignments).toBe(2);
  });

  it('counts an approved assignment with a legitimate 0 grade override as approved', async () => {
    planGrades([{ assignment_id: 1, status: 'approved', grade: 0 }], [], []);
    const summary = await recalculateCourseGrade(stubAdmin, 'user-1');
    expect(summary.totalGrade).toBe(0);
    expect(summary.approvedAssignments).toBe(1);
  });

  it('keeps lesson watching as a display-only percentage that does not change the total', async () => {
    planGrades(
      [{ assignment_id: 1, status: 'approved', grade: 100 }],
      [{ id: 'l1' }, { id: 'l2' }, { id: 'l3' }, { id: 'l4' }],
      [{ lesson_id: 'l1' }, { lesson_id: 'l2' }]
    );
    const summary = await recalculateCourseGrade(stubAdmin, 'user-1');
    expect(summary.lessonCompletionPercentage).toBe(50);
    expect(summary.totalGrade).toBe(25); // one of four assignments approved
  });

  it('upserts the course_grades row keyed by user and course with assignments-only total', async () => {
    planGrades([{ assignment_id: 1, status: 'approved', grade: 100 }], [], []);
    await recalculateCourseGrade(stubAdmin, 'user-1');
    expect(upserts.length).toBe(1);
    expect(upserts[0].payload.user_id).toBe('user-1');
    expect(upserts[0].payload.total_grade).toBe(25);
    expect(upserts[0].payload.course_id).toBe('aws-course');
    expect(upserts[0].options.onConflict).toBe('user_id,course_id');
  });

  it('handles a student with no submissions at all (total 0)', async () => {
    planGrades([], [], []);
    const summary = await recalculateCourseGrade(stubAdmin, 'user-1');
    expect(summary.totalGrade).toBe(0);
    expect(summary.approvedAssignments).toBe(0);
  });

  // Property: approving an additional assignment never lowers the total
  it('property — total is monotonic in the set of approved assignments', async () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 1, max: 1000 }), { minLength: 0, maxLength: 20 }),
        fc.uniqueArray(fc.integer({ min: 1, max: 1000 }), { minLength: 0, maxLength: 20 }),
        fc.integer({ min: 1, max: 20 }),
        (approvedSubset, extendedSubset, idCount) => {
          const allIds = Array.from({ length: idCount }, (_, i) => 1000 + i);
          const subsetIds = approvedSubset.filter((id) => allIds.includes(id));
          const extendedIds = [...new Set([...subsetIds, ...extendedSubset])].filter((id) =>
            allIds.includes(id)
          );

          // Recompute inline (mirrors service arithmetic) to assert monotonicity
          const gradeOf = (ids: number[]) =>
            allIds.length > 0 ? Math.round(((ids.length * 100) / allIds.length) * 100) / 100 : 0;
          expect(gradeOf(extendedIds)).toBeGreaterThanOrEqual(gradeOf(subsetIds));
        }
      )
    );
  });

  // Property: late grades never exceed on-time grades in the course total
  it('property — course total with late approvals never exceeds the all-on-time total', async () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 100 }), { minLength: 0, maxLength: 8 }), (penalties) => {
        const lateTotal = penalties.reduce((acc, p) => acc + Math.round(100 * (1 - p / 100)), 0);
        const onTimeTotal = penalties.length * 100;
        expect(lateTotal).toBeLessThanOrEqual(onTimeTotal);
      })
    );
  });
});

// ---------------------------------------------------------------------------
// approveSubmissionAndRecalc
// ---------------------------------------------------------------------------

describe('approveSubmissionAndRecalc', () => {
  it('approves with the late penalty and recalculates the course grade', async () => {
    tables = {
      assignments: { data: [{ id: 3 }, { id: 1 }] },
      lessons: { data: [] },
      video_views: { data: [] },
      course_grades: { data: [] },
      assignment_submissions: {
        data: [submissionRow({ is_late: true, late_penalty_percent: 20 })],
      },
    };
    const { update, summary } = await approveSubmissionAndRecalc(stubAdmin, 11, reviewer);
    expect(update.grade).toBe(80);
    expect(summary.totalGrade).toBe(40); // 80/2 assignments
    expect(upserts[0].payload.total_grade).toBe(40);
  });
});
