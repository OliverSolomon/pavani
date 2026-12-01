---
title: "Pavani forms: price answers are stored as text, the property search lives with forms, and testing the public endpoint needs a browser user-agent"
author: Oliver
date: 2026-11-28
branch: feat/forms
cost: { minutes: 40, tokens: 777249 }
id: l-95a8d321
scope: repo
status: active
src: agent
touches:
  - app/admin/(panel)/layout.tsx
  - "app/api/auth/[...path]/route.ts"
  - lib/attribution.ts
  - ".env.template"
  - app/(site)/globals.css
  - app/(site)/layout.tsx
  - app/admin/(panel)/AdminNav.tsx
  - app/admin/(panel)/Pipeline.tsx
  - app/admin/(panel)/SignOutButton.tsx
  - app/admin/(panel)/account/PasswordForm.tsx
---

## Decided
- Price and budget questions are their own type ("money"): the visitor picks a currency (KSh or USD by default, from the listing currencies) and the answer is stored as text such as "KSh 45,000,000". Summaries and CSV treat it as text, so it is never averaged across currencies.
- The admin PropertyPicker's search route was missing from the foundation, so the forms branch added it. Its ids are property slugs, which recordLead already understands. Other modules should reuse it rather than add another.
- A form's "notify these people" list is filtered on save to people who can sign in. Empty means everyone with Leads access.
- Responses keep the question ids, so editing a live form's wording keeps old answers matched. Deleting a question hides its answers from summaries and CSV.

## Watch out
- The public submit route answers anything with a bot-like user-agent (curl, wget, headless) with a quiet success and saves nothing. Test it with a browser user-agent.
- The rate limit (10 per 10 minutes per visitor) counts rejected submissions too, so a test run that sends many invalid answers locks the machine out until the next 10-minute boundary.
- Hand-writing a password hash into neon_auth.account does not work. Use the foundation's sign-up toggle method for test logins.

In the code: lib/forms.ts (money type, validateAnswers, summarise, responsesCsv), app/api/admin/properties/route.ts, app/api/forms/[slug]/route.ts, app/api/admin/forms/route.ts (cleanSettings), db/migrations/0008_forms.sql.
