# Technical Design — עיצוב מחדש של מייל ברוכים הבאים

## Overview

This change replaces the body of the welcome email template in `lib/services/emailService.ts` with a compact, flat, table-based, inline-styled HTML email. All sending logic, callers, and transport stay untouched. The only structural refactor is extracting the HTML generation into a standalone exported pure function so it can be unit-tested without a SMTP connection; `sendWelcomeEmail` calls it exactly as before.

Technology stack (locked): TypeScript, nodemailer 7, Next.js 16 App Router, Vitest 4 for tests. No new dependencies.

## Current state (verified)

- `lib/services/emailService.ts` (651 lines): `EmailService` class with private `generateWelcomeEmailHTML(data: WelcomeEmailData)` (line ~52) and `sendWelcomeEmail(data)` (~line 402). The current HTML is a single-page React-like styled document: gradient page background, gradient header with an SVG data-URI pattern, success card with shimmer animation, gradient text, flexbox info rows — all in a `<style>` block that Outlook strips, which is why Outlook/Windows renders it in Arial with a broken, sparse layout.
- Callers (unchanged by this work): `app/api/admin/create-user/route.ts:152`, `app/api/admin/bulk-create-users/route.ts:179`, `app/api/admin/test-email/route.ts` (PUT handler).
- `WelcomeEmailData` = `{ email, userName, siteUrl }`. No password is ever in the email.
- No existing tests for emailService; the only service test is `lib/services/lessonService.test.ts` (colocated `.test.ts` pattern). `npm test` runs `vitest --run`.

## Key decisions

### 1. Extract a pure render function (for testability)

Replace the private method with a module-level exported function, colocated above the class:

```ts
export function generateWelcomeEmailHTML(data: WelcomeEmailData): string
export function generateWelcomeEmailText(data: WelcomeEmailData): string
```

`WelcomeEmailData` is currently a private interface; move it above the class and `export` it. `sendWelcomeEmail` becomes:

```ts
from: `"קורס AWS - פלטפורמת למידה" <${config.user}>`,   // unchanged
to: data.email,
subject: 'ברוכים הבאים לקורס AWS',                       // shortened, no ✨ emoji
html: generateWelcomeEmailHTML(data),
text: generateWelcomeEmailText(data),
```

The class method `this.generateWelcomeEmailHTML` is deleted. No caller of `sendWelcomeEmail` changes — signature, return type (`Promise<boolean>`), and swallow-error behavior (`console.error` + `return false`) stay identical, because create-user and bulk-create-users both treat a `false` result as non-fatal (verified: they log a warning and continue user creation).

### 2. Font strategy

Two mechanisms, in this order:

1. **Web font**: `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Heebo:wght@400;600;700&display=swap">` in `<head>`. Heebo is a modern Google Hebrew font, supported by Apple Mail and Gmail (Gmail has supported `<link>`-embedded webfonts since 2016; Outlook strips it).
2. **Fallback stack** (inline on every text element): `font-family: 'Heebo', 'Segoe UI', 'Helvetica Neue', Helvetica, Arial, sans-serif;` — with the explicit note that **Arial appears only in the last-but-one position**, never primary. On Windows where the webfont is stripped (Outlook desktop), the render falls to Segoe UI, which is the native modern Windows font and not Arial. On clients that render neither, the generic sans-serif applies.

Invariant: the word `Arial` never occupies the first position of any `font-family` declaration in the new template (requirement AC2). The template is the sole place fonts are declared, so the invariant is owned by the render function and enforced by a unit test (regex check on the emitted HTML).

### 3. Layout — one screen, table-based, inline styles

Structure (all `<table role="presentation">`, all styles inline, no `<style>` block needed at all, no gradients, no SVG, no box-shadow, no `::before`, no animations, no flexbox):

```
outer table, width 100%, background #f4f4f5, padding 24px
└─ inner card table, width 480px (max, via width attr), background #ffffff,
   border-radius 10px, 1px solid #e4e4e7, cellpadding-style padding 28px
   ├─ Row 1: small brand line — "קורס AWS" in 12px accent color #4f46e5, font-weight 600
   ├─ Row 2 (16px gap): heading — "ברוכים הבאים, {userName} 👋" 20px, #18181b, weight 700
   ├─ Row 3 (8px gap): one-line subtext — "החשבון שלך מוכן. מתחברים ומתחילים ללמוד." 14px, #52525b
   ├─ Row 4 (16px gap): details strip — a single 1-row table, background #fafafa,
   │  radius 8px, padding 12px 16px, one line: label "מייל:" (#71717a, 13px)
   │  followed by value {email} (#18181b, 14px, weight 600, dir="ltr" + unicode-bidi:embed
   │  so the address reads correctly inside RTL text)
   ├─ Row 5 (16px gap): CTA — bulletproof table button: <a> with inline
   │  background #4f46e5, color #ffffff, padding 12px 28px, radius 8px,
   │  font-weight 600, font-size 15px, href="${siteUrl}/login" —
   │  "כניסה לפורטל →"
   ├─ Row 6 (12px gap): plain-text fallback link, 12px #71717a:
   │  "לא עובד הכפתור? כניסה ישירה: ${siteUrl}/login" (also serves clients
   │  that don't render buttons — accessibility requirement)
   └─ Row 7 (24px gap, top border 1px #f0f0f1): footer one line 11px #a1a1aa:
      "מייל אוטומטי · אין להשיב"
```

