// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import AssignmentDeadlineChip from './AssignmentDeadlineChip';

afterEach(cleanup);

function isoOfDay(offsetDays: number, hour = 23, minute = 59): string {
  const base = new Date(2026, 0, 10, 12, 0, 0); // Jan 10 2026 noon
  const d = new Date(base.getTime() + offsetDays * 24 * 60 * 60 * 1000);
  d.setHours(hour, minute, 59, 999);
  return d.toISOString();
}

const NOW = new Date(2026, 0, 10, 12, 0, 0);

function renderChip(props: Parameters<typeof AssignmentDeadlineChip>[0]) {
  return render(<AssignmentDeadlineChip {...props} />);
}

describe('AssignmentDeadlineChip', () => {
  it('is hidden when there is no deadline (assignment without a period)', () => {
    const { container } = renderChip({ deadlineIso: null });
    expect(container.textContent).toBe('');
  });

  it('is hidden when the assignment was already submitted', () => {
    const { container } = renderChip({ deadlineIso: isoOfDay(1), submitted: true });
    expect(container.textContent).toBe('');
  });

  it('is hidden while a week or more remains', () => {
    const { container } = renderChip({ deadlineIso: isoOfDay(8), now: NOW });
    expect(container.textContent).toBe('');
    const { container: c7 } = renderChip({ deadlineIso: isoOfDay(7), now: NOW });
    expect(c7.textContent).toBe('');
  });

  it('shows fixed digit boxes with all four units when 3–7 days remain', () => {
    renderChip({ deadlineIso: isoOfDay(5), now: NOW });
    // days / hours zero-padded, minutes and seconds both 59
    expect(screen.getByText('05')).toBeTruthy();
    expect(screen.getByText('11')).toBeTruthy();
    expect(screen.getAllByText('59').length).toBe(2);
    // tiny unit labels under each box
    expect(screen.getByText('ימים')).toBeTruthy();
    expect(screen.getByText('שעות')).toBeTruthy();
    expect(screen.getByText('דקות')).toBeTruthy();
    expect(screen.getByText('שניות')).toBeTruthy();
    // visual order is LTR: days, then hours, minutes, seconds
    const timer = document.querySelector('[role="timer"]');
    expect(timer?.getAttribute('dir')).toBe('ltr');
    const labelOrder = Array.from(timer?.querySelectorAll('span.w-9 > span:last-child') ?? [])
      .map((el) => el.textContent);
    expect(labelOrder).toEqual(['ימים', 'שעות', 'דקות', 'שניות']);
    // full sentence kept as the accessible label
    expect(timer?.getAttribute('aria-label')).toContain('5 ימים');
  });

  it('shows a red pulsing box countdown within the last 72 hours', () => {
    renderChip({ deadlineIso: isoOfDay(2), now: NOW });
    expect(screen.getByText('02')).toBeTruthy();
    const timer = document.querySelector('[role="timer"]');
    expect(timer?.getAttribute('aria-label')).toContain('2 ימים');
    expect(timer?.className).toContain('animate-pulse');
  });

  it('keeps four boxes with a zeroed day box on the deadline day', () => {
    renderChip({ deadlineIso: isoOfDay(0, 23, 0), now: NOW });
    expect(screen.getAllByText('00').length).toBeGreaterThanOrEqual(2); // days + minutes
    expect(screen.getByText('11')).toBeTruthy(); // hours
    expect(screen.getByText('59')).toBeTruthy(); // seconds
    expect(screen.getByText('ימים')).toBeTruthy();
  });

  it('shows minutes-level boxes in the final hour', () => {
    const deadline = new Date(NOW.getTime() + 30 * 60 * 1000).toISOString();
    renderChip({ deadlineIso: deadline, now: NOW });
    expect(screen.getByText('30')).toBeTruthy(); // minutes box
    expect(screen.getAllByText('00').length).toBeGreaterThanOrEqual(2); // days + hours
  });

  it('shows the red late badge with the course deadline and penalty after the period ended', () => {
    renderChip({
      deadlineIso: isoOfDay(-2),
      penaltyPercent: 20,
      courseDeadlineIso: new Date(2026, 5, 30, 21, 0, 0).toISOString(),
      now: NOW
    });
    const text = document.body.textContent ?? '';
    expect(text).toContain('איחור');
    expect(text).toContain('ציון מופחת');
    expect(text).toContain('20%');
  });

  it('shows a generic late badge when the group has no course deadline', () => {
    renderChip({ deadlineIso: isoOfDay(-1), penaltyPercent: null, now: NOW });
    const text = document.body.textContent ?? '';
    expect(text).toContain('איחור');
    expect(text).not.toContain('ניתן להגיש עד');
  });
});
