-- Migration: backfill grades for submissions approved before grades were stored.
-- מילוי חוזר של ציונים להגשות שאושרו לפני שהמערכת החלה לשמור ציון בעת האישור.
-- רץ בבטחה פעמים חוזרות: נוגע רק בשורות "אושרה" שעדיין אין להן ציון.
-- ============================================================

UPDATE public.assignment_submissions
SET grade = CASE
        WHEN COALESCE(is_late, false) THEN
            ROUND(100 * (1 - COALESCE(late_penalty_percent, 0) / 100.0))
        ELSE 100
    END,
    updated_at = now()
WHERE status = 'approved'
  AND grade IS NULL;

-- Recompute course grades afterwards so stored totals absorb the backfill:
-- for every affected student (safe to run for all students):
-- (run recalculation through the admin flow, or per-student via the API;
--  the service `recalculateCourseGrade` treats a null approved grade as 100,
--  so stored totals stay consistent even before this backfill is applied).
