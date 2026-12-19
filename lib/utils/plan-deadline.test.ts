import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { LearningPlan, LearningPlanPeriod } from '@/lib/types/learning-plan';
import {
  toDayKey,
  periodDeadline,
  resolveAssignmentPeriod,
  resolveLessonPeriod,
  getAssignmentDeadline,
  isLateSubmission,
  getEffectivePenalty,
  computeAssignmentGrade,
  getDeadlineDaysRemaining,
  getDeadlineHoursRemaining,
  getCountdownParts,
  formatCountdownClock,
  formatCountdownHebrew,
  type CountdownParts,
  getCurrentPeriod,
} from './plan-deadline';

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function makePeriod(overrides: Partial<LearningPlanPeriod> = {}): LearningPlanPeriod {
  return {
    id: 'p1',
    title: 'מפגש 1',
    orderIndex: 1,
    startsOn: '2026-01-01',
    endsOn: '2026-01-07',
    latePenaltyPercent: null,
    lessonIds: [],
    assignmentIds: [],
    ...overrides,
  };
}

function makePlan(overrides: Partial<LearningPlan> = {}): LearningPlan {
  return {
    id: 'plan-1',
    groupId: 'group-1',
    latePenaltyPercent: 20,
    periods: [],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// period deadline + resolution
// ---------------------------------------------------------------------------

describe('periodDeadline / getAssignmentDeadline', () => {
  it('deadline is the very end of the period’s last day in Israel (winter, UTC+2)', () => {
    const dl = periodDeadline(makePeriod({ endsOn: '2026-03-05' }));
    expect(dl.toISOString()).toBe('2026-03-05T21:59:59.999Z');
  });

  it('deadline follows Israel daylight saving time (summer, UTC+3)', () => {
    const dl = periodDeadline(makePeriod({ endsOn: '2026-07-10' }));
    expect(dl.toISOString()).toBe('2026-07-10T20:59:59.999Z');
  });

  it('returns ISO deadline for an assignment inside a period', () => {
    const plan = makePlan({
      periods: [makePeriod({ assignmentIds: [7], endsOn: '2026-03-05' })],
    });
    expect(getAssignmentDeadline(plan, 7)).toBe(periodDeadline(plan.periods[0]).toISOString());
  });

  it('returns null deadline when the assignment has no period', () => {
    const plan = makePlan({ periods: [makePeriod({ assignmentIds: [7] })] });
    expect(getAssignmentDeadline(plan, 999)).toBeNull();
    expect(getAssignmentDeadline(null, 7)).toBeNull();
  });

  it('resolves assignment/lesson periods across units (free selection)', () => {
    const period3 = makePeriod({ id: 'p3', orderIndex: 3, assignmentIds: [12], lessonIds: ['l-iam-1', 'l-iam-2'] });
    const period5 = makePeriod({ id: 'p5', orderIndex: 5, lessonIds: ['l-s3-1'], assignmentIds: [15] });
    const plan = makePlan({ periods: [period3, period5] });

    expect(resolveAssignmentPeriod(plan, 12)?.id).toBe('p3');
    expect(resolveAssignmentPeriod(plan, 15)?.id).toBe('p5');
    expect(resolveLessonPeriod(plan, 'l-iam-2')?.id).toBe('p3');
    expect(resolveLessonPeriod(plan, 'l-s3-1')?.id).toBe('p5');
    expect(resolveLessonPeriod(plan, 'l-unknown')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// late detection
// ---------------------------------------------------------------------------

describe('isLateSubmission', () => {
  const plan = makePlan({
    periods: [makePeriod({ startsOn: '2026-01-01', endsOn: '2026-01-07', assignmentIds: [42] })],
  });

  it('on time — submitting during the period', () => {
    expect(isLateSubmission('2026-01-03T10:00:00Z', plan, 42)).toBe(false);
  });

  it('on time — submitting late in the evening of the deadline day (inclusive)', () => {
    expect(isLateSubmission('2026-01-07T22:30:00+02:00', plan, 42)).toBe(false);
  });

  it('late — submitting on the day after the deadline', () => {
    expect(isLateSubmission('2026-01-08T00:01:00+02:00', plan, 42)).toBe(true);
  });

  it('late — 23:30 UTC on the deadline day is already the next day in Israel', () => {
    // A server running in UTC still sees Jan 7 here; Israel is at 01:30 on Jan 8
    expect(isLateSubmission('2026-01-07T23:30:00Z', plan, 42)).toBe(true);
  });

  it('on time — 21:59 UTC on the deadline day is 23:59 in Israel', () => {
    expect(isLateSubmission('2026-01-07T21:59:00Z', plan, 42)).toBe(false);
  });

  it('late — submitting weeks later', () => {
    expect(isLateSubmission('2026-02-01T09:00:00', plan, 42)).toBe(true);
  });

  it('an invalid submission time is never treated as late', () => {
    expect(isLateSubmission(new Date(NaN), plan, 42)).toBe(false);
  });

  it('never late without a period / without a plan', () => {
    expect(isLateSubmission('2030-01-01T00:00:00', plan, 999)).toBe(false);
    expect(isLateSubmission('2030-01-01T00:00:00', null, 42)).toBe(false);
    expect(isLateSubmission('2030-01-01T00:00:00', undefined, 42)).toBe(false);
  });

  it('overlapping period ranges are legal — deadline comes from the owning period', () => {
    const overlapping = makePlan({
      periods: [
        makePeriod({ id: 'a', assignmentIds: [1], startsOn: '2026-02-01', endsOn: '2026-02-10' }),
        makePeriod({ id: 'b', assignmentIds: [2], startsOn: '2026-02-01', endsOn: '2026-02-10' }),
      ],
    });
    expect(getAssignmentDeadline(overlapping, 1)).toBe(periodDeadline(overlapping.periods[0]).toISOString());
    expect(getAssignmentDeadline(overlapping, 2)).toBe(periodDeadline(overlapping.periods[1]).toISOString());
    expect(isLateSubmission('2026-02-11T00:00:00+02:00', overlapping, 1)).toBe(true);
    expect(isLateSubmission('2026-02-10T23:00:00+02:00', overlapping, 2)).toBe(false);
  });

  it('a period ending on a single date behaves like a one-day range', () => {
    const singleDay = makePlan({
      periods: [makePeriod({ startsOn: '2026-03-20', endsOn: '2026-03-20', assignmentIds: [9] })],
    });
    expect(isLateSubmission('2026-03-20T23:59:00+02:00', singleDay, 9)).toBe(false);
    expect(isLateSubmission('2026-03-21T00:00:00+02:00', singleDay, 9)).toBe(true);
  });

  // Property: day-key comparison is consistent with date ordering
  it('property — toDayKey matches manual formatting and is stable under Date/string input', () => {
    fc.assert(
      fc.property(
        fc.date({ min: new Date('2000-01-01'), max: new Date('2099-12-31'), noInvalidDate: true }),
        (d) => {
          const key = toDayKey(d);
          expect(key).toMatch(/^\d{4}-\d{2}-\d{2}$/);
          // round-trip through an ISO string preserves the instant and the day key
          expect(toDayKey(new Date(d.toISOString()))).toBe(key);
        }
      )
    );
  });

  // Property: a submission at time t is late ⟺ its local day is after ends_on
  it('property — late status equals (submitted day > ends_on)', () => {
    const endsOn = '2026-05-10';
    const periodPlan = makePlan({
      periods: [makePeriod({ endsOn, assignmentIds: [5] })],
    });
    fc.assert(
      fc.property(
        fc.date({ min: new Date('2026-05-01T00:00:00'), max: new Date('2026-05-20T23:59:59'), noInvalidDate: true }),
        (submitted) => {
          const expected = toDayKey(submitted) > endsOn;
          expect(isLateSubmission(submitted, periodPlan, 5)).toBe(expected);
        }
      )
    );
  });

  // Property: monotonicity — submitting later never turns late back into on-time
  it('property — late status is monotonic in submission time', () => {
    const periodPlan = makePlan({
      periods: [makePeriod({ endsOn: '2026-06-30', assignmentIds: [3] })],
    });
    fc.assert(
      fc.property(
        fc.date({ min: new Date('2026-06-01T00:00:00'), max: new Date('2026-06-29T00:00:00'), noInvalidDate: true }),
        fc.integer({ min: 1, max: 30 }),
        (base, daysLater) => {
          const a = base;
          const b = new Date(base.getTime() + daysLater * 24 * 60 * 60 * 1000);
          const lateA = isLateSubmission(a, periodPlan, 3);
          const lateB = isLateSubmission(b, periodPlan, 3);
          expect(lateB || !lateA).toBe(true); // lateA ⇒ lateB
        }
      )
    );
  });
});

// ---------------------------------------------------------------------------
// penalty + grade
// ---------------------------------------------------------------------------

describe('getEffectivePenalty', () => {
  it('falls back to the plan default when the period has no override', () => {
    const plan = makePlan({
      latePenaltyPercent: 20,
      periods: [makePeriod({ assignmentIds: [1], latePenaltyPercent: null })],
    });
    expect(getEffectivePenalty(plan, 1)).toBe(20);
  });

  it('period override wins over the plan default', () => {
    const plan = makePlan({
      latePenaltyPercent: 20,
      periods: [makePeriod({ assignmentIds: [1], latePenaltyPercent: 50 })],
    });
    expect(getEffectivePenalty(plan, 1)).toBe(50);
  });

  it('zero penalty for an assignment without a period', () => {
    expect(getEffectivePenalty(makePlan({ periods: [makePeriod()] }), 777)).toBe(0);
  });

  it('clamps out-of-range penalties into 0–100', () => {
    const plan = makePlan({
      latePenaltyPercent: 999,
      periods: [makePeriod({ assignmentIds: [1] })],
    });
    expect(getEffectivePenalty(plan, 1)).toBe(100);
    const negative = makePlan({
      latePenaltyPercent: -5,
      periods: [makePeriod({ assignmentIds: [1] })],
    });
    expect(getEffectivePenalty(negative, 1)).toBe(0);
  });
});

describe('computeAssignmentGrade', () => {
  it('on-time submission grades 100 regardless of penalty', () => {
    expect(computeAssignmentGrade(false, 20)).toBe(100);
    expect(computeAssignmentGrade(false, null)).toBe(100);
  });

  it('late submission with the default 20% penalty grades 80', () => {
    expect(computeAssignmentGrade(true, 20)).toBe(80);
  });

  it('late submission with no recorded penalty grades 100 (defensive default)', () => {
    expect(computeAssignmentGrade(true, null)).toBe(100);
    expect(computeAssignmentGrade(true, undefined)).toBe(100);
  });

  it('handles 100% penalty (grade 0) and fractional penalties', () => {
    expect(computeAssignmentGrade(true, 100)).toBe(0);
    expect(computeAssignmentGrade(true, 12.5)).toBe(88); // round(87.5)
  });

  // Property: grade bounds and late ≤ on-time
  it('property — late grade is within [0,100] and never above the on-time grade', () => {
    fc.assert(
      fc.property(fc.double({ min: -50, max: 150, noNaN: true }), fc.boolean(), (penalty, isLate) => {
        const grade = computeAssignmentGrade(isLate, penalty);
        expect(grade).toBeGreaterThanOrEqual(0);
        expect(grade).toBeLessThanOrEqual(100);
        expect(grade).toBeLessThanOrEqual(computeAssignmentGrade(false, penalty));
      })
    );
  });

  // Property: higher penalty never yields a higher late grade
  it('property — late grade is non-increasing in the penalty percent', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 100, noNaN: true }),
        fc.double({ min: 0, max: 100, noNaN: true }),
        (p1, p2) => {
          const [lo, hi] = p1 <= p2 ? [p1, p2] : [p2, p1];
          expect(computeAssignmentGrade(true, hi)).toBeLessThanOrEqual(computeAssignmentGrade(true, lo));
        }
      )
    );
  });
});

// ---------------------------------------------------------------------------
// countdown helpers
// ---------------------------------------------------------------------------

describe('countdown helpers', () => {
  it('days remaining counts the deadline day as remaining', () => {
    const now = new Date('2026-01-05T12:00:00+02:00'); // Jan 5, Israel
    const deadline = periodDeadline(makePeriod({ endsOn: '2026-01-07' })).toISOString();
    expect(getDeadlineDaysRemaining(deadline, now)).toBe(2);
  });

  it('days remaining is 0 on the deadline day and negative the day after', () => {
    const now = new Date('2026-01-07T09:00:00+02:00');
    const deadline = periodDeadline(makePeriod({ endsOn: '2026-01-07' })).toISOString();
    expect(getDeadlineDaysRemaining(deadline, now)).toBe(0);
    expect(getDeadlineDaysRemaining(deadline, new Date('2026-01-08T09:00:00+02:00'))).toBe(-1);
    // 22:30 UTC on Jan 6 is already Jan 7 in Israel
    expect(getDeadlineDaysRemaining(deadline, new Date('2026-01-06T22:30:00Z'))).toBe(0);
  });

  it('hours remaining floors whole hours until the timestamp', () => {
    const now = new Date(2026, 0, 5, 10, 0, 0);
    const deadline = new Date(2026, 0, 5, 13, 30, 0).toISOString();
    expect(getDeadlineHoursRemaining(deadline, now)).toBe(3);
  });

  it('countdown parts break days / hours / minutes / seconds exactly', () => {
    const now = new Date(2026, 0, 5, 10, 0, 0);
    const deadline = new Date(2026, 0, 8, 13, 7, 5).toISOString(); // 3d 3h 7m 5s later
    const parts = getCountdownParts(deadline, now);
    expect(parts).toEqual({ days: 3, hours: 3, minutes: 7, seconds: 5, expired: false });
    expect(formatCountdownClock(parts)).toBe('03:07:05');
  });

  it('countdown clamps to zero and flags expiry once the deadline passed', () => {
    const now = new Date(2026, 0, 8, 14, 0, 0);
    const deadline = new Date(2026, 0, 8, 13, 7, 5).toISOString();
    const parts = getCountdownParts(deadline, now);
    expect(parts).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0, expired: true });
    expect(formatCountdownClock(parts)).toBe('00:00:00');
  });

  it('hebrew countdown spells every unit, days included', () => {
    const parts: CountdownParts = { days: 5, hours: 11, minutes: 59, seconds: 59, expired: false };
    expect(formatCountdownHebrew(parts)).toBe('5 ימים, 11 שעות, 59 דקות ו-59 שניות');
  });

  it('hebrew countdown omits zero units and uses singular forms', () => {
    expect(formatCountdownHebrew({ days: 0, hours: 11, minutes: 0, seconds: 59, expired: false }))
      .toBe('11 שעות ו-59 שניות');
    expect(formatCountdownHebrew({ days: 0, hours: 0, minutes: 30, seconds: 0, expired: false }))
      .toBe('30 דקות');
    expect(formatCountdownHebrew({ days: 1, hours: 1, minutes: 1, seconds: 1, expired: false }))
      .toBe('יום אחד, שעה אחת, דקה אחת ו-שנייה אחת');
    expect(formatCountdownHebrew({ days: 0, hours: 0, minutes: 0, seconds: 0, expired: false }))
      .toBe('פחות משנייה');
  });

  // Property: breakdown parts always recombine into the exact remaining seconds
  it('property — parts recombine to the exact remaining time', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 400 * 24 * 3600 }),
        (totalSeconds) => {
          const now = new Date(2026, 0, 1, 0, 0, 0);
          const deadline = new Date(now.getTime() + totalSeconds * 1000);
          const parts = getCountdownParts(deadline.toISOString(), now);
          expect(parts.expired).toBe(totalSeconds === 0);
          expect(
            parts.days * 86400 + parts.hours * 3600 + parts.minutes * 60 + parts.seconds
          ).toBe(totalSeconds);
        }
      )
    );
  });
});

