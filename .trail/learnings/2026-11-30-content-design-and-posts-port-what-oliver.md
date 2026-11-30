---
title: "Content, Design and Posts port: what tripped us up and why scheduling runs from GitHub"
author: Oliver
date: 2026-11-30
branch: feat/site-previews-media
cost: { minutes: 69, tokens: 1758834 }
id: l-ccffbb67
scope: repo
status: active
src: agent
touches:
  - app/admin/(panel)/nav.ts
  - ".github/workflows/scheduled-jobs.yml"
  - app/admin/(panel)/content/ContentShell.tsx
  - "app/admin/(panel)/content/[type]/[id]/ArticlePreview.tsx"
  - "app/admin/(panel)/content/[type]/[id]/CmsEditor.tsx"
  - "app/admin/(panel)/content/[type]/[id]/MediaPreview.tsx"
  - "app/admin/(panel)/content/[type]/[id]/SanityBodyEditor.tsx"
  - "app/admin/(panel)/content/[type]/[id]/WordEditorDialog.tsx"
  - "app/admin/(panel)/content/[type]/[id]/page.tsx"
  - "app/admin/(panel)/content/[type]/page.tsx"
---

## Decided
- Scheduled work (social posts now, to-do reminders next) runs from one GitHub Actions workflow every 30 minutes that calls /api/cron/run with a short-lived GitHub OIDC token. The user chose this over a Vercel schedule because Pavani is on the Hobby plan, where a schedule runs at most daily, so a post set for 2 pm would go out the next morning. Every job must be safe to run every half hour and claim its own work.
- Pavani's media Worker lives on the personal Cloudflare account that also holds KAARA's, so its address is pavani-media.kaara-realty.workers.dev. The user accepted the "kaara" in the URL for now. A media.pavanirealtyco.com address needs the domain's DNS moved from DirectAdmin to Cloudflare first.
- Properties have no buy/sell/stay type. Library filters, design campaigns and template groups use the project status (Off-Plan, On-Going, Ready) instead.

## Watch out
- react-konva 19.3 needs React 19.3, and npm refuses to install it alongside React 19.2.4. It is pinned to exactly 19.2.5. Don't loosen it to ^ until React is upgraded.
- A `next build` straight after a rebase failed with "next/font/google queries have exactly one entry" 15 times. That's a stale Turbopack cache: delete .next and build again.
- The menu file's doc comment contains a copy of the Shared entry. Inserting "after the Shared line" by plain text search matches the comment too, which is how Mail ended up inside the comment. Anchor to the start of the line.
- The Content editor's field list is generated from the Studio schema. Run npm run cms:schema after any schema change, or the admin editor won't show the new field.

In the code: .github/workflows/scheduled-jobs.yml, app/api/cron/run/route.ts, lib/cronJobs.ts, cloudflare/media/wrangler.toml, lib/cms/types.ts, lib/design/estateTemplates.ts, package.json (react-konva), scripts/build-cms-schema.mjs
