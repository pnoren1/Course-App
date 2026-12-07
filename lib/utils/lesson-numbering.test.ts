import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { computeLessonNumbers, moveLessonInUnit } from './lesson-numbering';

describe('computeLessonNumbers', () => {
  it('numbers continuously across units, ignoring duplicate order values between units', () => {
    // מצב אמיתי: יחידה 2 מסתיימת ב-9, ויחידה 3 מתחילה גם ב-9
    const units = [{ id: 'u2', order: 2 }, { id: 'u3', order: 3 }];
    const lessons = [
      { id: 'a', unit_id: 'u2', order: 8 },
      { id: 'text', unit_id: 'u2', order: 9 },
      { id: 'iam1', unit_id: 'u3', order: 9 },
      { id: 'iam2', unit_id: 'u3', order: 10 },
    ];
    const n = computeLessonNumbers(units, lessons);
    expect([n.get('a'), n.get('text'), n.get('iam1'), n.get('iam2')]).toEqual([1, 2, 3, 4]);
  });

  it('keeps existing numbers when orders are already continuous', () => {
    const units = [{ id: 1, order: 1 }, { id: 2, order: 2 }];
    const lessons = [1, 2, 3, 4, 5].map((o) => ({ id: `l${o}`, unit_id: o <= 2 ? 1 : 2, order: o }));
    const n = computeLessonNumbers(units, lessons);
    lessons.forEach((l) => expect(n.get(l.id)).toBe(l.order));
  });

  it('property: numbers are exactly 1..N with no duplicates', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ unit: fc.integer({ min: 0, max: 4 }), order: fc.integer({ min: 1, max: 30 }) }), { maxLength: 40 }),
        (raw) => {
          const units = [0, 1, 2, 3, 4].map((i) => ({ id: `u${i}`, order: i + 1 }));
          const lessons = raw.map((r, i) => ({ id: `l${i}`, unit_id: `u${r.unit}`, order: r.order }));
          const values = [...computeLessonNumbers(units, lessons).values()].sort((a, b) => a - b);
          expect(values).toEqual(lessons.map((_, i) => i + 1));
        }
      )
    );
  });
});

describe('moveLessonInUnit', () => {
  const unit = [
    { id: 'a', unit_id: 'u', order: 6 },
    { id: 'b', unit_id: 'u', order: 7 },
    { id: 'c', unit_id: 'u', order: 8 },
  ];

  it('swaps with the previous lesson and only returns changed rows', () => {
    expect(moveLessonInUnit(unit, 'c', 'up')).toEqual([
      { id: 'c', order: 7 },
      { id: 'b', order: 8 },
    ]);
  });

  it('returns nothing when moving past the edges', () => {
    expect(moveLessonInUnit(unit, 'a', 'up')).toEqual([]);
    expect(moveLessonInUnit(unit, 'c', 'down')).toEqual([]);
  });

  it('fixes duplicate orders inside a unit', () => {
    const dup = [
      { id: 'a', unit_id: 'u', order: 3 },
      { id: 'b', unit_id: 'u', order: 3 },
    ];
    // b כבר בערך 3 ולכן לא נכתב מחדש - רק a זז ל-4
    expect(moveLessonInUnit(dup, 'b', 'up')).toEqual([{ id: 'a', order: 4 }]);
  });
});
