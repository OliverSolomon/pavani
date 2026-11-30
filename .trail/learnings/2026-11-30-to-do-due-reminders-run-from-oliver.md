---
title: "To-do due reminders run from the half-hourly job but send once a day, and a task holder never sees or changes the rest of a to-do"
author: Oliver
date: 2026-11-30
branch: feat/todos
cost: { minutes: 57, tokens: 1285060 }
id: l-f989b63e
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
- Due reminders are one job in the shared half-hourly scheduled run (GitHub Actions calling /api/cron/run), not a schedule of their own. The user wanted reminders once a day, so the job does nothing before 07:00 Nairobi and then claims the day in a small table; later or overlapping runs that day send nothing. The day's claim and each to-do's reminded mark commit together, so a failed run is retried by the next one.
- Each open to-do that is overdue or due within 24 hours is reminded once. Changing its due date clears the mark so it is reminded again.
- Someone who only holds a sub-task sees the parent read-only and only their own tasks. They cannot edit, complete, fill the checklist of, delete or add tasks to the parent, or touch other tasks. Sub-tasks are one level deep, enforced by a database trigger as well as the API (KAARA let an assignee nest tasks under their own task, which the screens never showed).
- First-run categories follow Pavani's Studio listings: the kinds of "New property" are the project status (Off-Plan, On-Going, Ready), because Pavani has no stay/sale/rent split. Picking a listing pre-selects its status as the kind.

## Tried and ruled out
- A Vercel `schedules` entry at 07:00: replaced when the user chose GitHub Actions every 30 minutes for all scheduled work.

## Watch out
- Signing in from the T3 preview pane over plain http does not stick, because Neon Auth's cookies are Secure. The page also never hydrates while the pane is hidden (its Suspense boundary waits for animation frames). Layout checks were done in headless Chrome over its debugging protocol, signing in from inside the page on localhost.

In the code: lib/todos.ts (sendDueReminders, todoAccess, listTodos), db/migrations/0007_todos.sql (todo_reminder_runs, todos_one_level trigger), lib/todoShared.ts (SUGGESTED_CATEGORIES, studioHref), app/api/admin/todos/route.ts.
