import { describe, it, expect, vi, beforeEach } from 'vitest';

const sendRevisionRequiredEmail = vi.fn(async () => true);
vi.mock('@/lib/services/emailService', () => ({
  emailService: { sendRevisionRequiredEmail: (...args: unknown[]) => sendRevisionRequiredEmail(...(args as [])) },
}));

import { notifyRevisionRequired } from './submissionNotifications';

type Row = Record<string, unknown>;

/**
 * Minimal Supabase mock. Like the real DB, it rejects embedded selects on
 * assignment_submissions (no FK to assignments/user_profile -> PGRST200).
 */
function createMockSupabase(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      let rows = [...(tables[table] || [])];
      let error: unknown = null;
      const builder: any = {
        select(cols: string) {
          if (table === 'assignment_submissions' && cols.includes('(')) {
            error = { code: 'PGRST200', message: 'Could not find a relationship' };
          }
          return builder;
        },
        in(col: string, values: unknown[]) {
          rows = rows.filter(r => values.map(String).includes(String(r[col])));
          return builder;
        },
        eq(col: string, value: unknown) {
          rows = rows.filter(r => r[col] === value);
          return builder;
        },
        order(col: string, opts: { ascending: boolean }) {
          rows.sort((a, b) => String(a[col]).localeCompare(String(b[col])) * (opts.ascending ? 1 : -1));
          return builder;
        },
        then(resolve: (v: unknown) => void) {
          resolve(error ? { data: null, error } : { data: rows, error: null });
        },
      };
      return builder;
    },
  } as any;
}

describe('notifyRevisionRequired', () => {
  beforeEach(() => sendRevisionRequiredEmail.mockClear());

  it('sends an email with the assignment title and latest public comment', async () => {
    const supabase = createMockSupabase({
      assignment_submissions: [{ id: 7, assignment_id: 3, user_id: 'u1' }],
      assignments: [{ id: 3, title: 'מטלה 3' }],
      user_profile: [{ user_id: 'u1', user_name: 'רחל', email: 'student@example.com' }],
      submission_comments: [
        { submission_id: 7, comment: 'ישנה', created_at: '2026-01-01', is_internal: false },
        { submission_id: 7, comment: 'חדשה', created_at: '2026-02-01', is_internal: false },
        { submission_id: 7, comment: 'פנימית', created_at: '2026-03-01', is_internal: true },
      ],
    });

    await notifyRevisionRequired(supabase, [7]);

    expect(sendRevisionRequiredEmail).toHaveBeenCalledTimes(1);
    expect(sendRevisionRequiredEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'student@example.com',
        userName: 'רחל',
        assignmentTitle: 'מטלה 3',
        comment: 'חדשה',
      })
    );
  });

  it('skips students without an email', async () => {
    const supabase = createMockSupabase({
      assignment_submissions: [{ id: 1, assignment_id: 3, user_id: 'u1' }],
      assignments: [{ id: 3, title: 'מטלה' }],
      user_profile: [{ user_id: 'u1', user_name: 'x', email: null }],
      submission_comments: [],
    });

    await notifyRevisionRequired(supabase, [1]);
    expect(sendRevisionRequiredEmail).not.toHaveBeenCalled();
  });
});
