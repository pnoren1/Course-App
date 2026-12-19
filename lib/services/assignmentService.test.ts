/* eslint-disable @typescript-eslint/no-explicit-any -- test doubles keep Supabase chains loose */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mock the Supabase module before the service (and fileService) import it
// ---------------------------------------------------------------------------
const insertPayloads: any[] = [];

// Mutable table fixtures: tests reassign `tables`; the stable client reads it
let tables: Record<string, { data?: any[]; error?: any }> = {};

function chainWith(result: { data?: any; error?: any }, extra: Record<string, any> = {}) {
  const node: any = {
    ...extra,
    select() { return node; },
    eq() { return node; },
    in() { return node; },
    order() { return node; },
    limit() { return node; },
    single() { return node; },
    then(resolve: (r: any) => void) {
      return Promise.resolve(result).then(resolve);
    },
  };
  return node;
}

const queriedTables: string[] = [];

const stableRlsClient: any = {
  from(table: string) {
    queriedTables.push(table);
    const entry = (tables[table] ?? {}) as { data?: any[]; error?: any };
    const result = { data: entry.data ?? [], error: entry.error };
    if (table === 'assignment_submissions') {
      return chainWith({ data: null, error: null }, {
        insert(payload: any) {
          insertPayloads.push(payload);
          return chainWith({ data: null, error: null });
        },
      });
    }
    return chainWith(result);
  },
  auth: {},
  storage: {},
  raw: {},
};

vi.mock('@/lib/supabase', () => ({
  rlsSupabase: stableRlsClient,
  supabase: {},
  supabaseAdmin: null,
  getSupabaseAdmin: () => null,
  supabaseUtils: {},
  RLSAwareSupabaseClient: class {},
}));

const { assignmentService } = await import('./assignmentService');

// ---------------------------------------------------------------------------
// createSubmission — the late status is decided by the DB trigger, not the client
// ---------------------------------------------------------------------------
const baseInput = {
  assignment_id: 42,
  user_id: 'user-1',
  submission_date: new Date().toISOString(),
  status: 'submitted',
};

beforeEach(() => {
  insertPayloads.length = 0;
  queriedTables.length = 0;
  tables = {};
});

describe('assignmentService.createSubmission', () => {
  it('inserts the submission fields as given', async () => {
    await assignmentService.createSubmission(baseInput as any);
    expect(insertPayloads.length).toBe(1);
    expect(insertPayloads[0]).toEqual(baseInput);
  });

  it('never sends late fields from the client (the DB trigger sets them)', async () => {
    await assignmentService.createSubmission({
      ...baseInput,
      is_late: false,
      late_penalty_percent: 0,
    } as any);
    expect(insertPayloads[0]).not.toHaveProperty('is_late');
    expect(insertPayloads[0]).not.toHaveProperty('late_penalty_percent');
  });

  it('does not read the learning plan or the browser clock to decide lateness', async () => {
    await assignmentService.createSubmission(baseInput as any);
    expect(queriedTables).toEqual(['assignment_submissions']);
  });
});
