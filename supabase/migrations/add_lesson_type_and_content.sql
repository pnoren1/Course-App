-- Migration: lesson types (video / text)
-- Adds a lesson_type column and a Markdown content column for written (reading) lessons.
-- Additive only: existing lessons get lesson_type = 'video' and keep behaving exactly as before.
-- Idempotent: safe to run more than once.

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS lesson_type text NOT NULL DEFAULT 'video';

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS content text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'lessons_lesson_type_check'
      AND conrelid = 'public.lessons'::regclass
  ) THEN
    ALTER TABLE public.lessons
      ADD CONSTRAINT lessons_lesson_type_check CHECK (lesson_type IN ('video', 'text'));
  END IF;
END $$;

COMMENT ON COLUMN public.lessons.lesson_type IS 'סוג השיעור: video (צפייה) או text (קריאה)';
COMMENT ON COLUMN public.lessons.content IS 'תוכן השיעור הכתוב בפורמט Markdown (לשיעורי text)';
