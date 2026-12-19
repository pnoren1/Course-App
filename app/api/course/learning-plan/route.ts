import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/supabase-server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { fetchLearningPlanByGroup, buildEffectivePlan, asPlanClient } from '@/lib/services/learningPlanService';

/**
 * GET /api/course/learning-plan
 * Returns the learning plan of the current user's group (if any):
 * periods with dates, lesson/assignment ids, effective per-assignment
 * deadlines and penalties, plus the group's course deadline.
 * Used by the course page for countdown chips, meeting labels and the
 * learning-plan panel. Contains no grades.
 */
export async function GET(request: NextRequest) {
  try {
    const { user, error: authError } = await getAuthenticatedUser(request);

    if (authError || !user) {
      return NextResponse.json({ error: 'לא מחובר' }, { status: 401 });
    }

    const admin = getSupabaseAdmin();

    // Group (and its course deadline) of the current user
    const { data: profile, error: profileError } = await admin
      .from('user_profile')
      .select('group_id')
      .eq('user_id', user.id)
      .single();

    if (profileError || !profile || !profile.group_id) {
      return NextResponse.json({ hasPlan: false });
    }

    const groupId = profile.group_id as string;

    const { data: group, error: groupError } = await admin
      .from('groups')
      .select('course_deadline')
      .eq('id', groupId)
      .single();

    if (groupError || !group) {
      return NextResponse.json({ hasPlan: false });
    }

    const plan = await fetchLearningPlanByGroup(asPlanClient(admin), groupId);
    if (!plan) {
      return NextResponse.json({ hasPlan: false });
    }

    const effective = buildEffectivePlan(plan);

    // Minimal period descriptors for UI maps (assignmentId/lessonId keys become strings in JSON)
    const periodSummary = (p: { id: string; title: string; orderIndex: number }) => ({
      id: p.id,
      title: p.title,
      orderIndex: p.orderIndex,
    });

    const periodByAssignmentId: Record<string, { id: string; title: string; orderIndex: number }> = {};
    Object.entries(effective.periodByAssignmentId).forEach(([assignmentId, period]) => {
      periodByAssignmentId[assignmentId] = periodSummary(period);
    });

    const periodByLessonId: Record<string, { id: string; title: string; orderIndex: number }> = {};
    Object.entries(effective.periodByLessonId).forEach(([lessonId, period]) => {
      periodByLessonId[lessonId] = periodSummary(period);
    });

    return NextResponse.json({
      hasPlan: true,
      plan,
      courseDeadline: group.course_deadline ?? null,
      assignmentDeadlines: effective.assignmentDeadlines,
      assignmentPenalties: effective.assignmentPenalties,
      periodByAssignmentId,
      periodByLessonId,
    });
  } catch (error) {
    console.error('Error in GET /api/course/learning-plan:', error);
    return NextResponse.json({ error: 'שגיאה פנימית' }, { status: 500 });
  }
}
