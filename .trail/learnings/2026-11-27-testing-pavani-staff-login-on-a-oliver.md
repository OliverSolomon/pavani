---
title: "Testing Pavani staff login on a throwaway branch, and WhatsApp link encoding"
author: Oliver
date: 2026-11-27
branch: feat/workspace-foundation
cost: { minutes: 13, tokens: 358119 }
id: l-9c58ec46
scope: repo
status: active
src: agent
touches:
  - lib/attribution.ts
  - "app/api/auth/[...path]/route.ts"
---

## Decided
- Password test accounts on a throwaway Neon branch are made by turning sign-up on for that branch only, posting to its Neon Auth sign-up endpoint, and turning sign-up off again. The test owner then gets the auth admin role, so the Team page can create the other test logins.
- WhatsApp message text is rebuilt with encodeURIComponent, not URLSearchParams, which writes spaces as '+' and WhatsApp can show them literally.

## Tried and ruled out
- `neon neon-auth user create` for test accounts: it has no password option, so the account cannot sign in with a password.

## Watch out
- Staff sign-in needs the catch-all auth route that forwards /api/auth/* to Neon Auth. Without it the login form silently does nothing.
- Hidden preview tabs time out on screenshots and waits. Layout checks were done by measuring scrollWidth in iframes at 375px and 1280px instead.

In the code: app/api/auth/[...path]/route.ts, lib/attribution.ts (tagWhatsAppLink), `neon neon-auth config email-password update --branch test/<name> --no-disable-sign-up` then `--disable-sign-up`, `neon neon-auth user set-role <id> --roles admin`.
