-- Migration: Learning plans per group (periods of lessons/assignments with dates + late penalty)
-- תכנית למידה לכל קבוצה: פרקי זמן ("מפגשים") עם תאריכים, שיעורים ומטלות,
-- עונש איחור ברירת מחדל ברמת התכנית ודריסה ברמת הפרק.
-- יש להריץ את הקובץ הזה בעורך ה־SQL של Supabase.

-- ============================================================
-- learning_plans: תכנית אחת לכל קבוצה
-- ============================================================
CREATE TABLE IF NOT EXISTS public.learning_plans (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    group_id uuid NOT NULL UNIQUE REFERENCES public.groups(id) ON DELETE CASCADE,
    late_penalty_percent numeric NOT NULL DEFAULT 10
        CHECK (late_penalty_percent >= 0 AND late_penalty_percent <= 100),
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
);

-- Existing deployments keep their stored values; only future inserts get 10.
ALTER TABLE public.learning_plans
    ALTER COLUMN late_penalty_percent SET DEFAULT 10;

-- ============================================================
-- learning_plan_periods: פרקי זמן בתוך התכנית
-- ============================================================
CREATE TABLE IF NOT EXISTS public.learning_plan_periods (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    plan_id uuid NOT NULL REFERENCES public.learning_plans(id) ON DELETE CASCADE,
    title text NOT NULL,
    order_index integer NOT NULL DEFAULT 1,
    starts_on date NOT NULL,
    ends_on date NOT NULL,
    late_penalty_percent numeric
        CHECK (late_penalty_percent IS NULL OR (late_penalty_percent >= 0 AND late_penalty_percent <= 100)),
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now(),
    CONSTRAINT learning_plan_periods_dates_check CHECK (ends_on >= starts_on)
);

-- ============================================================
-- learning_plan_period_items: שיעור או מטלה המשויכים לפרק
-- בדיוק אחד מ-lesson_id / assignment_id שונה מ-null
-- ============================================================
CREATE TABLE IF NOT EXISTS public.learning_plan_period_items (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    period_id uuid NOT NULL REFERENCES public.learning_plan_periods(id) ON DELETE CASCADE,
    lesson_id uuid REFERENCES public.lessons(id) ON DELETE CASCADE,
    assignment_id integer REFERENCES public.assignments(id) ON DELETE CASCADE,
    created_at timestamptz DEFAULT now(),
    CONSTRAINT learning_plan_period_items_exactly_one_ref CHECK (
        (lesson_id IS NOT NULL AND assignment_id IS NULL) OR
        (lesson_id IS NULL AND assignment_id IS NOT NULL)
    )
);

-- שיעור/מטלה לא יכולים להופיע פעמיים באותה תכנית (כל הפריטים שייכים לתכנית אחת דרך הפרק)
CREATE UNIQUE INDEX IF NOT EXISTS learning_plan_items_lesson_unique
    ON public.learning_plan_period_items(lesson_id)
    WHERE lesson_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS learning_plan_items_assignment_unique
    ON public.learning_plan_period_items(assignment_id)
    WHERE assignment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_learning_plan_periods_plan
    ON public.learning_plan_periods(plan_id, order_index);
CREATE INDEX IF NOT EXISTS idx_learning_plan_items_period
    ON public.learning_plan_period_items(period_id);

-- ============================================================
-- snapshot איחור וציון על ההגשה
-- (עמודות grade/feedback/reviewed_* מתווספות IF NOT EXISTS כי הסכמה
--  המאוחדת מציינת אותן אך ייתכן שחסרות בפועל במסד)
-- ============================================================
ALTER TABLE public.assignment_submissions
    ADD COLUMN IF NOT EXISTS is_late boolean NOT NULL DEFAULT false;
ALTER TABLE public.assignment_submissions
    ADD COLUMN IF NOT EXISTS late_penalty_percent numeric;
ALTER TABLE public.assignment_submissions
    ADD COLUMN IF NOT EXISTS grade numeric;
ALTER TABLE public.assignment_submissions
    ADD COLUMN IF NOT EXISTS feedback text;
ALTER TABLE public.assignment_submissions
    ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
ALTER TABLE public.assignment_submissions
    ADD COLUMN IF NOT EXISTS reviewed_by uuid;

