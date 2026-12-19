# Investigation: Does changing a submission status to "דורשת תיקון" (needs_revision) email the student?

## Summary answer

**Yes.** When an admin (or org_admin) sets a submission's status to `needs_revision` — and the submission was not already in `needs_revision` — the server sends an email to the student. This is implemented in both status-change endpoints (single PATCH and bulk update), via `notifyRevisionRequired()` in `lib/services/submissionNotifications.ts`, which calls `emailService.sendRevisionRequiredEmail()` (nodemailer). The email includes the assignment title, the latest public (non-internal) comment on the submission (if any), and a login link. The email is sent only on an actual *transition* into `needs_revision`, and only if `EMAIL_HOST`, `EMAIL_USER`, `EMAIL_PASS` env vars are configured and the student has an email in `user_profile`. Failures in the email path never fail the status update.

## Evidence

### 1. Where submission status changes are handled

- **Single update** — `app/api/admin/submissions/route.ts`, `PATCH` handler. Validates `{ submissionId, status }`, checks `VALID_SUBMISSION_STATUSES`, enforces admin/org_admin (org-scoped) access, reads the previous status, updates via `supabaseAdmin` (bypasses RLS), then:
  ```ts
  if (status === SubmissionStatus.NEEDS_REVISION && previous?.status !== SubmissionStatus.NEEDS_REVISION) {
    await notifyRevisionRequired(supabaseAdmin, [submissionId]);
  }
  ```
- **Bulk update** — `app/api/admin/submissions/bulk-update/route.ts`, `POST` handler. Before updating, it fetches previous statuses and builds `newlyNeedsRevision` (submissions not already `needs_revision`), updates all, then `await notifyRevisionRequired(supabaseAdmin, newlyNeedsRevision);` (empty array → no-op).
- **UI actions** — `app/admin/submissions/page.tsx`: `updateSubmissionStatus()` (line ~260) calls `PATCH /api/admin/submissions`; `bulkUpdateSubmissionStatus()` (line ~313) calls `POST /api/admin/submissions/bulk-update`. Only the admin submissions page changes status; the student-facing `app/course/components/AssignmentDisplay.tsx` only reads `needs_revision` to show a re-submission prompt.
- There is no student-facing route that changes submission status, and no database trigger/edge-function path in the repo that sends these emails.

### 2. Submission status values

`lib/types/submission-status.ts` — enum `SubmissionStatus`:
- `SUBMITTED = 'submitted'` → "הוגשה"
- `APPROVED = 'approved'` → "אושרה"
- `NEEDS_REVISION = 'needs_revision'` → "דורשת תיקון"

`VALID_SUBMISSION_STATUSES` is used for validation in both endpoints.

### 3. Email-sending logic connected to status changes

- `lib/services/submissionNotifications.ts` — `notifyRevisionRequired(supabaseAdmin, submissionIds)`:
  - Loads each submission with `assignments(title)` and `user_profile(email, user_name)`.
  - Loads `submission_comments` where `is_internal = false`, newest first, keeps the latest public comment per submission.
  - For each submission with a profile email, calls `emailService.sendRevisionRequiredEmail({ email, userName, assignmentTitle, comment, siteUrl })` with `NEXT_PUBLIC_SITE_URL` (fallback `http://localhost:3000`).
  - Never throws; all failures logged (`console.error`) so the status update still succeeds.
- `lib/services/emailService.ts` — `sendRevisionRequiredEmail()` (line 619):
  - Subject: `נדרש תיקון במטלה: <assignment title>`
  - Body: greeting by `user_name`, the sentence `לתשומת ליבך, ההגשה שלך למטלה "..." סומנה כדורשת תיקון.`, the instructor's comment (if any) under `הערת המרצה:`, and a `${siteUrl}/login` link. HTML via `generateBulkEmailHTML` (RTL).
  - SMTP via `getTransporter()`/`getEmailConfig()`: requires `EMAIL_HOST`, `EMAIL_USER`, `EMAIL_PASS` (and optional `EMAIL_PORT`, default 587; `secure` when port 465). Missing config throws → caught → `sendMail` never runs → returns `false`, logged, status update unaffected.

### 4. Exact conditions for the email to be sent

An email to the student is sent when ALL of the following hold:
1. The status change comes through `PATCH /api/admin/submissions` or `POST /api/admin/submissions/bulk-update` (i.e., performed from the admin submissions page by an `admin` or org-scoped `org_admin`).
2. The new status is exactly `needs_revision` and the previous status was not `needs_revision` (transition only; re-saving the same status sends nothing).
3. The requester passes the auth/role/organization checks in the route.
4. The student's `user_profile.email` is non-null (skipped with a warning otherwise).
5. SMTP env vars (`EMAIL_HOST`, `EMAIL_USER`, `EMAIL_PASS`) are configured and the SMTP send succeeds.

No email is sent for `approved` or `submitted` transitions. No email is sent for comment-only additions.

## Conclusions and recommendations

The behavior the user asked about is already fully implemented and correct: transitioning a submission to "דורשת תיקון" sends one Hebrew email to the student, including the latest public comment.

Possible improvements (not implemented, read-only investigation):

- **Silent failure**: if SMTP env vars are missing or the send fails, the admin sees a success toast while no email goes out. Consider surfacing an email-sent/failed flag in the PATCH/bulk-update response and showing it in the UI toast.
- **Await in request path**: `await notifyRevisionRequired(...)` runs before the response returns; a slow SMTP server delays the API response. Consider fire-and-forget or a queue.
- **Race condition**: the "previous status" read and the update are separate queries; two concurrent updates could double-send. Low risk in practice.
- **Missing email visibility**: if `user_profile.email` is null, only a server-side `console.warn` records the skip.
- **No tests** exist for `notifyRevisionRequired` or `sendRevisionRequiredEmail` (grep found no test files referencing them). If changes are made here, add unit tests mocking the Supabase client and nodemailer.

## Verification performed

Read-only: `git grep` for `דורשת`, `needs_revision`, `notifyRevisionRequired`, `sendRevisionRequiredEmail`, `nodemailer`/`EMAIL_` across `app/` and `lib/`; read in full or in relevant part: `app/api/admin/submissions/route.ts`, `app/api/admin/submissions/bulk-update/route.ts`, `lib/services/submissionNotifications.ts`, `lib/types/submission-status.ts`, `lib/services/emailService.ts` (config + revision email), `app/admin/submissions/page.tsx` (status update handlers). No files were modified.
