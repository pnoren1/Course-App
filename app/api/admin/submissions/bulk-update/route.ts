import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { getAuthenticatedUser } from '@/lib/supabase-server';
import { SubmissionStatus, VALID_SUBMISSION_STATUSES } from '@/lib/types/submission-status';
import { notifyRevisionRequired } from '@/lib/services/submissionNotifications';
import {
  approveSubmission,
  recalculateCourseGrade,
  setSubmissionStatus,
  asGradingClient,
} from '@/lib/services/gradingService';

export async function POST(request: NextRequest) {
  try {
    // Check authentication and get user
    const { user, error: authError } = await getAuthenticatedUser(request);
    
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Use admin client for admin operations
    const supabaseAdmin = getSupabaseAdmin();

    // Check if user has admin access
    const { data: profile, error: profileError } = await supabaseAdmin
      .from('user_profile')
      .select('role, organization_id')
      .eq('user_id', user.id)
      .single();

    if (profileError || !profile) {
      return NextResponse.json({ error: 'User profile not found' }, { status: 403 });
    }

    const hasAdminAccess = profile.role === 'admin' || profile.role === 'org_admin';
    
    if (!hasAdminAccess) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { submissionIds, status } = await request.json();

    if (!submissionIds || !Array.isArray(submissionIds) || submissionIds.length === 0) {
      return NextResponse.json({ error: 'Missing or invalid submissionIds' }, { status: 400 });
    }

    if (!status) {
      return NextResponse.json({ error: 'Missing status' }, { status: 400 });
    }

    // Validate status
    if (!VALID_SUBMISSION_STATUSES.includes(status)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    }

    // If org_admin, verify they can update these submissions
    if (profile.role === 'org_admin') {
      if (!profile.organization_id) {
        return NextResponse.json({ error: 'Organization admin must be assigned to an organization' }, { status: 403 });
      }

      // Get all submissions
      const { data: submissions, error: submissionsError } = await supabaseAdmin
        .from('assignment_submissions')
        .select('id, user_id')
        .in('id', submissionIds);

      if (submissionsError || !submissions) {
        return NextResponse.json({ error: 'Failed to fetch submissions' }, { status: 500 });
      }

      // Get user IDs from submissions
      const userIds = submissions.map(s => s.user_id);

      // Get users' organizations
      const { data: users, error: usersError } = await supabaseAdmin
        .from('user_profile')
        .select('user_id, organization_id')
        .in('user_id', userIds);

      if (usersError || !users) {
        return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 });
      }

      // Check if all submissions belong to the org_admin's organization
      const invalidSubmissions = users.filter(u => u.organization_id !== profile.organization_id);
      
      if (invalidSubmissions.length > 0) {
        return NextResponse.json({ 
          error: 'Cannot update submissions from different organizations' 
        }, { status: 403 });
      }
    }

    // Remember which submissions weren't already in needs_revision, to notify only on transition
    let newlyNeedsRevision: Array<string | number> = [];
    if (status === SubmissionStatus.NEEDS_REVISION) {
      const { data: previous } = await supabaseAdmin
        .from('assignment_submissions')
        .select('id, status')
        .in('id', submissionIds);
      newlyNeedsRevision = (previous || [])
        .filter(s => s.status !== SubmissionStatus.NEEDS_REVISION)
        .map(s => s.id);
    }

    // Bulk statuses go through the grading service per submission so that
    // approvals record grades (late penalty snapshots included) and each
    // affected student's course grade is recalculated.
    const submissionsBefore = await supabaseAdmin
      .from('assignment_submissions')
      .select('id, user_id')
      .in('id', submissionIds)
      .limit(submissionIds.length);
    if (submissionsBefore?.error) {
      console.error('Error fetching submissions before bulk update:', submissionsBefore.error);
      return NextResponse.json({ error: 'Failed to fetch submissions' }, { status: 500 });
    }
    const rowsBefore = submissionsBefore?.data ?? [];
    const affectedUserIds = [...new Set(rowsBefore.map((r: { user_id: string }) => r.user_id))];

    const results = await Promise.all(
      rowsBefore.map(async (row: { id: number }) => {
        try {
          if (status === SubmissionStatus.APPROVED) {
            await approveSubmission(asGradingClient(supabaseAdmin), row.id, user.id, null);
          } else {
            await setSubmissionStatus(asGradingClient(supabaseAdmin), row.id, status, user.id);
          }
          return { id: row.id, ok: true };
        } catch (err) {
          console.error(`Error grading submission ${row.id} during bulk update:`, err);
          return { id: row.id, ok: false };
        }
      })
    );

    const failedCount = results.filter((r: { ok: boolean }) => !r.ok).length;
    if (failedCount === results.length) {
      return NextResponse.json({ error: 'Failed to update submissions' }, { status: 500 });
    }

    for (const userId of affectedUserIds) {
      try {
        await recalculateCourseGrade(asGradingClient(supabaseAdmin), userId);
      } catch (err) {
        console.error(`Error recalculating course grade for ${userId}:`, err);
      }
    }

    // Return the freshly updated rows
    const { data, error } = await supabaseAdmin
      .from('assignment_submissions')
      .select('*')
      .in('id', submissionIds)
      .limit(submissionIds.length);

    if (error) {
      console.error('Error updating submissions:', error);

      if (error.message?.includes('updated_at')) {
        return NextResponse.json({
          error: 'Database schema issue detected. Please run the latest migrations to fix the updated_at column.'
        }, { status: 500 });
      }

      return NextResponse.json({
        error: `Failed to update submissions: ${error.message || 'Unknown error'}`
      }, { status: 500 });
    }

    await notifyRevisionRequired(supabaseAdmin, newlyNeedsRevision);

    return NextResponse.json({
      success: true,
      updatedCount: data?.length || 0,
      submissions: data 
    });
  } catch (error) {
    console.error('Error in bulk update API:', error);
    return NextResponse.json({
      error: 'שגיאה פנימית בעדכון ההגשות'
    }, { status: 500 });
  }
}
