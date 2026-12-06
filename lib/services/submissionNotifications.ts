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
    const { data: submissions, error } = await supabaseAdmin
      .from('assignment_submissions')
      .select(`
        id,
        assignment:assignments(title),
        user_profile:user_profile!assignment_submissions_user_id_fkey(user_name, email)
      `)
      .in('id', submissionIds);

    if (error || !submissions) {
      console.error('❌ Failed to load submissions for revision email:', error);
      return;
    }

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
        const profile = Array.isArray(s.user_profile) ? s.user_profile[0] : s.user_profile;
        const assignment = Array.isArray(s.assignment) ? s.assignment[0] : s.assignment;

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
