---
title: "Pavani workspace foundation: app role, dev branch, enquiries, WhatsApp tags and photos"
author: Oliver
date: 2026-11-27
branch: feat/workspace-foundation
cost: { minutes: 24, tokens: 261738 }
id: l-0c992817
scope: repo
status: active
src: agent
touches:
  - db/migrations/0002_app_role.sql
  - components/site/LeadTracking.tsx
  - app/api/enquiry/route.ts
  - app/api/admin/profile/route.ts
  - app/admin/(panel)/nav.ts
---

## Decided
- The site's database role `pavani_app` is created with SQL (CREATE ROLE ... LOGIN), not with the Neon CLI or console. Roles made there join neon_superuser, which can read and write every table, so the limited grants in the migrations would mean nothing.
- Migrations run on the Neon branch `dev` (parent of every throwaway test branch). `main` is production and stays unmigrated until the owner approves.
- Before this work the website contact form only pretended to send (a 900 ms delay). It now posts to /api/enquiry, which saves the lead and emails pavanirealtyco@gmail.com; either one is enough for success.
- WhatsApp taps are tagged by one site-wide click listener (LeadTracking, capture phase) that adds a PV- reference to any wa.me link, instead of editing each button. That covers links added later and keeps parallel edits to those components from clashing.
- Staff photos are 192px WebP data URLs stored in staff_profiles, because Pavani has no file storage bucket. The profile API only accepts that format, under 80 KB.
- Menu items live in one list (nav.ts), with a `tab` flag for the phone bar, so new modules add one line instead of editing the layout.

## Watch out
- Pavani properties have no buy/stay type. The lead's listing_type holds the project status from Studio (Off-Plan, Ready…).
- components/ServiceWorkerRegistration.tsx unregisters every service worker and clears every cache. An installable /admin app must be excluded there first.

In the code: db/migrations/0002_app_role.sql, lib/listing.ts, components/site/LeadTracking.tsx, lib/attribution.ts, app/api/enquiry/route.ts, app/api/admin/profile/route.ts, app/admin/(panel)/nav.ts.
