/**
 * Israel-time helpers (Asia/Jerusalem), independent of the machine's time zone.
 *
 * Plan dates (`starts_on` / `ends_on`) are calendar days in Israel. These
 * helpers convert instants to Israel calendar days and back, so the result is
 * identical on a UTC server, on a server abroad and in the student's browser.
 * Daylight saving (IST/IDT) is handled by the platform's time-zone database.
 */

export const ISRAEL_TIME_ZONE = 'Asia/Jerusalem';

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: ISRAEL_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const wallClockFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: ISRAEL_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function partsOf(formatter: Intl.DateTimeFormat, date: Date): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') out[part.type] = Number(part.value);
  }
  return out;
}

/**
 * Israel calendar day (YYYY-MM-DD) of an instant.
 * Returns '' for an invalid date (never throws, so a bad value can't crash a page).
 */
export function israelDayKey(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const p = partsOf(dayFormatter, date);
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Israel's UTC offset (ms) at a given instant: +2h in winter, +3h in summer. */
export function israelOffsetMs(instant: Date): number {
  const p = partsOf(wallClockFormatter, instant);
  const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const wholeSecond = instant.getTime() - (((instant.getTime() % 1000) + 1000) % 1000);
  return wallAsUtc - wholeSecond;
}

/** The instant at which the given Israel calendar day ends (23:59:59.999 Israel time). */
export function israelEndOfDay(dayKey: string): Date {
  const [y, m, d] = dayKey.split('-').map(Number);
  const wallAsUtc = Date.UTC(y, (m || 1) - 1, d || 1, 23, 59, 59, 999);
  // Two passes so the offset is the one in effect at the resulting instant
  let ts = wallAsUtc - israelOffsetMs(new Date(wallAsUtc));
  ts = wallAsUtc - israelOffsetMs(new Date(ts));
  return new Date(ts);
}

/** Whole calendar days from one YYYY-MM-DD key to another (negative if `to` is earlier). */
export function dayKeyDiff(fromKey: string, toKey: string): number {
  const toUtc = (key: string) => {
    const [y, m, d] = key.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(toKey) - toUtc(fromKey)) / 86_400_000);
}
