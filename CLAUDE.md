# CLAUDE.md

Course Portal is a learning management system (LMS) for educational institutions. Students watch course videos, confirm units, and submit assignments. Admins manage users, organizations, groups, submissions and reports.

## Language & UI

- The UI is **Hebrew, RTL** (`<html lang="he">`). All user-facing text goes in Hebrew: labels, toasts, API error messages shown to users, and emails.
- Code identifiers and comments can be in English. Existing code mixes in Hebrew comments, which is fine.

## Commands

```bash
npm run dev          # dev server at http://localhost:3000
npm run build        # production build (also the main type-check)
npm run lint         # ESLint (next config)
npm test             # vitest --run
npm run test:watch   # vitest watch
npm run check-env    # verify required env vars
```

## Stack

Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS 4, Supabase (Postgres + RLS, Auth, Storage), nodemailer, Vitest + Testing Library + fast-check.

## Architecture

```
app/
  api/admin/*     admin endpoints (admin / org_admin)
  api/user/*      user endpoints (profile, check-ip-access)
  api/course/*    course endpoints (video-views, group-deadline)
  admin/*         admin panel pages
  course/*        student course pages
  components/     shared components
lib/
  supabase.ts          supabase (anon, client-safe), supabaseAdmin / getSupabaseAdmin() (service role, server only), rlsSupabase
  supabase-server.ts   getAuthenticatedUser(request), createServerSupabaseClient(request)
  auth-utils.ts        client side: getSupabaseToken, fetchWithAuth, createAuthHeaders
  utils/api-helpers.ts client side: authenticatedFetch, authenticatedFetchJson
  utils/admin-auth.ts  requireAdminAuth / requireSystemAdminAuth for API routes
  services/            business logic (assignments, files, email, groups, orgs, users, video views...)
  middleware/rate-limit.ts  rateLimiters
  types/               database.types.ts (generated from Supabase), submission-status.ts...
  env.ts               typed env getters
supabase/
  schema.sql           consolidated DB schema (see the Database section)
  migrations/          new SQL changes not yet in schema.sql
  migrations-archive/  history only; do not edit
```

### Authentication

- The Supabase session lives in **localStorage, not cookies**. Server code (middleware, Server Components) cannot see the session.
- Client code calls APIs with a Bearer token through `fetchWithAuth` or `authenticatedFetch`.
- API routes authenticate with `getAuthenticatedUser(request)` from `lib/supabase-server.ts`.
- `middleware.ts` does nothing on purpose. Logic that needs the user (for example IP restriction) runs client-side through an API check. See `app/course/page.tsx` and `/api/user/check-ip-access`.
- Users log in with Google OAuth or email/password. Admins add users in one of two ways:
  - Direct creation: the user can log in immediately.
  - Invitation: a token link to `/accept-invitation`.

### Roles & data scoping

- Roles are stored in `user_profile.role`: `student`, `instructor`, `moderator`, `org_admin`, `admin`.
- Hierarchy: **organization → group → user**.
  - `user_profile` has `organization_id` and a group.
  - A group belongs to exactly one organization.
  - A user can only be in a group of their own organization.
  - A group with users assigned to it cannot be deleted. This is enforced by DB triggers.
- `admin`: full access to everything.
- `org_admin`: same admin screens and endpoints, but **every query must be filtered to their `organization_id`**. Any new admin endpoint has to handle both roles.
- Groups also carry per-group settings, such as `course_deadline` and IP restriction (`ip_restriction_enabled` + `group_ip_allowlist`).

### API route pattern (admin)

```ts
import { requireAdminAuth } from '@/lib/utils/admin-auth';

export async function GET(request: NextRequest) {
  try {
    const { user, profile, supabase } = await requireAdminAuth(request); // throws NextResponse on 401/403
    let query = supabase.from('...').select('...');
    if (profile.role === 'org_admin') { /* filter by profile.organization_id */ }
    ...
  } catch (e) {
    if (e instanceof NextResponse) return e;
    return NextResponse.json({ error: '...' }, { status: 500 });
  }
}
```

- Use `requireSystemAdminAuth` for operations that are for `admin` only.
- Some older routes inline the same check by hand (fetch `user_profile`, then check the role). Prefer the helper in new code.
- Use `getSupabaseAdmin()` (service role, bypasses RLS) **only on the server**, and only after you have checked authorization yourself.

### Database

- **The Supabase DB is shared by local development and production.** Any write made while running locally (admin screens, scripts, testing as a student) is immediately live for real students. So:
  - Schema changes must be additive and backward compatible with the code currently deployed (new nullable columns, or columns with a default). Never rename or drop a column that the deployed code still reads.
  - Don't change existing rows (for example lesson `order`, `embedUrl`) as a side effect of a feature. Ask first.
  - Test student flows only with a test user (opening a lesson writes to `video_views`).
- Every table has RLS. When you add a table, add policies for the owner (`auth.uid() = user_id`), for `admin`, and for `org_admin`.
  - The `org_admin` policies use the SQL helpers `is_admin()`, `has_role()` and `is_same_organization()`.
- `supabase/schema.sql` is the source of truth for the DB structure. It may lag behind: also check `supabase/migrations/`, which holds newer changes (groups deadline, IP restriction, feedback, lesson type/content).
- Schema changes are applied by hand in the Supabase SQL editor. For a DB change:
  1. Write an idempotent SQL file (`IF NOT EXISTS`) in `supabase/migrations/`.
  2. Update `lib/types/database.types.ts` if needed.
  3. Tell the user that the SQL must be run in Supabase.