Estimated total height: ~300–340px at 480px width, well under the ≤600px target. `<html dir="rtl" lang="he">`, `<meta charset="UTF-8">`, viewport meta kept. Email address and button share the viewport with the greeting by construction (single compact card).

Colors: single accent #4f46e5 (indigo, same brand hue the old template used, so no visual brand break), neutrals from the Tailwind-ish zinc scale already used across the app. Text contrast: #18181b on #ffffff ≈ 17:1, #ffffff on #4f46e5 ≈ 7:1 — both WCAG AA.

`siteUrl` and `email` are interpolated into `href`/text. The existing service already has an `escapeHtml` helper used in `sendRevisionRequiredEmail` (line ~630); extract that helper to module scope (shared, exported or file-local) and apply it to `data.userName` and `data.email` in the new template to prevent HTML injection via the admin-provided name (the route passes `finalUserName` which is free-text). `siteUrl` comes from env; still pass it through `encodeURI`-safe escaping (escapeHtml is sufficient; it contains no `&<>` normally). Invariant (no injected markup in email body) is owned by the render function, verified by a unit test that passes `userName: '<script>x</script>'` and asserts the output contains `&lt;script&gt;`.

### 4. Plain-text body

```
שלום {userName},
ברוכים הבאים לקורס AWS. החשבון שלך מוכן.
מייל: {email}
כניסה: {siteUrl}/login
```

Four lines, meets AC6 (≤5).

### 5. Files to modify

Only `lib/services/emailService.ts`:

- Move `WelcomeEmailData` out of the private scope, export it.
- Add module-scope `escapeHtml` (moved from inside `sendRevisionRequiredEmail`, which now uses the shared one — behavior identical).
- Add exported `generateWelcomeEmailHTML` and `generateWelcomeEmailText`.
- Rewrite `sendWelcomeEmail` body as shown above (subject, html, text). `from`/`to` unchanged.
- Delete the old private `generateWelcomeEmailHTML` method. Nothing else in the file references it (verified: only `sendWelcomeEmail` calls it).
- `generateBulkEmailHTML` and the other templates are left untouched (explicitly out of scope).

New file: `lib/services/emailService.test.ts` (colocated, matching `lessonService.test.ts` pattern).

No API routes, no components, no env, no package.json changes.

### 6. Error handling

Nothing new can fail at runtime that doesn't already:

- **Render failure** (`generateWelcomeEmailHTML` throwing, e.g. on nullish `userName`): the function guards with `data.userName ?? ''` / `data.email ?? ''` defaults, so it cannot throw on missing fields. If it somehow throws, the existing `try/catch` in `sendWelcomeEmail` catches it, logs via `console.error` (server-side, route-level visibility preserved by the callers' own `console.warn`), and returns `false` — the same recoverable, non-fatal path as an SMTP failure today. No change to caller behavior.
- **SMTP failure**: unchanged — caught, logged, `false` returned; user creation proceeds (verified in `create-user/route.ts`: comment "לא נכשיל את כל התהליך אם המייל לא נשלח").
- **Webfont fetch failure**: irrelevant — it's a client-side `<link>`; absence just falls to Segoe UI. Non-fatal by design, not logged.
- **HTML size**: ~3.5KB, no base64 payloads, deliverability unaffected.

### 7. Input validation (render function)

| Input | Type | Required | Validation | On failure |
|---|---|---|---|---|
| `data.email` | string | yes | rendered escaped; no format check (route already validated) | coerced to `''` guard only; never throws |
| `data.userName` | string | yes | rendered escaped (injection-safe) | `?? ''` guard |
| `data.siteUrl` | string | yes | appended as `href` value, escaped; also duplicated as visible text in fallback line | `?? ''` guard |

The render function is a pure formatter and deliberately does no format validation — email format is validated upstream in `create-user/route.ts` (zod/regex on the request body), and the service layer's job is only to never emit unescaped markup.

### 8. Testability

- **Unit** (`lib/services/emailService.test.ts`, pure function, no mocking needed): output contains `dir="rtl"` and `lang="he"`; contains all three bindings (`userName`, `email`, `${siteUrl}/login`) with no leftover `${` placeholder; escaped-injection test; no `linear-gradient` / `data:image/svg` / `box-shadow` substrings; `Arial` not in first font position; plain-text ≤ 5 lines and contains the URL; total HTML size < 8KB.
- **Integration (manual)**: `PUT /api/admin/test-email` with `{ testEmail, testUserName }` sends the real email; inspect in Gmail web, Outlook desktop, and a mobile client for one-screen rendering and RTL.

### 9. Edge cases

- Hebrew name with English characters or digits: escaped normally; no direction issue since name sits inside RTL text.
- Email address inside RTL line: wrapped in `<span dir="ltr" style="unicode-bidi: embed;">` so it doesn't get reordered.
- `siteUrl` with trailing slash: produces `${siteUrl}/login` → possible `//login`; guard with `siteUrl.replace(/\/+$/, '')` inside the render function before composing the URL.
- Very long email (60+ chars): the 480px card allows wrapping (`word-break: break-word` on the value cell); layout stays one card, just taller.
- Outlook stripping `<link>` (webfont): fallback stack covers it; no layout depends on the font loading.
- Gmail clipping at 102KB: irrelevant at ~3.5KB.

## Responses to design review findings

No review exists yet in this run (`design-review.json` absent from the run directory) — this is the initial design, not a revision.
