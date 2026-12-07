/**
 * Lesson Type Enum
 * Centralized definition of all lesson types (matches lessons.lesson_type CHECK constraint)
 */
export enum LessonType {
  VIDEO = 'video',
  TEXT = 'text'
}

export type LessonTypeValue = `${LessonType}`;

export const VALID_LESSON_TYPES: LessonTypeValue[] = [LessonType.VIDEO, LessonType.TEXT];

export const isLessonType = (value: unknown): value is LessonTypeValue =>
  typeof value === 'string' && (VALID_LESSON_TYPES as string[]).includes(value);

/** Normalizes a raw DB value (may be null/undefined before the migration ran) */
export const normalizeLessonType = (value: unknown): LessonTypeValue =>
  isLessonType(value) ? value : LessonType.VIDEO;

export const getLessonTypeLabel = (type: LessonTypeValue): string => {
  switch (type) {
    case LessonType.VIDEO:
      return 'וידאו';
    case LessonType.TEXT:
      return 'שיעור קריאה';
    default:
      return 'לא ידוע';
  }
};

export const getLessonTypeStyle = (type: LessonTypeValue): string => {
  switch (type) {
    case LessonType.VIDEO:
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case LessonType.TEXT:
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    default:
      return 'bg-gray-50 text-gray-700 border-gray-200';
  }
};