-- ============================================================
-- updated_at triggers
-- ============================================================
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_learning_plans_updated_at ON public.learning_plans;
CREATE TRIGGER update_learning_plans_updated_at BEFORE UPDATE ON public.learning_plans
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_learning_plan_periods_updated_at ON public.learning_plan_periods;
CREATE TRIGGER update_learning_plan_periods_updated_at BEFORE UPDATE ON public.learning_plan_periods
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================
-- RLS
-- ============================================================
ALTER TABLE public.learning_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_plan_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_plan_period_items ENABLE ROW LEVEL SECURITY;

-- --- learning_plans ---
DROP POLICY IF EXISTS "Authenticated users can view learning plans" ON public.learning_plans;
CREATE POLICY "Authenticated users can view learning plans"
    ON public.learning_plans FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins manage learning plans" ON public.learning_plans;
CREATE POLICY "Admins manage learning plans"
    ON public.learning_plans FOR ALL TO authenticated
    USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Org admins manage learning plans of their organization" ON public.learning_plans;
CREATE POLICY "Org admins manage learning plans of their organization"
    ON public.learning_plans FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.user_profile up
            WHERE up.user_id = auth.uid()
              AND up.role = 'org_admin'
              AND up.organization_id = (
                  SELECT g.organization_id FROM public.groups g
                  WHERE g.id = learning_plans.group_id
              )
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.user_profile up
            WHERE up.user_id = auth.uid()
              AND up.role = 'org_admin'
              AND up.organization_id = (
                  SELECT g.organization_id FROM public.groups g
                  WHERE g.id = learning_plans.group_id
              )
        )
    );

-- --- learning_plan_periods ---
DROP POLICY IF EXISTS "Authenticated users can view learning plan periods" ON public.learning_plan_periods;
CREATE POLICY "Authenticated users can view learning plan periods"
    ON public.learning_plan_periods FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins manage learning plan periods" ON public.learning_plan_periods;
CREATE POLICY "Admins manage learning plan periods"
    ON public.learning_plan_periods FOR ALL TO authenticated
    USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Org admins manage learning plan periods of their organization" ON public.learning_plan_periods;
CREATE POLICY "Org admins manage learning plan periods of their organization"
    ON public.learning_plan_periods FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.learning_plans lp
            JOIN public.groups g ON g.id = lp.group_id
            JOIN public.user_profile up ON up.user_id = auth.uid()
            WHERE lp.id = learning_plan_periods.plan_id
              AND up.role = 'org_admin'
              AND up.organization_id = g.organization_id
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.learning_plans lp
            JOIN public.groups g ON g.id = lp.group_id
            JOIN public.user_profile up ON up.user_id = auth.uid()
            WHERE lp.id = learning_plan_periods.plan_id
              AND up.role = 'org_admin'
              AND up.organization_id = g.organization_id
        )
    );

-- --- learning_plan_period_items ---
DROP POLICY IF EXISTS "Authenticated users can view learning plan items" ON public.learning_plan_period_items;
CREATE POLICY "Authenticated users can view learning plan items"
    ON public.learning_plan_period_items FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins manage learning plan items" ON public.learning_plan_period_items;
CREATE POLICY "Admins manage learning plan items"
    ON public.learning_plan_period_items FOR ALL TO authenticated
    USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Org admins manage learning plan items of their organization" ON public.learning_plan_period_items;
CREATE POLICY "Org admins manage learning plan items of their organization"
    ON public.learning_plan_period_items FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.learning_plan_periods p
            JOIN public.learning_plans lp ON lp.id = p.plan_id
            JOIN public.groups g ON g.id = lp.group_id
            JOIN public.user_profile up ON up.user_id = auth.uid()
            WHERE p.id = learning_plan_period_items.period_id
              AND up.role = 'org_admin'
              AND up.organization_id = g.organization_id
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.learning_plan_periods p
            JOIN public.learning_plans lp ON lp.id = p.plan_id
            JOIN public.groups g ON g.id = lp.group_id
            JOIN public.user_profile up ON up.user_id = auth.uid()
            WHERE p.id = learning_plan_period_items.period_id
              AND up.role = 'org_admin'
              AND up.organization_id = g.organization_id
        )
    );

-- ============================================================
-- Grants
-- ============================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON public.learning_plans TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.learning_plan_periods TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.learning_plan_period_items TO authenticated;
