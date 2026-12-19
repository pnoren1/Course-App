-- Migration: learning plan save fixes
-- 1. שיעור/מטלה יכולים להופיע בתכניות של כמה קבוצות (הייחודיות היא רק בתוך תכנית אחת).
-- 2. שמירת תכנית שלמה בטרנזקציה אחת: אם שלב כלשהו נכשל, התכנית הקיימת נשארת כפי שהייתה.
-- בטוח להרצה חוזרת. יש להריץ את הקובץ בעורך ה־SQL של Supabase.

-- ============================================================
-- 1. ייחודיות לפי תכנית ולא גלובלית
-- ============================================================
DROP INDEX IF EXISTS public.learning_plan_items_lesson_unique;
DROP INDEX IF EXISTS public.learning_plan_items_assignment_unique;

CREATE INDEX IF NOT EXISTS idx_learning_plan_items_lesson
    ON public.learning_plan_period_items(lesson_id)
    WHERE lesson_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_learning_plan_items_assignment
    ON public.learning_plan_period_items(assignment_id)
    WHERE assignment_id IS NOT NULL;

-- ============================================================
-- 2. save_learning_plan: replaces a group's whole plan atomically
--
-- p_periods: jsonb array of
--   { "title": text, "starts_on": "YYYY-MM-DD", "ends_on": "YYYY-MM-DD",
--     "late_penalty_percent": number|null,
--     "lesson_ids": [uuid...], "assignment_ids": [int...] }
-- p_update_deadline: when true, groups.course_deadline := p_course_deadline
--
-- Authorization is checked by the API route; execution is limited to service_role.
-- ============================================================
CREATE OR REPLACE FUNCTION public.save_learning_plan(
    p_group_id uuid,
    p_late_penalty_percent numeric,
    p_periods jsonb,
    p_update_deadline boolean DEFAULT false,
    p_course_deadline timestamptz DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_plan_id uuid;
    v_period jsonb;
    v_period_id uuid;
    v_index integer := 0;
BEGIN
    IF p_periods IS NULL OR jsonb_typeof(p_periods) <> 'array' THEN
        RAISE EXCEPTION 'p_periods must be a json array';
    END IF;

    -- Duplicate lessons / assignments inside the same plan
    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_periods) per,
             jsonb_array_elements_text(COALESCE(per->'lesson_ids', '[]'::jsonb)) l
        GROUP BY l HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'duplicate lesson in plan';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_periods) per,
             jsonb_array_elements_text(COALESCE(per->'assignment_ids', '[]'::jsonb)) a
        GROUP BY a HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'duplicate assignment in plan';
    END IF;

    INSERT INTO public.learning_plans (group_id, late_penalty_percent)
    VALUES (p_group_id, p_late_penalty_percent)
    ON CONFLICT (group_id) DO UPDATE
        SET late_penalty_percent = EXCLUDED.late_penalty_percent
    RETURNING id INTO v_plan_id;

    -- Items cascade-delete with their periods
    DELETE FROM public.learning_plan_periods WHERE plan_id = v_plan_id;

    FOR v_period IN SELECT value FROM jsonb_array_elements(p_periods)
    LOOP
        v_index := v_index + 1;

        INSERT INTO public.learning_plan_periods
            (plan_id, title, order_index, starts_on, ends_on, late_penalty_percent)
        VALUES (
            v_plan_id,
            btrim(v_period->>'title'),
            v_index,
            (v_period->>'starts_on')::date,
            (v_period->>'ends_on')::date,
            NULLIF(v_period->>'late_penalty_percent', '')::numeric
        )
        RETURNING id INTO v_period_id;

        INSERT INTO public.learning_plan_period_items (period_id, lesson_id)
        SELECT v_period_id, l::uuid
        FROM jsonb_array_elements_text(COALESCE(v_period->'lesson_ids', '[]'::jsonb)) l;

        INSERT INTO public.learning_plan_period_items (period_id, assignment_id)
        SELECT v_period_id, a::integer
        FROM jsonb_array_elements_text(COALESCE(v_period->'assignment_ids', '[]'::jsonb)) a;
    END LOOP;

    IF p_update_deadline THEN
        UPDATE public.groups SET course_deadline = p_course_deadline WHERE id = p_group_id;
    END IF;

    RETURN v_plan_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_learning_plan(uuid, numeric, jsonb, boolean, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_learning_plan(uuid, numeric, jsonb, boolean, timestamptz) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_learning_plan(uuid, numeric, jsonb, boolean, timestamptz) TO service_role;
