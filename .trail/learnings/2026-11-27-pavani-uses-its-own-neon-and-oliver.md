---
title: "Pavani uses its own Neon organisation and Vercel project, never Kaara's or WHRD-Hub's"
author: Oliver
date: 2026-11-27
branch: feat/workspace-foundation
cost: { minutes: 1, tokens: 1173 }
id: l-7e90dd8c
scope: repo
status: active
src: agent
touches:
  - ".env.template"
---

## Decided
- Pavani's database and Neon Auth live in a dedicated "Pavani" organisation, reached through the separate `pavani` Neon CLI profile. That profile signs in as the same person as Kaara's, but the org keeps Pavani's projects, billing and members apart.
- Pavani's env vars live in the existing `pavani` Vercel project under the oliversolomon account, reached through a separate Vercel config folder.

## Tried and ruled out
- Putting the project in the Kaara, Gam!n3 or Enigma orgs: they hold other clients' or personal work.
- The default Neon and Vercel logins on this machine: they belong to WHRD-Hub.

## Watch out
- The Neon API and CLI cannot create organisations. A new org has to be made in the console.
- The Neon MCP plugin may be signed in to a different account. Confirm which one before using it for Pavani; use the CLI with the pavani profile instead.
- `neon login --profile pavani` fails until the profile exists: run `neon profile create pavani` first.

In the code: .env.template (database and auth variables), `neon <cmd> --profile pavani`, `vercel <cmd> --global-config ~/.vercel-pavani`.
