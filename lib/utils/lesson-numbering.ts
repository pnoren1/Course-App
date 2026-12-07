/**
 * Lesson numbering
 *
 * lessons."order" only defines the order of lessons INSIDE a unit (gaps/duplicates across units are fine).
 * The number shown to users is computed: a running counter across the course,
 * by unit order and then lesson order. Adding/moving a lesson never requires renumbering the DB.
 */

type UnitLike = { id: string | number; order: number };
type LessonLike = { id: string | number; unit_id: string | number; order: number };

/** Sorts lessons of one unit by order (stable tie-breaker by id) */
export const compareLessons = (a: { order: number; id: string | number }, b: { order: number; id: string | number }) =>
  a.order - b.order || String(a.id).localeCompare(String(b.id));

/** Returns a map lessonId -> display number (1-based, continuous across the course) */
export function computeLessonNumbers(units: UnitLike[], lessons: LessonLike[]): Map<string, number> {
  const numbers = new Map<string, number>();
  let counter = 0;
  const sortedUnits = [...units].sort((a, b) => a.order - b.order || String(a.id).localeCompare(String(b.id)));
  for (const unit of sortedUnits) {
    const unitLessons = lessons.filter((l) => String(l.unit_id) === String(unit.id)).sort(compareLessons);
    for (const lesson of unitLessons) {
      numbers.set(String(lesson.id), ++counter);
    }
  }
  return numbers;
}

/**
 * Moves a lesson one step up/down inside its unit.
 * Returns the new order values for the unit's lessons (only rows whose order changed),
 * reassigned sequentially starting from the unit's current minimum order.
 */
export function moveLessonInUnit<T extends LessonLike>(
  unitLessons: T[],
  lessonId: string | number,
  direction: 'up' | 'down'
): { id: string; order: number }[] {
  const sorted = [...unitLessons].sort(compareLessons);
  const index = sorted.findIndex((l) => String(l.id) === String(lessonId));
  const target = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || target < 0 || target >= sorted.length) return [];

  const base = Math.max(1, Math.min(...sorted.map((l) => l.order)));
  const reordered = [...sorted];
  [reordered[index], reordered[target]] = [reordered[target], reordered[index]];

  return reordered
    .map((l, i) => ({ id: String(l.id), order: base + i, changed: l.order !== base + i }))
    .filter((u) => u.changed)
    .map(({ id, order }) => ({ id, order }));
}
