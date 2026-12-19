import type { SupabaseClient } from '@supabase/supabase-js';
import { emailService } from '@/lib/services/emailService';

/**
 * Sends a "needs revision" email to the student of each given submission,
 * including the latest non-internal comment on the submission (if any).
 * Never throws - failures are logged so the status update itself is not affected.
 */
export async function notifyRevisionRequired(
  supabaseAdmin: SupabaseClient,
  submissionIds: Array<string | number>
): Promise<void> {
  if (submissionIds.length === 0) return;

  try {
    // assignment_submissions has no FK relationship to assignments/user_profile,
    // so embedded selects fail (PGRST200). Fetch separately and join manually.
    const { data: submissions, error } = await supabaseAdmin
      .from('assignment_submissions')
      .select('id, assignment_id, user_id')
      .in('id', submissionIds);

    if (error || !submissions) {
      console.error('❌ Failed to load submissions for revision email:', error);
      return;
    }
    if (submissions.length === 0) return;

    const assignmentIds = [...new Set(submissions.map((s: any) => s.assignment_id))];
    const userIds = [...new Set(submissions.map((s: any) => s.user_id))];

    const [assignmentsRes, profilesRes] = await Promise.all([
      supabaseAdmin.from('assignments').select('id, title').in('id', assignmentIds),
      supabaseAdmin.from('user_profile').select('user_id, user_name, email').in('user_id', userIds),
    ]);

    if (assignmentsRes.error) {
      console.error('❌ Failed to load assignments for revision email:', assignmentsRes.error);
    }
    if (profilesRes.error) {
      console.error('❌ Failed to load profiles for revision email:', profilesRes.error);
      return;
    }

    const assignmentById = new Map<string, { title: string | null }>(
      (assignmentsRes.data || []).map((a: any) => [String(a.id), a])
    );
    const profileByUserId = new Map<string, { user_name: string | null; email: string | null }>(
      (profilesRes.data || []).map((p: any) => [String(p.user_id), p])
    );

    const { data: comments, error: commentsError } = await supabaseAdmin
      .from('submission_comments')
      .select('submission_id, comment, created_at')
      .in('submission_id', submissionIds)
      .eq('is_internal', false)
      .order('created_at', { ascending: false });

    if (commentsError) {
      console.error('❌ Failed to load comments for revision email:', commentsError);
    }

    // Latest public comment per submission (results are sorted newest first)
    const latestComment = new Map<string, string>();
    for (const c of comments || []) {
      const key = String(c.submission_id);
      if (!latestComment.has(key) && c.comment?.trim()) {
        latestComment.set(key, c.comment.trim());
      }
    }

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

    const results = await Promise.allSettled(
      submissions.map(async (s: any) => {
        const profile = profileByUserId.get(String(s.user_id));
        const assignment = assignmentById.get(String(s.assignment_id));

        if (!profile?.email) {
          console.warn(`⚠️ No email for student of submission ${s.id}, skipping revision email`);
          return;
        }

        const sent = await emailService.sendRevisionRequiredEmail({
          email: profile.email,
          userName: profile.user_name,
          assignmentTitle: assignment?.title || 'מטלה',
          comment: latestComment.get(String(s.id)) || null,
          siteUrl,
        });

        if (!sent) {
          console.error(`❌ Failed to send revision email for submission ${s.id}`);
        }
      })
    );

    results.forEach(r => {
      if (r.status === 'rejected') {
        console.error('❌ Error sending revision email:', r.reason);
      }
    });
  } catch (error) {
    console.error('❌ Error in notifyRevisionRequired:', error);
  }
}