// ---------------------------------------------------------------------------
// current period
// ---------------------------------------------------------------------------

describe('getCurrentPeriod', () => {
  it('finds the period containing today', () => {
    const plan = makePlan({
      periods: [
        makePeriod({ id: 'p1', startsOn: '2026-01-01', endsOn: '2026-01-05' }),
        makePeriod({ id: 'p2', startsOn: '2026-01-06', endsOn: '2026-01-10' }),
      ],
    });
    expect(getCurrentPeriod(plan, new Date('2026-01-08T15:00:00+02:00'))?.id).toBe('p2');
  });

  it('returns null between periods, before all and after all', () => {
    const plan = makePlan({
      periods: [makePeriod({ startsOn: '2026-01-06', endsOn: '2026-01-10' })],
    });
    expect(getCurrentPeriod(plan, new Date('2026-01-05T12:00:00+02:00'))).toBeNull();
    expect(getCurrentPeriod(plan, new Date('2025-12-01T12:00:00+02:00'))).toBeNull();
    expect(getCurrentPeriod(plan, new Date('2026-03-01T12:00:00+02:00'))).toBeNull();
    // 22:30 UTC on Jan 5 is already Jan 6 in Israel — inside the period
    expect(getCurrentPeriod(plan, new Date('2026-01-05T22:30:00Z'))).not.toBeNull();
    expect(getCurrentPeriod(null)).toBeNull();
  });
});
