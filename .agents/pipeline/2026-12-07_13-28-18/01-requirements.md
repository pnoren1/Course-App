# Requirements — עיצוב מחדש של מייל ברוכים הבאים (Welcome Email Redesign)

## Summary

The welcome email sent to a newly created user (via admin direct creation and bulk user creation) is currently long, heavily styled (gradient background, large header, spacing between blocks), and does not show all details at a glance. The user wants a redesign: a nicer, more modern font (explicitly **not Arial**), a more minimal and compact layout — all details visible at once, clean and clear, since the email contains few details.

Scope is limited to the **visual redesign of the welcome email template** in `lib/services/emailService.ts` (HTML + plain-text parts and subject line where relevant). Sending logic, triggers, and email configuration are unchanged.

## Current State (verified in code)

- Template: `generateWelcomeEmailHTML()` in `lib/services/emailService.ts` (starts ~line 52), called from `sendWelcomeEmail()` (~line 402).
- Callers: `app/api/admin/create-user/route.ts` (line 152), `app/api/admin/bulk-create-users/route.ts`, and the test-email route.
- Data passed: `email`, `userName`, `siteUrl`. The email body shows the user's email and a login CTA (`${siteUrl}/login`). The account password is **not** included in the email and is shown to the admin in the UI instead — this stays as-is.
- Current font stack: `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif` — on Windows/Outlook this falls back to Arial, which is what the user is seeing and rejecting.

## Assumptions

1. "Not Arial" means the rendered font on the user's machine must not be Arial; we will use a modern web-safe/system font stack with a preferred non-Arial primary (e.g. `Segoe UI`/`Tahoma`-free stack or a web font such as Heebo/Assistant via a font link, with a sans-serif fallback that does not lead with Arial). Email-client font support is limited, so the design must degrade gracefully when the preferred font is unavailable.
2. "All details at once" = the entire email fits on one screen without scrolling on a typical desktop email client, with the login details (email + login button) visible in the same viewport as the greeting.
3. The set of details shown remains the current one: greeting with user name, email address (login identifier), and login CTA. No new details (no password, no course info) are added unless already available.
4. Hebrew RTL direction is preserved.
5. Both direct creation and bulk creation use the same `sendWelcomeEmail`, so one template serves both.

## Functional Requirements

1. Redesign the welcome email HTML template in `lib/services/emailService.ts` to a minimal, compact single-view layout: greeting, login details, and CTA visible together without scrolling (target: ≤ ~600px total height, max-width ~480–520px container).
2. Replace the current decorative styling (gradient page background, large gradient header with SVG pattern, success card, emoji-heavy titles, heavy shadows and rounded corners) with a clean flat design: white/near-white background, one subtle accent color, a single prominent login button.
3. Use a modern font stack that does not render as Arial on Windows/Outlook, while remaining web-safe (no reliance on locally installed custom fonts for core readability).
4. Keep the email RTL and in Hebrew, with `dir="rtl"` and UTF-8.
5. Keep displaying: user name, login email, and a link to `${siteUrl}/login`. These remain the only data bindings.
6. Update the plain-text fallback body to match the new concise wording.
7. Do not change the `sendWelcomeEmail` API signature, its callers, the email sending/transport logic, or the `from`/subject behavior (subject may be shortened to match the minimal tone, e.g. removing the ✨ emoji — minor copy change, allowed).
8. Email-client compatibility: the design must render acceptably in Gmail (web/app), Outlook (Windows desktop), and mobile mail clients — table-based or inline-style layout rather than `<style>`-block-dependent styling, since Outlook strips `<style>`.

## Non-Functional Requirements

- **Rendering robustness**: no external images required for comprehension; layout must not break when `<style>` is stripped (Outlook) — inline styles.
- **Deliverability**: keep HTML size small (no base64 SVG backgrounds).
- **Accessibility**: reasonable contrast (WCAG AA) for text on background, and a real text link behind the CTA button for clients that don't render buttons.

## Acceptance Criteria

1. The new HTML template contains no gradient backgrounds, no SVG data-URI patterns, no `box-shadow`-dependent layout, and no large header block; total rendered height on a 1080p desktop client fits within one screen.
2. No occurrence of `Arial` in the primary position of the font stack; on a Windows client the body text renders in a non-Arial font (Segoe UI or web font), with graceful sans-serif fallback.
3. The email displays, in one viewport: greeting with `${userName}`, the login email `${email}`, and a clickable button linking to `${siteUrl}/login`.
4. `dir="rtl"` and `lang="he"` are present; Hebrew text is readable with correct alignment in Gmail and Outlook.
5. All styling critical to layout uses inline styles or table attributes; the email remains fully usable with `<style>` blocks stripped.
6. Plain-text body includes name, email, and the login URL, in 5 lines or fewer.
7. `sendWelcomeEmail` signature and its three call sites (create-user, bulk-create-users, test-email) compile and send successfully; no changes to their logic.
8. Sending a test email via the existing test-email route (or a unit render of `generateWelcomeEmailHTML`) produces valid HTML with all three data bindings substituted (no empty `${...}` placeholders in output).
9. No password or any credential beyond the email address appears in the email.

## Out of Scope

- Changing what triggers the welcome email, or when (sendEmail flag logic).
- Adding the user's password or any additional account details to the email.
- Redesigning the other email templates (bulk/broadcast email, invitation email) — a follow-up can reuse the new style.
- Changing SMTP configuration, `from` address, or deliverability settings (SPF/DKIM).
- i18n: the email stays Hebrew-only.
