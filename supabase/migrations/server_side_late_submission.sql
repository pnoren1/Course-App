-- Migration: server-side late-submission snapshot (Israel time)
-- סימון "הוגשה באיחור" נקבע במסד הנתונים לפי שעון השרת של מסד הנתונים ובאזור הזמן של ישראל,
-- ולא לפי השעון במחשב של התלמידה. תלמידה גם לא יכולה לשנות בעצמה את סימון האיחור או את הציון.
-- בטוח להרצה חוזרת. יש להריץ את הקובץ בעורך ה־SQL של Supabase.

-- ============================================================
-- 1. BEFORE INSERT: compute is_late / late_penalty_percent
--
-- Late = today's date in Israel (Asia/Jerusalem, DST aware) is after the
-- ends_on date of the period that holds the assignment in the student's
-- group plan. The deadline day itself (any hour) is on time.
-- Values sent by the client are ignored. Any error → on time, so a
-- submission is never blocked by the plan lookup.
-- ============================================================
CREATE OR REPLACE FUNCTION public.set_submission_late_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_group_id uuid;
    v_ends_on date;
    v_period_penalty numeric;
    v_plan_penalty numeric;
    v_israel_today date;
BEGIN
    NEW.is_late := false;
    NEW.late_penalty_percent := NULL;

    BEGIN
        SELECT up.group_id INTO v_group_id
        FROM public.user_profile up
        WHERE up.user_id = NEW.user_id
        LIMIT 1;

        IF v_group_id IS NULL THEN
            RETURN NEW;
        END IF;

        SELECT p.ends_on, p.late_penalty_percent, lp.late_penalty_percent
        INTO v_ends_on, v_period_penalty, v_plan_penalty
        FROM public.learning_plans lp
        JOIN public.learning_plan_periods p ON p.plan_id = lp.id
        JOIN public.learning_plan_period_items i ON i.period_id = p.id
        WHERE lp.group_id = v_group_id
          AND i.assignment_id = NEW.assignment_id
        ORDER BY p.order_index, p.starts_on
        LIMIT 1;

        IF v_ends_on IS NULL THEN
            RETURN NEW;
        END IF;

        v_israel_today := (now() AT TIME ZONE 'Asia/Jerusalem')::date;

        IF v_israel_today > v_ends_on THEN
            NEW.is_late := true;
            NEW.late_penalty_percent :=
                LEAST(100, GREATEST(0, COALESCE(v_period_penalty, v_plan_penalty, 0)));
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'set_submission_late_snapshot failed (defaulting to on time): %', SQLERRM;
        NEW.is_late := false;
        NEW.late_penalty_percent := NULL;
    END;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_submission_late_snapshot ON public.assignment_submissions;
CREATE TRIGGER set_submission_late_snapshot
    BEFORE INSERT ON public.assignment_submissions
    FOR EACH ROW EXECUTE FUNCTION public.set_submission_late_snapshot();

-- ============================================================
-- 2. BEFORE UPDATE: only admins / the server may change late + grade fields
--
-- Students may still update their own row where existing policies allow it,
-- but is_late, late_penalty_percent, grade and the review fields keep their
-- stored values. Server code (service role: auth.uid() IS NULL), admin and
-- org_admin are unaffected.
-- ============================================================
CREATE OR REPLACE FUNCTION public.protect_submission_grading_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL OR public.is_admin() OR public.has_role('org_admin') THEN
        RETURN NEW;
    END IF;

    NEW.is_late := OLD.is_late;
    NEW.late_penalty_percent := OLD.late_penalty_percent;
    NEW.grade := OLD.grade;
    NEW.reviewed_at := OLD.reviewed_at;
    NEW.reviewed_by := OLD.reviewed_by;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_submission_grading_fields ON public.assignment_submissions;
CREATE TRIGGER protect_submission_grading_fields
    BEFORE UPDATE ON public.assignment_submissions
    FOR EACH ROW EXECUTE FUNCTION public.protect_submission_grading_fields();
