import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/utils/admin-auth';
import {
  validatePlanPayload,
  buildSaveRpcArgs,
  fetchLearningPlanByGroup,
  asPlanClient,
} from '@/lib/services/learningPlanService';
import type { LearningPlanSavePayload } from '@/lib/types/learning-plan';

/**
 * GET /api/admin/learning-plans?group_id=...
 * Full plan of a group plus the catalogs (units/lessons/assignments) needed
 * to build the period editors, and the group's course deadline.
 */
export async function GET(request: NextRequest) {
  try {
    const { profile, supabase } = await requireAdminAuth(request);

    const url = new URL(request.url);
    const groupId = url.searchParams.get('group_id');
    if (!groupId) {
      return NextResponse.json({ error: 'נדרש מזהה קבוצה' }, { status: 400 });
    }

    const { data: group, error: groupError } = await supabase
      .from('groups')
      .select('id, name, organization_id, course_deadline')
      .eq('id', groupId)
      .limit(1);

    const groupRow = group?.[0];
    if (groupError || !groupRow) {
      return NextResponse.json({ error: 'הקבוצה לא נמצאה' }, { status: 404 });
    }

    if (profile.role === 'org_admin' && groupRow.organization_id !== profile.organization_id) {
      return NextResponse.json({ error: 'אין הרשאה לקבוצה זו' }, { status: 403 });
    }

    const plan = await fetchLearningPlanByGroup(asPlanClient(supabase), groupId);

    const [unitsResult, lessonsResult, assignmentsResult] = await Promise.all([
      supabase.from('units').select('id, title, order').order('order').limit(200),
      supabase.from('lessons').select('id, title, unit_id, order').order('order').limit(2000),
      supabase.from('assignments').select('id, title, unit_id').order('unit_id').limit(500),
    ]);

    if (unitsResult.error || lessonsResult.error || assignmentsResult.error) {
      console.error('Error loading learning-plan catalogs:', {
        units: unitsResult.error,
        lessons: lessonsResult.error,
        assignments: assignmentsResult.error
      });
      return NextResponse.json({ error: 'שגיאה בטעינת קטלוג התוכן' }, { status: 500 });
    }

    return NextResponse.json({
      group: {
        id: groupRow.id,
        name: groupRow.name,
        organizationId: groupRow.organization_id,
        courseDeadline: groupRow.course_deadline ?? null
      },
      plan,
      catalog: {
        units: unitsResult.data ?? [],
        lessons: lessonsResult.data ?? [],
        assignments: assignmentsResult.data ?? []
      }
    });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    console.error('Error in GET /api/admin/learning-plans:', error);
    return NextResponse.json({ error: 'שגיאה פנימית' }, { status: 500 });
  }
}

/**
 * PUT /api/admin/learning-plans
 * Saves a group's whole plan: periods and their lesson/assignment items are
 * replaced wholesale after validation. Optionally updates the group's
 * course_deadline in the same call.
 */
export async function PUT(request: NextRequest) {
  try {
    const { user, profile, supabase } = await requireAdminAuth(request);

    const payload = (await request.json()) as LearningPlanSavePayload;
    const validation = validatePlanPayload(payload);
    if (!validation.valid) {
      return NextResponse.json(
        { error: 'התכנית אינה תקינה', errors: validation.errors },
        { status: 400 }
      );
    }

    const { data: groupResult } = await supabase
      .from('groups')
      .select('id, organization_id')
      .eq('id', payload.groupId)
      .limit(1);
    const groupRow = groupResult?.[0];
    if (!groupRow) {
      return NextResponse.json({ error: 'הקבוצה לא נמצאה' }, { status: 404 });
    }
    if (profile.role === 'org_admin' && groupRow.organization_id !== profile.organization_id) {
      return NextResponse.json({ error: 'אין הרשאה לקבוצה זו' }, { status: 403 });
    }

    // Whole save (plan, periods, items, optional course deadline) runs in one
    // DB transaction: on any failure the group's existing plan stays intact.
    const { error: saveError } = await supabase.rpc('save_learning_plan', buildSaveRpcArgs(payload));
    if (saveError) {
      console.error('Error saving learning plan:', saveError);
      return NextResponse.json({ error: 'שמירת התכנית נכשלה' }, { status: 500 });
    }

    const plan = await fetchLearningPlanByGroup(asPlanClient(supabase), payload.groupId);
    void user;

    return NextResponse.json({ success: true, plan });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    console.error('Error in PUT /api/admin/learning-plans:', error);
    return NextResponse.json({ error: 'שגיאה פנימית' }, { status: 500 });
  }
}