- Core tables: `user_profile`, `organizations`, `groups`, `user_invitations`, `units`, `lessons`, `lesson_files`, `assignments`, `assignment_submissions`, `submission_files`, `submission_comments`, `course_acknowledgments`, `video_views`, `course_grades`, `feedback`, `rls_audit_log`, `system_logs`.
- Storage bucket: `assignment-submissions`.

### Data queries (Supabase)

- PostgREST returns **at most 1000 rows** when a query has no `.range()`/`.limit()`. Never list an unbounded table (e.g. `assignment_submissions`); the result is silently truncated at 1000 and any total computed from `data.length` is wrong.
- Paginate list endpoints server-side (page/limit query params) and get totals from a head-count query (`.select('id', { count: 'exact', head: true })`) with the same filters. The submissions page is the reference implementation: `app/api/admin/submissions/route.ts` (filters, exact per-status counts, pagination) consumed by `app/admin/submissions/page.tsx` through `authenticatedFetch`.
- Don't guess FK names or use `!hint` embed syntax. `assignment_submissions` has **no FK relationship to `user_profile` or `assignments`** (embedded selects fail with `PGRST200`): fetch those rows separately with `.in(...)` and join manually server-side. Embeds that do exist: `user_profile → organizations/groups`, `assignment_submissions → submission_files(count)`.
- `.or('a.ilike.x,b.ilike.x')` parses commas and parentheses as filter syntax; strip `,()` from user search input before interpolating it into `.or()`/`.ilike()` patterns.
- For on-demand CSV exports, raise the row cap behind an explicit flag (`export=1` allows up to 5000) instead of raising the normal cap.

### Lessons

- Two lesson types, from `lib/types/lesson-type.ts`: `video` (default; `"embedUrl"` iframe) and `text` (Markdown in `lessons.content`). Use the enum and helpers. Treat a missing `lesson_type` as `video`.
- Markdown is rendered only with `app/components/MarkdownContent.tsx` (react-markdown + remark-gfm). Don't add `rehype-raw` or `dangerouslySetInnerHTML`: raw HTML is deliberately not rendered, so no sanitizer is needed. The block is `dir="rtl"`, not `dir="auto"`, because `auto` flips Hebrew lines that start with an English word. Code stays LTR.
- **Numbering:** `lessons."order"` only orders lessons *within a unit*. The same value can appear in different units. The number shown to users is computed by `computeLessonNumbers()` in `lib/utils/lesson-numbering.ts` as a running count across the course. Never renumber lessons in the DB to "fix" numbering. Reorder inside a unit with `moveLessonInUnit()` / `POST /api/admin/lessons/[id]/move`.
- Opening a lesson (video or text) records a row in `video_views`. That is what "watched" means in progress and reports.
- Lessons are managed in `/admin/lessons` (`/api/admin/lessons`, `admin` only: course content is shared by all organizations, like units).

### Submissions

- Statuses come from `lib/types/submission-status.ts` (`submitted`, `approved`, `needs_revision`). Use the enum and its Hebrew label and style helpers. Never hardcode status strings.
- The admin submissions screen is server-paginated: it fetches `/api/admin/submissions` with page/limit and filter params (status, assignment, organization, group, dates, free-text search). Don't reintroduce a client-side full-table fetch. `with_comments` filtering stays client-side (page-local) because comment counts are not stored on the submission row.
- `SubmissionExport` accepts an `exportUrl`; when provided it fetches all matching rows for the CSV instead of exporting only the current page.
- Late status (`is_late`, `late_penalty_percent`) is set only by the DB trigger `set_submission_late_snapshot` (DB clock, `Asia/Jerusalem`). Don't compute it in the client. Students can't change late/grade fields (`protect_submission_grading_fields`).
- Plan dates are Israel calendar days. In TS use `lib/utils/israel-time.ts` (via `plan-deadline.ts`), never local-time `Date` getters, because the server's time zone is unknown.

## Conventions

- Use the `@/` import alias (it maps to the project root).
- Naming:
  - Components: PascalCase. Admin components start with `Admin`, forms end with `Form`.
  - Utilities: kebab-case.
  - API routes: kebab-case folders containing `route.ts`.
- Components are Server Components by default. Add `'use client'` only when the component needs interactivity.
- Put DB and business logic in `lib/services/`, not directly in components.
- Tests go next to the source file (`*.test.ts`) or in `__tests__/`. Use fast-check for property-based tests of pure logic (example: `lib/utils/ip-utils.test.ts`).
  - `vitest.config.mts` only defines the `@/` alias. The default environment is node, so component tests need a `// @vitest-environment jsdom` comment at the top (example: `app/components/MarkdownContent.test.tsx`).

## Environment variables

`.env.local` (gitignored) holds:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SECRET_KEY` (service role, server only)
- `NEXT_PUBLIC_SITE_URL`
- `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASS`
- `FEEDBACK_EMAIL`

## Notes

- `app/api/admin/` contains many legacy debug and check endpoints (`debug-*`, `check-*`, `test-*`, `run-migration`). Don't use them as patterns, and don't add new ones.
- Additional docs (mostly Hebrew) are in `docs/`: setup (email, storage, assignments), guides (auth, roles, bulk import, email broadcast), and security.
