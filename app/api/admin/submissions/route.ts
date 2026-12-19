import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { getAuthenticatedUser } from '@/lib/supabase-server';
import { SubmissionStatus, VALID_SUBMISSION_STATUSES } from '@/lib/types/submission-status';
import { notifyRevisionRequired } from '@/lib/services/submissionNotifications';
import {
  approveSubmissionAndRecalc,
  recalculateCourseGrade,
  setSubmissionStatus,
  asGradingClient,
} from '@/lib/services/gradingService';

export async function GET(request: NextRequest) {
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

    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const assignmentId = url.searchParams.get('assignment_id');
    const organizationId = url.searchParams.get('organization_id');
    const groupId = url.searchParams.get('group_id');
    const dateFrom = url.searchParams.get('date_from');
    const dateTo = url.searchParams.get('date_to');
    const search = (url.searchParams.get('search') || '').trim();
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1') || 1);
    const isExport = url.searchParams.get('export') === '1';
    const maxLimit = isExport ? 5000 : 200;
    const limit = Math.min(maxLimit, Math.max(1, parseInt(url.searchParams.get('limit') || '100') || 100));

    // Collect user id restrictions (org_admin scope, organization/group filters, search matches)
    let allowedUserIds: string[] | null = null;

    const intersectUserIds = (ids: string[] | null, newIds: string[]) => {
      if (newIds.length === 0) return [];
      if (ids === null) return newIds;
      const set = new Set(ids);
      return newIds.filter(id => set.has(id));
    };

    // If org_admin, filter by organization
    if (profile.role === 'org_admin' && profile.organization_id) {
      const { data: orgUsers } = await supabaseAdmin
        .from('user_profile')
        .select('user_id')
        .eq('organization_id', profile.organization_id);
      allowedUserIds = intersectUserIds(allowedUserIds, orgUsers?.map(u => u.user_id) || []);
      if (allowedUserIds.length === 0) {
        return NextResponse.json({ submissions: [], total: 0, page, limit, totalPages: 0, counts: { total: 0, submitted: 0, needs_revision: 0, approved: 0 } });
      }
    }

    if (organizationId && organizationId !== 'all') {
      const { data: orgUsers } = await supabaseAdmin
        .from('user_profile')
        .select('user_id')
        .eq('organization_id', organizationId);
      allowedUserIds = intersectUserIds(allowedUserIds, orgUsers?.map(u => u.user_id) || []);
      if (allowedUserIds.length === 0) {
        return NextResponse.json({ submissions: [], total: 0, page, limit, totalPages: 0, counts: { total: 0, submitted: 0, needs_revision: 0, approved: 0 } });
      }
    }

    if (groupId && groupId !== 'all') {
      const { data: groupUsers } = await supabaseAdmin
        .from('user_profile')
        .select('user_id')
        .eq('group_id', groupId);
      allowedUserIds = intersectUserIds(allowedUserIds, groupUsers?.map(u => u.user_id) || []);
      if (allowedUserIds.length === 0) {
        return NextResponse.json({ submissions: [], total: 0, page, limit, totalPages: 0, counts: { total: 0, submitted: 0, needs_revision: 0, approved: 0 } });
      }
    }

    // Search across user name, email, organization name, group name and assignment title
    // A submission matches the search if its user matches OR its assignment matches
    let assignmentIdFilter: number[] = [];
    let searchUserIdFilter: string[] = [];
    if (search) {
      // PostgREST parses commas/parens inside .or() filters, so strip them from the pattern
      const sanitized = search.replace(/[,()]/g, ' ').trim();
      const like = `%${sanitized}%`;

      const { data: profileMatches } = await supabaseAdmin
        .from('user_profile')
        .select('user_id')
        .or(`user_name.ilike.${like},email.ilike.${like}`);
      const searchUserIds = new Set(profileMatches?.map(u => u.user_id) || []);

      const { data: orgMatches } = await supabaseAdmin
        .from('organizations')
        .select('id')
        .ilike('name', like);
      if (orgMatches && orgMatches.length > 0) {
        const { data: orgUsers } = await supabaseAdmin
          .from('user_profile')
          .select('user_id')
          .in('organization_id', orgMatches.map(o => o.id));
        orgUsers?.forEach(u => searchUserIds.add(u.user_id));
      }

      const { data: groupMatches } = await supabaseAdmin
        .from('groups')
        .select('id')
        .ilike('name', like);
      if (groupMatches && groupMatches.length > 0) {
        const { data: groupUsers } = await supabaseAdmin
          .from('user_profile')
          .select('user_id')
          .in('group_id', groupMatches.map(g => g.id));
        groupUsers?.forEach(u => searchUserIds.add(u.user_id));
      }

      const { data: assignmentMatches } = await supabaseAdmin
        .from('assignments')
        .select('id')
        .ilike('title', like);
      assignmentIdFilter = assignmentMatches?.map(a => a.id) || [];

      // Keep only search-matched users that are inside the scope (org_admin / org / group filters)
      const scopeSet = allowedUserIds === null ? null : new Set(allowedUserIds);
      searchUserIdFilter = [...searchUserIds].filter(id => scopeSet === null || scopeSet.has(id));

      if (searchUserIdFilter.length === 0 && assignmentIdFilter.length === 0) {
        return NextResponse.json({ submissions: [], total: 0, page, limit, totalPages: 0, counts: { total: 0, submitted: 0, needs_revision: 0, approved: 0 } });
      }
    }

    // Apply all non-status filters shared by every query below
    const applySharedFilters = (query: any, withStatus: boolean) => {
      // Scope (org_admin / organization / group) is always ANDed
      if (allowedUserIds !== null) {
        query = query.in('user_id', allowedUserIds);
      }
      if (assignmentId && assignmentId !== 'all') {
        query = query.eq('assignment_id', parseInt(assignmentId));
      }
      // Free-text search: user matches OR assignment-title matches
      if (search) {
        const hasUsers = searchUserIdFilter.length > 0;
        const hasAssignments = assignmentIdFilter.length > 0;
        if (hasUsers && hasAssignments) {
          query = query.or(`user_id.in.(${searchUserIdFilter.join(',')}),assignment_id.in.(${assignmentIdFilter.join(',')})`);
        } else if (hasUsers) {
          query = query.in('user_id', searchUserIdFilter);
        } else if (hasAssignments) {
          query = query.in('assignment_id', assignmentIdFilter);
        }
      }
      if (withStatus && status && status !== 'all' && status !== 'with_comments') {
        query = query.eq('status', status);
      }
      if (dateFrom) {
        query = query.gte('submission_date', `${dateFrom}T00:00:00`);
      }
      if (dateTo) {
        query = query.lte('submission_date', `${dateTo}T23:59:59.999`);
      }
      return query;
    };

    const countFor = async (statusValue: string | null) => {
      let q: any = supabaseAdmin
        .from('assignment_submissions')
        .select('id', { count: 'exact', head: true });
      q = applySharedFilters(q, false);
      if (statusValue) {
        q = q.eq('status', statusValue);
      }
      const { count } = await q;
      return count || 0;
    };

    // Stats counts (over the current filter set, regardless of selected status card)
    const [countsTotal, countsSubmitted, countsNeedsRevision, countsApproved] = await Promise.all([
      countFor(null),
      countFor('submitted'),
      countFor('needs_revision'),
      countFor('approved'),
    ]);

    // Total for pagination reflects the active status filter as well
    const STATUS_TO_COUNT: Record<string, number> = {
      submitted: countsSubmitted,
      needs_revision: countsNeedsRevision,
      approved: countsApproved,
    };
    const total = status && STATUS_TO_COUNT[status] !== undefined
      ? STATUS_TO_COUNT[status]
      : countsTotal;

    let dataQuery = supabaseAdmin
      .from('assignment_submissions')
      .select(`*, submission_files(count)`);
    dataQuery = applySharedFilters(dataQuery, true);
    const { data, error } = await dataQuery
      .order('submission_date', { ascending: false })
      .range((page - 1) * limit, page * limit - 1);

    if (error) {
      console.error('Error fetching submissions:', error);
      return NextResponse.json({ error: 'Failed to fetch submissions' }, { status: 500 });
    }

    const rows: any[] = data || [];

    // assignment_submissions has no FK relationship to user_profile or assignments,
    // so related rows are fetched separately and joined manually here
    const assignmentIds = [...new Set(rows.map(row => row.assignment_id))];
    const userIds = [...new Set(rows.map(row => row.user_id))];

    const emptyResult: { data: any[]; error: null } = { data: [], error: null };

    const [assignmentsResult, profilesResult] = await Promise.all([
      assignmentIds.length > 0
        ? supabaseAdmin.from('assignments').select('*').in('id', assignmentIds)
        : Promise.resolve(emptyResult),
      userIds.length > 0
        ? supabaseAdmin
            .from('user_profile')
            .select(`*, organization:organizations(id, name), group:groups(id, name)`)
            .in('user_id', userIds)
        : Promise.resolve(emptyResult),
    ]);

    if (assignmentsResult.error) {
      console.error('Error fetching assignments for submissions:', assignmentsResult.error);
    }
    if (profilesResult.error) {
      console.error('Error fetching user profiles for submissions:', profilesResult.error);
    }

    // Transform data: manual join + files count
    const submissions = rows.map((item: any) => ({
      ...item,
      assignment: (assignmentsResult.data || []).find((a: any) => a.id === item.assignment_id) || null,
      user_profile: (profilesResult.data || []).find((p: any) => p.user_id === item.user_id) || null,
      files_count: Array.isArray(item.submission_files) && item.submission_files[0]?.count != null
        ? Number(item.submission_files[0].count)
        : 0
    }));

    const totalPages = Math.ceil(total / limit);

    return NextResponse.json({
      submissions,
      total,
      page,
      limit,
      totalPages,
      counts: {
        total: countsTotal,
        submitted: countsSubmitted,
        needs_revision: countsNeedsRevision,
        approved: countsApproved,
      },
    });
  } catch (error) {
    console.error('Error in submissions API:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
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
    
    console.log('🔐 Access check:', { 
      role: profile.role, 
      hasAdminAccess 
    });
    
    if (!hasAdminAccess) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { submissionId, status, gradeOverride } = await request.json();

    if (!submissionId || !status) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Validate status
    if (!VALID_SUBMISSION_STATUSES.includes(status)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    }

    if (gradeOverride !== undefined && gradeOverride !== null) {
      const parsed = Number(gradeOverride);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
        return NextResponse.json({ error: 'דריסת הציון חייבת להיות מספר בין 0 ל־100' }, { status: 400 });
      }
    }

    // If org_admin, verify they can update this submission
    if (profile.role === 'org_admin') {
      if (!profile.organization_id) {
        return NextResponse.json({ error: 'Organization admin must be assigned to an organization' }, { status: 403 });
      }

      // First get the submission
      const { data: submission, error: submissionError } = await supabaseAdmin
        .from('assignment_submissions')
        .select('user_id')
        .eq('id', submissionId)
        .single();

      if (submissionError || !submission) {
        return NextResponse.json({ error: 'Submission not found' }, { status: 404 });
      }

      // Then get the user's organization separately
      const { data: submissionUser, error: userError } = await supabaseAdmin
        .from('user_profile')
        .select('organization_id')
        .eq('user_id', submission.user_id)
        .single();


      if (userError || !submissionUser) {
        return NextResponse.json({ error: 'Submission user not found' }, { status: 404 });
      }

      const submissionOrgId = submissionUser.organization_id;
      
      if (!submissionOrgId) {
        return NextResponse.json({ error: 'Cannot update submission without organization' }, { status: 403 });
      }

      if (submissionOrgId !== profile.organization_id) {
        return NextResponse.json({ error: 'Cannot update submission from different organization' }, { status: 403 });
      }
    }

    // Remember previous status so we only notify on an actual transition
    const { data: previous } = await supabaseAdmin
      .from('assignment_submissions')
      .select('status')
      .eq('id', submissionId)
      .single();

    // Update the submission through the grading service:
    // approval computes the grade (100, or reduced by the late snapshot /
    // manual override) and recalculates course_grades for the student.
    try {
      if (status === SubmissionStatus.APPROVED) {
        await approveSubmissionAndRecalc(asGradingClient(supabaseAdmin), submissionId, user.id, gradeOverride ?? null);
      } else {
        const submissionRow = await supabaseAdmin
          .from('assignment_submissions')
          .select('user_id')
          .eq('id', submissionId)
          .limit(1);
        const submissionUserId = submissionRow?.data?.[0]?.user_id;
        await setSubmissionStatus(asGradingClient(supabaseAdmin), submissionId, status, user.id);
        if (submissionUserId) {
          await recalculateCourseGrade(asGradingClient(supabaseAdmin), submissionUserId);
        }
      }
    } catch (gradingError: any) {
      console.error('Error grading submission:', gradingError);
      return NextResponse.json(
        { error: gradingError?.message || 'Failed to grade submission' },
        { status: 500 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from('assignment_submissions')
      .select('*')
      .eq('id', submissionId)
      .limit(1);

    if (error) {
      console.error('❌ Error updating submission status:', error);

      // If it's the updated_at trigger error, provide a helpful message
      if (error.message?.includes('updated_at')) {
        return NextResponse.json({
          error: 'Database schema issue detected. Please run the latest migrations to fix the updated_at column.'
        }, { status: 500 });
      }

      return NextResponse.json({
        error: `Failed to update submission status: ${error.message || error.code || 'Unknown error'}`
      }, { status: 500 });
    }

    const updated = data?.[0] ?? null;

    if (status === SubmissionStatus.NEEDS_REVISION && previous?.status !== SubmissionStatus.NEEDS_REVISION) {
      await notifyRevisionRequired(supabaseAdmin, [submissionId]);
    }

    return NextResponse.json({ submission: updated });
  } catch (error: any) {
    console.error('❌ Error in submissions PATCH API:', error);
    return NextResponse.json({ 
      error: `Internal server error: ${error.message || 'Unknown error'}` 
    }, { status: 500 });
  }
}