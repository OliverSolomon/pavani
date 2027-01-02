---
title: No Sign in with Google anywhere; staff get set-password links and can request access
author: Oliver
date: 2027-01-02
branch: invite-links
id: l-3a292ac4
scope: repo
status: active
src: agent
touches:
  - lib/auth/invites.ts
  - app/admin/team-actions.ts
  - db/migrations/0015_invites_access_requests.sql
  - lib/google/settings.ts
  - lib/mail/oauth.ts
  - app/api/access-request/route.ts
  - app/api/set-password/route.ts
---

## Decided
- The owner removed "Sign in with Google" everywhere because of Google's app verification steps. Workspace → Google connects only with a service account key (the oauth_* columns of google_connection are cleared by migration 0015 and no longer read), Mail connects Gmail with an app password over IMAP/SMTP (Microsoft 365 sign-in stays), and the Neon Auth "google" social provider was deleted on the main and dev branches. GOOGLE_CLIENT_ID/SECRET are no longer read.
- Adding a person defaults to "Email them a link to set their password"; "Set a password myself" stays as the second option. "Send a new link" on the Team page is both the invite resend and the password reset, limited to 5 per person per hour, and makes older links stop working. The link is always shown once with Copy and Share on WhatsApp (Web Share API on touch devices, wa.me elsewhere), because the email may not arrive.
- Tokens are 32 random bytes; only their SHA-256 is stored in password_tokens, valid 72 hours, single use.
- The website role pavani_app still has no access to neon_auth. Two SECURITY DEFINER functions owned by neondb_owner do the login work: staff_login_create (only for emails in staff_users, never changes an existing login) and staff_password_redeem (checks and spends the token, sets the better-auth scrypt hash, verifies the email, deletes that user's sessions, all in one transaction).
- /admin/request-access stores requests in access_requests (one pending per email), notifies everyone with Team ("access.request" notification kind) and creates a to-do "Access request: Name (email)" assigned to them, created_by 'website', with the Team link in its notes. Approving opens Add person prefilled on Guest; confirming marks the request approved and closes the to-do. The public answer is always the same, so it never shows who is already staff.

## Tried and ruled out
- Creating invite logins through the auth service's admin API: it needs an admin's session, which the public set-password page does not have, so the DB functions handle both create and redeem.

## Watch out
- better-auth is now a direct dependency (pinned to the version @neon/auth uses) so `hashPassword` can be imported from "better-auth/crypto".
- Without MAIL_FROM on a Mailtrap-verified domain, mail goes from the demo sender and reaches only the Mailtrap account owner, so invite emails to other people do not arrive; the copy/WhatsApp link is the way in until then.
