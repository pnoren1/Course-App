// @vitest-environment jsdom
/* eslint-disable @typescript-eslint/no-explicit-any -- fixture typing stays loose in tests */
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import LearningPlanPanel, { PlanPeriodView } from './LearningPlanPanel';

afterEach(cleanup);

const NOW = new Date(2026, 0, 12, 10, 0, 0); // 2026-01-12

function makePeriod(overrides: Partial<PlanPeriodView>): PlanPeriodView {
  return {
    id: 'p1',
    title: 'IAM – ניהול משתמשים והרשאות',
    orderIndex: 3,
    startsOn: '2026-01-10',
    endsOn: '2026-01-15',
    lessonIds: ['l1', 'l2'],
    assignmentIds: [],
    ...overrides
  };
}

const baseProps = {
  lessonTitleById: { l1: 'IAM - Introduction', l2: 'IAM - Lab', l3: 'S3 - General' },
  assignmentTitleById: { 7: 'יצירת משתמש IAM', 9: 'העלאת אתר לענן' },
  watchedLessonIds: new Set(['l1']),
  submissionByAssignmentId: {} as Record<number, any>
};

describe('LearningPlanPanel', () => {
  it('renders nothing when the group has no plan', () => {
    const { container } = render(<LearningPlanPanel periods={[]} {...baseProps} now={NOW} />);
    expect(container.textContent).toBe('');
  });

  it('shows the current meeting with lesson progress and assignment statuses (no grades)', () => {
    const periods: PlanPeriodView[] = [
      makePeriod({ id: 'p3', orderIndex: 3, assignmentIds: [7] }),
      makePeriod({ id: 'p4', orderIndex: 4, title: 'S3 – אחסון', startsOn: '2026-01-16', endsOn: '2026-01-22', lessonIds: ['l3'], assignmentIds: [] }),
    ];
    render(
      <LearningPlanPanel
        periods={periods}
        {...baseProps}
        submissionByAssignmentId={{ 7: { status: 'submitted', is_late: true } }}
        now={NOW}
      />
    );
    const text = document.body.textContent ?? '';
    expect(text).toContain('מפגש נוכחי');
    expect(text).toContain('IAM – ניהול משתמשים והרשאות');
    expect(text).toContain('1/2'); // one of two lessons watched
    expect(text).toContain('הוגשה באיחור');
    expect(text).not.toContain('ציון');
  });

  it('shows the nearest upcoming meeting when no period is active', () => {
    const future = makePeriod({
      id: 'p9',
      orderIndex: 9,
      title: 'Lambda',
      startsOn: '2026-02-01',
      endsOn: '2026-02-07',
      lessonIds: []
    });
    render(<LearningPlanPanel periods={[future]} {...baseProps} now={NOW} />);
    const text = document.body.textContent ?? '';
    expect(text).toContain('המפגש הקרוב');
    expect(text).toContain('Lambda');
  });

  it('expands to the full meetings table with statuses and date ranges', async () => {
    const periods: PlanPeriodView[] = [
      makePeriod({ id: 'p3', orderIndex: 3, assignmentIds: [7] }),
      makePeriod({ id: 'p4', orderIndex: 4, title: 'S3 – אחסון ואבטחת מידע', startsOn: '2026-01-16', endsOn: '2026-01-22', lessonIds: ['l3'], assignmentIds: [] }),
      makePeriod({ id: 'p5', orderIndex: 5, title: 'S3 – אירוח אתרים', startsOn: '2026-01-16', endsOn: '2026-01-22', lessonIds: [], assignmentIds: [9] }),
    ];
    const props = {
      periods,
      ...baseProps,
      submissionByAssignmentId: { 7: { status: 'approved' }, 9: { status: 'needs_revision' } },
      courseDeadlineIso: new Date(2026, 5, 30, 21, 0, 0).toISOString(),
      now: NOW
    };
    render(<LearningPlanPanel {...props} />);
    const toggle = screen.getByRole('button', { name: 'הצגת כל המפגשים' });
    fireEvent.click(toggle);
    const text = document.body.textContent ?? '';
    expect(text).toContain('אושרה');
    expect(text).toContain('דורשת תיקון');
    expect(text).toContain('אין מטלה');
    expect(text).toContain('מועד אחרון להגשת מטלות בקורס');
    expect(text).toContain('IAM - Lab');
    expect(text).toContain('S3 – אירוח אתרים');
  });
});
