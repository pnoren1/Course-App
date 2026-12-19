import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { israelDayKey, israelEndOfDay, israelOffsetMs, dayKeyDiff } from './israel-time';

describe('israelDayKey', () => {
  it('uses the Israel calendar day, not the machine one', () => {
    expect(israelDayKey('2026-01-07T21:59:59Z')).toBe('2026-01-07'); // 23:59:59 IST
    expect(israelDayKey('2026-01-07T22:00:00Z')).toBe('2026-01-08'); // 00:00 IST
    expect(israelDayKey('2026-07-07T20:59:59Z')).toBe('2026-07-07'); // 23:59:59 IDT
    expect(israelDayKey('2026-07-07T21:00:00Z')).toBe('2026-07-08'); // 00:00 IDT
  });

  it('returns an empty key for invalid input instead of throwing', () => {
    expect(israelDayKey(new Date(NaN))).toBe('');
    expect(israelDayKey('not a date')).toBe('');
  });
});

describe('israelOffsetMs', () => {
  it('is +2h in winter and +3h in summer', () => {
    expect(israelOffsetMs(new Date('2026-01-15T12:00:00Z'))).toBe(2 * 3_600_000);
    expect(israelOffsetMs(new Date('2026-07-15T12:00:00Z'))).toBe(3 * 3_600_000);
  });
});

describe('israelEndOfDay', () => {
  it('ends at 23:59:59.999 Israel time in winter and summer', () => {
    expect(israelEndOfDay('2026-01-07').toISOString()).toBe('2026-01-07T21:59:59.999Z');
    expect(israelEndOfDay('2026-07-07').toISOString()).toBe('2026-07-07T20:59:59.999Z');
  });

  it('handles the days daylight saving starts and ends', () => {
    // 2026: DST starts Fri Mar 27, ends Sun Oct 25
    expect(israelEndOfDay('2026-03-27').toISOString()).toBe('2026-03-27T20:59:59.999Z');
    expect(israelEndOfDay('2026-10-25').toISOString()).toBe('2026-10-25T21:59:59.999Z');
  });

  it('property — end of day is the last instant of that Israel day', () => {
    fc.assert(
      fc.property(
        fc.date({ min: new Date('2000-01-01T00:00:00Z'), max: new Date('2099-12-31T00:00:00Z'), noInvalidDate: true }),
        (instant) => {
          const key = israelDayKey(instant);
          const end = israelEndOfDay(key);
          expect(israelDayKey(end)).toBe(key);
          expect(israelDayKey(new Date(end.getTime() + 1))).not.toBe(key);
          expect(end.getTime()).toBeGreaterThanOrEqual(instant.getTime());
        }
      )
    );
  });
});

describe('dayKeyDiff', () => {
  it('counts calendar days across months and DST changes', () => {
    expect(dayKeyDiff('2026-01-05', '2026-01-07')).toBe(2);
    expect(dayKeyDiff('2026-03-26', '2026-03-28')).toBe(2);
    expect(dayKeyDiff('2026-01-08', '2026-01-07')).toBe(-1);
    expect(dayKeyDiff('2026-02-28', '2026-03-01')).toBe(1);
  });
});
