# Supabase Query Rules

## Row limit (critical)

Supabase/PostgREST returns **at most 1000 rows** by default when a query has no `.range()`/`.limit()`. An unbounded list query silently truncates at 1000 rows, which corrupts both the displayed list and any count derived from `data.length`.

Rules:

- Never query an unbounded table (e.g. `assignment_submissions`) without `.range()` or `.limit()`.
- Never compute totals from the fetched rows. Get the exact count from a separate head-count query: `.select('id', { count: 'exact', head: true })` with the same filters, and paginate the data query separately.
- Client components should not build large admin lists by querying `rlsSupabase` directly and joining in JS. Consume the admin API route (`app/api/admin/...`) via `authenticatedFetch`, with server-side filters and pagination. The submissions page (`app/admin/submissions/page.tsx` + `app/api/admin/submissions/route.ts`) is the reference implementation: page/limit params, server-side filters (status, assignment, organization, group, dates, text search), exact per-status counts for the stat cards, and a pagination bar in the UI.
- For on-demand full exports (CSV), allow a higher limit behind an explicit flag (the submissions route accepts `export=1` with a 5000-row cap) instead of raising the normal cap.

## Embedded joins and foreign keys

Not every conceptual relation exists as a foreign key in the schema. In particular, `assignment_submissions` has **no FK relationship to `user_profile` or `assignments`**, so embedded selects like `user_profile!assignment_submissions_user_id_fkey(...)` fail at runtime with `PGRST200` ("Could not find a relationship").

Rules:

- Do not guess FK names or use `!hint` syntax unless the constraint is verified to exist.
- Where no FK exists, fetch the related rows separately (`.in(...)` on the collected ids) and join manually server-side, as the submissions GET route does for assignments and user profiles.
- `user_profile` **does** support embedding `organization:organizations(id, name)` and `group:groups(id, name)`; `assignment_submissions` **does** support embedding `submission_files(count)`.

## PostgREST text filters

`.or('a.ilike.x,b.ilike.x')` parses commas and parentheses as filter syntax. Sanitize user search input (strip `,()` characters) before interpolating it into `.or()` or `.ilike()` patterns.
