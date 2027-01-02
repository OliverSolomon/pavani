import "server-only";
import { getPool } from "@/lib/db";
import type { Todo, TodoCategory } from "@/lib/todoShared";

export * from "@/lib/todoShared";

export function db() {
  const pool = getPool();
  if (!pool) throw new Error("The database is not configured.");
  return pool;
}

export async function listCategories(): Promise<TodoCategory[]> {
  const { rows } = await db().query("SELECT id, name, color, icon, kinds, checklist, publish_hint, sort FROM todo_categories ORDER BY sort, created_at");
  return rows.map((row) => ({ id: row.id, name: row.name, color: row.color, icon: row.icon, kinds: row.kinds, checklist: row.checklist, publishHint: row.publish_hint, sort: row.sort }));
}

/**
 * What this person may see:
 *  - to-dos they created or are assigned to, with every sub-task;
 *  - for a sub-task given to them, the parent (marked partial) and only their own sub-tasks.
 * Super admins ("all") see everything.
 */
export async function listTodos(email: string, all = false): Promise<Todo[]> {
  const { rows } = await db().query(
    `WITH mine AS (
       SELECT t.id, t.parent_id FROM todos t
        WHERE $2 OR t.created_by = $1 OR EXISTS (SELECT 1 FROM todo_assignees a WHERE a.todo_id = t.id AND a.email = $1)
     ),
     visible AS (
       SELECT id, false AS partial FROM mine
       UNION
       SELECT c.id, false FROM todos c WHERE c.parent_id IN (SELECT id FROM mine WHERE parent_id IS NULL)
       UNION
       SELECT m.parent_id, true FROM mine m
        WHERE m.parent_id IS NOT NULL AND m.parent_id NOT IN (SELECT id FROM mine)
     )
     SELECT t.*, bool_and(v.partial) AS partial,
            COALESCE(ARRAY(SELECT a.email FROM todo_assignees a WHERE a.todo_id = t.id ORDER BY a.created_at), '{}') AS assignees
       FROM todos t JOIN visible v ON v.id = t.id
      GROUP BY t.id
      ORDER BY (t.status = 'done'), t.due_at NULLS LAST, t.sort, t.created_at DESC
      LIMIT 1000`,
    [email, all]
  );
  return rows.map((row) => ({
    id: row.id,
    parentId: row.parent_id,
    title: row.title,
    notes: row.notes,
    categoryId: row.category_id,
    kind: row.kind,
    status: row.status,
    priority: row.priority,
    dueAt: row.due_at ? new Date(row.due_at).toISOString() : null,
    tags: row.tags,
    propertyId: row.property_id,
    propertyTitle: row.property_title,
    dealRef: row.deal_ref,
    checklist: row.checklist ?? {},
    checklistDef: Array.isArray(row.checklist_def) ? row.checklist_def : null,
    publishHint: typeof row.publish_hint === "boolean" ? row.publish_hint : null,
    createdBy: row.created_by,
    completedBy: row.completed_by,
    completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    assignees: row.assignees,
    partial: Boolean(row.partial),
  }));
}

export interface TodoAccess {
  parentId: string | null;
  /** May change it: creator, assignee, or (for a sub-task) the parent's creator or an assignee of the parent. */
  edit: boolean;
  /** May delete it: creator, or the parent's creator for a sub-task. */
  remove: boolean;
}

/**
 * One query for what this person may do with a to-do; null when it does not exist.
 * A person who only holds a sub-task gets nothing on the parent or on its other sub-tasks.
 */
export async function todoAccess(email: string, id: string, all = false): Promise<TodoAccess | null> {
  const { rows } = await db().query<{ parent_id: string | null; edit: boolean; remove: boolean }>(
    `SELECT t.parent_id,
            ($3 OR t.created_by = $1
               OR EXISTS (SELECT 1 FROM todo_assignees a WHERE a.todo_id = t.id AND a.email = $1)
               OR EXISTS (SELECT 1 FROM todos p WHERE p.id = t.parent_id
                            AND (p.created_by = $1 OR EXISTS (SELECT 1 FROM todo_assignees a WHERE a.todo_id = p.id AND a.email = $1)))) AS edit,
            ($3 OR t.created_by = $1
               OR EXISTS (SELECT 1 FROM todos p WHERE p.id = t.parent_id AND p.created_by = $1)) AS remove
       FROM todos t WHERE t.id = $2`,
    [email, id, all]
  );
  const row = rows[0];
  return row ? { parentId: row.parent_id, edit: row.edit, remove: row.remove } : null;
}

const NAIROBI: Intl.DateTimeFormatOptions = { timeZone: "Africa/Nairobi" };
export const nairobiTime = (date: Date, options: Intl.DateTimeFormatOptions) => date.toLocaleString("en-GB", { ...options, ...NAIROBI });

/** The reminder hour, in Nairobi time. The first scheduled run at or after it sends that day's reminders. */
export const REMINDER_HOUR = 7;

/** Today's date (YYYY-MM-DD) and hour in Nairobi. */
function nairobiClock(now: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((part) => [part.type, part.value])
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

type DueRow = { id: string; title: string; due_at: Date; created_by: string; parent_id: string | null; property_title: string | null; emails: string[] };

/**
 * Daily due reminders. The shared scheduled job calls this every 30 minutes; it only sends on the first
 * run at or after 07:00 Nairobi each day, claimed in todo_reminder_runs so overlapping or repeated runs
 * send nothing. Each open to-do that is overdue or due within 24 hours is reminded once (todos.reminded_at),
 * and reminded again only after its due date changes (the API clears reminded_at then).
 * Assignees get it, or the creator when nobody is assigned. The day's claim and the reminded_at marks
 * commit together, so a failed run leaves the day unclaimed for the next run to retry.
 */
export async function sendDueReminders(now = new Date()) {
  const { day, hour } = nairobiClock(now);
  if (hour < REMINDER_HOUR) return { sent: 0, skipped: "before 07:00 Nairobi" };

  const client = await db().connect();
  let rows: DueRow[] = [];
  try {
    await client.query("BEGIN");
    const claim = await client.query("INSERT INTO todo_reminder_runs (day) VALUES ($1) ON CONFLICT DO NOTHING RETURNING day", [day]);
    if (!claim.rowCount) {
      await client.query("ROLLBACK");
      return { sent: 0, skipped: "already sent today" };
    }
    ({ rows } = await client.query<DueRow>(
      `UPDATE todos t SET reminded_at = now()
        WHERE t.status = 'open' AND t.due_at IS NOT NULL AND t.due_at < now() + interval '24 hours' AND t.reminded_at IS NULL
        RETURNING t.id, t.title, t.due_at, t.created_by, t.parent_id, t.property_title,
          COALESCE(ARRAY(SELECT a.email FROM todo_assignees a WHERE a.todo_id = t.id), '{}') AS emails`
    ));
    await client.query("UPDATE todo_reminder_runs SET reminders = $2 WHERE day = $1", [day, rows.length]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  const { notify } = await import("@/lib/notify");
  for (const row of rows) {
    const overdue = row.due_at.getTime() < Date.now();
    const when = nairobiTime(row.due_at, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    await notify(row.emails.length ? row.emails : [row.created_by], {
      kind: "todo.due",
      title: `${overdue ? "Overdue" : "Due soon"}: ${row.title}`,
      body: [overdue ? `Was due ${when}` : `Due ${when}`, row.property_title].filter(Boolean).join(" · "),
      link: `/admin/tasks?todo=${row.parent_id ?? row.id}`,
      meta: { id: row.id },
    });
  }
  return { sent: rows.length, day };
}
