---
title: "Google (Search Console, Analytics, Ads) lives in Workspace → Google; Search and Ads use View/Edit/Manage levels"
author: Oliver
date: 2027-01-01
branch: feat/google-workspace
id: l-cb3ce579
scope: repo
status: active
src: agent
touches:
  - lib/auth/roles.ts
  - lib/google/settings.ts
  - lib/google/adFromListing.ts
  - lib/seoRuns.ts
  - app/api/admin/ads/route.ts
  - db/migrations/0012_google.sql
---

## Decided
- One Google connection per site, in the google_connection table (migration 0012, secrets encrypted with ADMIN_ENCRYPTION_KEY), edited only in Workspace → Google, never in Vercel. Sign in with Google (switchable; switching or disconnecting revokes the old token) or upload a service-account key. The OAuth client saved there is also what Mail's Gmail sign-in uses (loadOAuthClients in lib/mail/oauth.ts); GOOGLE_CLIENT_ID/SECRET stay the fallback. Ported from Tumelo.
- Pavani permissions were flat, so Search and Google Ads got levels inside the same permissions array: "ads" is View, "ads:edit" adds Edit, "ads:manage" adds Manage, and permissionsFor fills in the lower levels (withImplied). can(staff, "ads:manage") is the check; the Team group editor shows None/View/Edit/Manage for these two. Admin and Super admin get Manage on both; Marketing gets Edit on both.
- In Ads, anything that can start or raise spend (turning on, budgets, bids, removing, launching live, resuming a keyword) needs Manage. Edit adds keywords and exclusions, pauses keywords and creates ads and campaigns, always paused. Managing either Search or Ads may manage the shared Google account; Search Console and GA4 fields need Manage on Search, Ads fields Manage on Ads.
- Crawl check history comes from daily_job_runs rather than a table of its own. "Run check now" records under job 'seo-health:manual' (one row per Nairobi day, the latest manual run) because the scheduled run claims (seo-health, day) first: a manual run under that key would make the 08:00 run skip as "already ran today".
- Ad drafts (lib/google/adFromListing.ts) read the Sanity listing: beds and baths from details ("3 BR | 4 BA"), type from propertyType, status Off-Plan/On-Going/Ready, district and county. A listing without a price says "price on request" and never gets a figure; prices are rounded down in "From …" headlines.

## Watch out
- Pavani has no unlayered `button { color: inherit }` rule, so Tumelo's light-text-on-dark-button fix does not apply here.
