import type { SupabaseClient } from '@supabase/supabase-js';
import { LessonType, isLessonType, normalizeLessonType, type LessonTypeValue } from '@/lib/types/lesson-type';
import { moveLessonInUnit } from '@/lib/utils/lesson-numbering';

/**
 * Lesson management (admin only).
 * IMPORTANT: the lessons table is shared between local and production environments -
 * every write here is immediately visible to students in production.
 */

export interface LessonInput {
  unit_id: string;
  title: string;
  order: number;
  lesson_type: LessonTypeValue;
  embedUrl: string | null;
  content: string | null;
  description: string | null;
  duration: string | null;
  is_lab: boolean;
}

export interface AdminLesson extends LessonInput {
  id: string;
  locked: boolean | null;
  created_at: string | null;
}

export type ValidationResult =
  | { ok: true; value: LessonInput }
  | { ok: false; errors: string[] };

const LESSON_COLUMNS = 'id, unit_id, title, "order", lesson_type, "embedUrl", content, description, duration, is_lab, locked, created_at';

const trimOrNull = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length > 0 ? t : null;
};

/**
 * Validates and normalizes raw lesson input (pure function).
 * - title, unit_id required; order is an integer >= 1
 * - video lessons require embedUrl; text lessons require non-empty content
 * - fields that don't belong to the chosen type are cleared
 */
export function validateLessonInput(raw: unknown): ValidationResult {
  const errors: string[] = [];
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  const title = trimOrNull(r.title);
  if (!title) errors.push('יש להזין כותרת לשיעור');

  const unit_id = r.unit_id !== undefined && r.unit_id !== null ? String(r.unit_id).trim() : '';
  if (!unit_id) errors.push('יש לבחור יחידה');

  const order = typeof r.order === 'number' ? r.order : Number(r.order);
  if (!Number.isInteger(order) || order < 1) errors.push('מספר הסדר חייב להיות מספר שלם וחיובי');

  const lesson_type = r.lesson_type ?? LessonType.VIDEO;
  if (!isLessonType(lesson_type)) errors.push('סוג שיעור לא תקין');

  const embedUrl = trimOrNull(r.embedUrl);
  const content = trimOrNull(r.content);

  if (lesson_type === LessonType.VIDEO && !embedUrl) {
    errors.push('בשיעור וידאו יש להזין קישור לסרטון');
  }
  if (embedUrl && lesson_type === LessonType.VIDEO && !/^https:\/\//i.test(embedUrl)) {
    errors.push('קישור הסרטון חייב להתחיל ב-https://');
  }
  if (lesson_type === LessonType.TEXT && !content) {
    errors.push('בשיעור קריאה יש להזין תוכן');
  }

  if (errors.length > 0) return { ok: false, errors };

  const isText = lesson_type === LessonType.TEXT;
  return {
    ok: true,
    value: {
      unit_id,
      title: title!,
      order,
      lesson_type: lesson_type as LessonTypeValue,
      embedUrl: isText ? null : embedUrl,
      // שומרים את התוכן כפי שנכתב (כולל רווחים פנימיים) - רק בודקים שאינו ריק
      content: isText ? (r.content as string) : null,
      description: trimOrNull(r.description),
      duration: trimOrNull(r.duration),
      is_lab: r.is_lab === true,
    },
  };
}

export async function listLessons(supabase: SupabaseClient): Promise<AdminLesson[]> {
  const { data, error } = await supabase
    .from('lessons')
    .select(LESSON_COLUMNS)
    .order('order', { ascending: true });
  if (error) throw error;
  return ((data || []) as unknown as AdminLesson[]).map((l) => ({ ...l, lesson_type: normalizeLessonType(l.lesson_type) }));
}

export async function createLesson(supabase: SupabaseClient, input: LessonInput): Promise<AdminLesson> {
  const { data, error } = await supabase
    .from('lessons')
    .insert([input])
    .select(LESSON_COLUMNS)
    .single();
  if (error) throw error;
  return data as unknown as AdminLesson;
}

export async function updateLesson(supabase: SupabaseClient, id: string, input: LessonInput): Promise<AdminLesson | null> {
  const { data, error } = await supabase
    .from('lessons')
    .update(input)
    .eq('id', id)
    .select(LESSON_COLUMNS)
    .maybeSingle();
  if (error) throw error;
  return (data as unknown as AdminLesson) ?? null;
}

export async function deleteLesson(supabase: SupabaseClient, id: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('lessons')
    .delete()
    .eq('id', id)
    .select('id');
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

/**
 * Moves a lesson one step up/down inside its unit.
 * Only lessons of that unit are updated (and only those whose order actually changed).
 */
export async function moveLesson(
  supabase: SupabaseClient,
  id: string,
  direction: 'up' | 'down'
): Promise<'moved' | 'edge' | 'not_found'> {
  const { data: lesson, error } = await supabase.from('lessons').select('id, unit_id').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!lesson) return 'not_found';

  const { data: unitLessons, error: listError } = await supabase
    .from('lessons')
    .select('id, unit_id, "order"')
    .eq('unit_id', lesson.unit_id);
  if (listError) throw listError;

  const updates = moveLessonInUnit(unitLessons || [], id, direction);
  if (updates.length === 0) return 'edge';

  for (const u of updates) {
    const { error: updateError } = await supabase.from('lessons').update({ order: u.order }).eq('id', u.id);
    if (updateError) throw updateError;
  }
  return 'moved';
}
