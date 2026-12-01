---
title: "Staff accounts get an admin-chosen password, and sharing never creates logins"
author: Oliver
date: 2026-11-28
branch: feat/workspace-foundation
cost: { minutes: 27, tokens: 767229 }
id: l-6ce98c6a
scope: repo
status: active
src: agent
touches:
  - lib/auth/passwords.ts
  - lib/auth/logins.ts
  - app/api/admin/share/route.ts
  - db/migrations/0009_mail_whatsapp_sharing.sql
---

## Decided
- The owner asked that every staff account, on Pavani and on KAARA, is created with an email and a password the admin chooses (or generates) on the Team page. Admins can also set a new password for a member. That signs the member out everywhere. The minimum is 12 characters, and the same rules apply in the browser and on the server.
- Sharing an item with someone who has no login no longer creates a Guest with a temporary password, as KAARA did. They wait under "Invited to edit" on the Team page until a super admin adds them as a Guest with a password.
- The share API reads content titles straight from Sanity, drafts included, so it has no build dependency on the Website thread's CMS code. Design names come from that thread's designs table and simply read as "not found" until its migration has run.
- The seeded super admin is pavanirealtyco@gmail.com, as an ADMIN_EMAILS owner. Its login exists on the Neon dev branch only.

## Tried and ruled out
- Keeping KAARA's random temporary passwords: dropped at the owner's request.

## Watch out
- Neon Auth's admin API refuses staff tools unless the caller's neon_auth role is admin, so owners must have that role on each branch.
- Content sharing and listing view counts both need SANITY_API_WRITE_TOKEN. Without it the share API answers 502.

In the code: lib/auth/passwords.ts (MIN_PASSWORD_LENGTH, generatePassword), lib/auth/logins.ts (ensureLogin, setLoginPassword), app/admin/team-actions.ts (addStaff, setStaffPassword), components/admin/PasswordField.tsx, app/api/admin/share/route.ts.
