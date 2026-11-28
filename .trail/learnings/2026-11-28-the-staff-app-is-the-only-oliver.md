---
title: "The staff app is the only install target; the public site's manifest and home-screen icon are kept out of /admin"
author: Oliver
date: 2026-11-28
branch: feat/pwa-notifications
cost: { minutes: 23, tokens: 633805 }
id: l-4ac9236f
scope: repo
status: active
src: agent
touches:
  - app/admin/(panel)/nav.ts
  - app/admin/(panel)/shared/SharedApp.tsx
  - app/admin/(panel)/shared/Thumb.tsx
  - app/admin/(panel)/shared/Viewer.tsx
  - app/admin/(panel)/shared/page.tsx
  - app/admin/(panel)/shared/sheets.tsx
  - app/admin/(panel)/shared/upload.ts
  - app/admin/share-target/route.ts
  - app/api/admin/inbox/route.ts
  - app/api/admin/properties/route.ts
---

## Decided
- Pavani's installable app is the staff workspace only, scoped to /admin/. The public site keeps a manifest (name, icons, crimson theme colour) but with display "browser", so browsers never offer it as an app that competes with the staff one.
- The public manifest is a route linked only from the (site) layout, not the app/manifest.ts file convention. A file-convention manifest is linked on every route, /admin included, and file-based metadata beats a layout's `metadata.manifest`, so the staff manifest would never have been linked. Its scope "/" would also have swallowed /admin into the public app.
- The apple-icon file moved into the (site) route group for the same reason: iPhone home screens use apple-touch-icon, not the manifest icons, and a root apple-icon file overrides the admin layout's own. The staff app's icon is the cream monogram on the workspace ink, so it is told apart from the crimson public icon.
- The push payload carries the person's unread count so the worker can set the home-screen badge number; opening the app clears it.

## Tried and ruled out
- Testing the share hand-off from the page that first registered the worker: that page is not controlled until a reload, so the POST reaches the server fallback route (files give ?incoming=failed). Reload once, then test.

## Watch out
- In a hidden preview tab the Shared page never leaves its Suspense fallback and sheets freeze mid-animation, so the incoming handler cannot be exercised there; check the worker side with fetches instead.
- A fake push endpoint is a cheap end-to-end check: subscribe, send the test notification, and the 404 from the push service makes notify delete the row. An empty push_subscriptions afterwards means insert, send and delete all worked as pavani_app.
- On Windows, `npm ci` fails with EPERM while `next start` from the same worktree is running (it holds the SWC binary). Stop the server, including its child node process, first.

In the code: app/site.webmanifest/route.ts, app/(site)/apple-icon.png, app/admin/(panel)/layout.tsx (metadata.manifest), public/admin.webmanifest, public/admin-sw.js, components/admin/push.ts, components/admin/PwaClient.tsx, components/admin/WelcomeFlow.tsx, lib/notify.ts (badge), db/migrations/0005_push.sql, next.config.ts (worker headers).
