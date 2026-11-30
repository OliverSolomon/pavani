---
title: "Pavani forms: link names follow the form name with a history table, preview is a real page in an iframe, and price answers are stored as text"
author: Oliver
date: 2026-11-30
branch: feat/forms
cost: { minutes: 34, tokens: 589677 }
id: l-ad209818
scope: repo
status: active
replaces: l-95a8d321
src: agent
touches:
  - "app/(site)/forms/[slug]/page.tsx"
  - app/admin/(panel)/forms/FormsHome.tsx
  - "app/admin/(panel)/forms/[id]/FormEditor.tsx"
  - "app/admin/(panel)/forms/[id]/page.tsx"
  - app/admin/(panel)/forms/page.tsx
  - app/admin/(panel)/nav.ts
  - app/api/admin/forms/route.ts
  - "app/api/forms/[slug]/route.ts"
  - db/migrations/0008_forms.sql
---

## Decided
- Form links are the slugified form name, with -2, -3 when taken. No random suffix. Every name a form has ever had lives in form_slugs (primary key on slug), so uniqueness covers old names too and the database, not the app, settles races: create and save claim the name with INSERT ... ON CONFLICT inside a transaction and retry up to 3 times.
- A save keeps the current link while it still fits the name (base or base-N), so editing a title's punctuation does not churn links. Renaming the form moves the link; the old name stays in form_slugs, the public page 308-redirects it (keeping ?src) and the submit API still accepts it, so printed QR codes keep working.
- settings.customSlug marks a link typed by hand; without it the link follows the title on every save.
- Layout ("page" or "single") is a per-form setting. Review templates default to one question at a time.
- Preview is the real admin route /admin/forms/[id]/preview rendered in an iframe and fed unsaved edits by postMessage, so phone breakpoints are exact. Preview never fetches the submit API, so drafts can be tried and nobody is notified.
- The property search route now belongs to the Shared inbox branch: id is the Sanity _id and there is a slug field. Forms store property.slug in property_slug, which recordLead understands.
- Price and budget questions are their own type ("money"), stored as text like "KSh 45,000,000" and never averaged across currencies.
- A form's notify list is filtered on save to people who can sign in; empty means everyone with Leads access. Responses keep question ids, so rewording a live form keeps old answers matched.

## Tried and ruled out
- A unique index on forms.slug alone: it cannot reserve old names, so a new form could take a renamed form's old link and printed QR codes would open the wrong form.

## Watch out
- The site's floating WhatsApp button and social rail are hidden on form pages by scoped CSS inside FormScreen, not by editing WhatsAppFab.
- The public submit route answers bot-like user-agents (curl, headless) with a quiet success and saves nothing. Test with a browser user-agent.
- The rate limit (10 per 10 minutes) counts rejected submissions, so many invalid test sends lock you out until the next 10-minute boundary.
- Hand-writing a password hash into neon_auth.account does not work. Use the sign-up toggle method for test logins.

In the code: lib/formSlugs.ts (claimSlug, formBySlug, candidates), db/migrations/0008_forms.sql (form_slugs), app/api/admin/forms/route.ts (withSlugRetry, fitsBase), app/(site)/forms/[slug]/page.tsx (permanentRedirect), components/forms/FormScreen.tsx, app/admin/(preview)/forms/[id]/preview/, lib/formPreview.ts, app/admin/(panel)/forms/[id]/builder.tsx.
