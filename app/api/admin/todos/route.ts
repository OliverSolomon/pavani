import { after } from "next/server";
import { adminFromRequest, audit } from "@/lib/auth/admin";
import { notify } from "@/lib/notify";
import { listPeople } from "@/lib/people";
import { checklistFor, db, itemDone, listCategories, listTodos, nairobiTime, todoAccess, type ChecklistItem, type ChecklistType } from "@/lib/todos";
import { can, type StaffRole } from "@/lib/auth/roles";
import { TODO_TEMPLATES } from "@/lib/todoTemplates";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clip = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);
const CHECK_TYPES: ChecklistType[] = ["check", "text", "number", "photos", "link", "date"];
const DENIED = "You cannot change this to-do.";
/** Super admins see and change every to-do; admins and super admins manage categories. */
const seesAll = (role: StaffRole) => role === "super_admin";
const managesCategories = (role: StaffRole) => role === "super_admin" || role === "admin";
const link = (id: string) => `/admin/tasks?todo=${id}`;

function cleanChecklist(raw: unknown, kinds: string[]): ChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.slice(0, 40).flatMap((item, index) => {
    const label = clip(item?.label, 120);
    if (!label) return [];
    let id = clip(item.id, 40)?.replace(/[^\w-]/g, "") || `item-${index}`;
    while (seen.has(id)) id = `${id}-${index}`;
    seen.add(id);
    const type: ChecklistType = CHECK_TYPES.includes(item.type) ? item.type : "check";
    return [{
      id,
      label,
      type,
      required: Boolean(item.required),
      kinds: Array.isArray(item.kinds) ? item.kinds.map((kind: unknown) => String(kind)).filter((kind: string) => kinds.includes(kind)) : [],
      ...(type === "photos" ? { min: Math.max(1, Math.min(50, Number(item.min) || 1)) } : {}),
    }];
  });
}

function cleanValue(value: unknown) {
  if (typeof value === "string") return value.slice(0, 2000);
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  return null;
}

export async function GET(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return json({ error: "Unauthorized" }, 401);
  try {
    const [todos, categories, people] = await Promise.all([listTodos(staff.email, seesAll(staff.role)), listCategories(), listPeople()]);
    return json({
      todos,
      categories,
      people: people.map(({ email, name, avatarUrl, title }) => ({ email, name, avatarUrl, title })),
      me: staff.email,
      canManage: managesCategories(staff.role),
      seesAll: seesAll(staff.role),
      contentEditor: can(staff, "content"),
      templates: managesCategories(staff.role) ? TODO_TEMPLATES : [],
    });
  } catch (error) {
    console.error("To-dos could not be loaded:", error);
    return json({ error: "To-dos could not be loaded." }, 503);
  }
}

export async function POST(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return json({ error: "Unauthorized" }, 401);
  const me = staff.email;
  const all = seesAll(staff.role);
  const body = await request.json().catch(() => ({}));

  try {
    switch (body.op) {
      case "save": {
        const title = clip(body.title, 200);
        if (!title) return json({ error: "Give the to-do a title." }, 400);
        const id = body.id ? String(body.id) : null;
        let parentId: string | null = null;
        if (id) {
          const access = UUID.test(id) ? await todoAccess(me, id, all) : null;
          if (!access?.edit) return json({ error: DENIED }, 403);
          parentId = access.parentId;
        } else if (body.parentId) {
          parentId = String(body.parentId);
          const parent = UUID.test(parentId) ? await todoAccess(me, parentId, all) : null;
          if (!parent?.edit) return json({ error: "You cannot add tasks to this to-do." }, 403);
          if (parent.parentId) return json({ error: "A task cannot have its own tasks." }, 400);
        }

        // Category and kind belong to top-level to-dos; a kind must be one of the category's.
        const categories = parentId ? [] : await listCategories();
        const category = categories.find((item) => item.id === body.categoryId);
        const kind = category && typeof body.kind === "string" && category.kinds.includes(body.kind) ? body.kind : null;
        if (category?.kinds.length && !kind) return json({ error: `Choose what kind of ${category.name.toLowerCase()} this is.` }, 400);
        const due = body.dueAt ? new Date(body.dueAt) : null;
        const dueAt = due && !Number.isNaN(due.getTime()) ? due.toISOString() : null;
        const tags = Array.isArray(body.tags) ? [...new Set(body.tags.map((tag: unknown) => String(tag).trim().toLowerCase().replace(/^#/, "").slice(0, 30)).filter(Boolean))].slice(0, 12) : [];
        const propertyId = parentId ? null : clip(body.propertyId, 100);
        const propertyTitle = propertyId ? clip(body.propertyTitle, 200) : null;
        const values = [
          title,
          clip(body.notes, 5000) ?? "",
          category?.id ?? null,
          kind,
          ["low", "normal", "high"].includes(body.priority) ? body.priority : "normal",
          dueAt,
          tags,
          propertyId,
          propertyTitle,
          parentId ? null : clip(body.dealRef, 100),
        ];

        let todoId: string;
        if (id) {
          // Sub-tasks keep no category, property or deal of their own. A to-do keeps the checklist it was made with;
          // moving it to another category (or out of one) takes that category's current checklist.
          await db().query(
            `UPDATE todos SET title=$2, notes=$3, category_id=$4, kind=$5, priority=$6, due_at=$7, tags=$8, property_id=$9, property_title=$10, deal_ref=$11,
               checklist_def = CASE WHEN category_id IS DISTINCT FROM $4::uuid OR (checklist_def IS NULL AND $4::uuid IS NOT NULL) THEN (SELECT c.checklist FROM todo_categories c WHERE c.id = $4::uuid) ELSE checklist_def END,
               publish_hint  = CASE WHEN category_id IS DISTINCT FROM $4::uuid OR (checklist_def IS NULL AND $4::uuid IS NOT NULL) THEN (SELECT c.publish_hint FROM todo_categories c WHERE c.id = $4::uuid) ELSE publish_hint END,
               reminded_at = CASE WHEN due_at IS DISTINCT FROM $7::timestamptz THEN NULL ELSE reminded_at END, updated_at=now()
             WHERE id=$1`,
            [id, ...values]
          );
          todoId = id;
        } else {
          const { rows } = await db().query<{ id: string }>(
            `INSERT INTO todos (title, notes, category_id, kind, priority, due_at, tags, property_id, property_title, deal_ref, parent_id, created_by, checklist_def, publish_hint)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,
               (SELECT c.checklist FROM todo_categories c WHERE c.id = $3::uuid), (SELECT c.publish_hint FROM todo_categories c WHERE c.id = $3::uuid)) RETURNING id`,
            [...values, parentId, me]
          );
          todoId = rows[0].id;
        }

        const parent = parentId ? (await db().query<{ title: string; created_by: string; assignees: string[] }>(
          "SELECT title, created_by, COALESCE(ARRAY(SELECT email FROM todo_assignees WHERE todo_id = $1), '{}') AS assignees FROM todos WHERE id = $1",
          [parentId]
        )).rows[0] : null;
        const openId = parentId ?? todoId;

        // Assignees: only people who can sign in. New ones hear about it.
        let added: string[] = [];
        if (Array.isArray(body.assignees)) {
          const known = new Set((await listPeople()).map((person) => person.email));
          const wanted = [...new Set<string>(body.assignees.map((email: unknown) => String(email).toLowerCase()))].filter((email) => known.has(email)).slice(0, 20);
          const { rows: before } = await db().query<{ email: string }>("SELECT email FROM todo_assignees WHERE todo_id = $1", [todoId]);
          const had = new Set(before.map((row) => row.email));
          await db().query("DELETE FROM todo_assignees WHERE todo_id = $1 AND NOT (email = ANY($2))", [todoId, wanted]);
          await db().query("INSERT INTO todo_assignees (todo_id, email, assigned_by) SELECT $1, e, $2 FROM unnest($3::text[]) e ON CONFLICT DO NOTHING", [todoId, me, wanted]);
          added = wanted.filter((email) => !had.has(email));
        }

        after(async () => {
          if (added.length) {
            await notify(added, {
              kind: "todo.assigned",
              actor: me,
              title: parent ? `New task on “${parent.title}”: ${title}` : `To-do for you: ${title}`,
              body: [dueAt ? `Due ${nairobiTime(new Date(dueAt), { dateStyle: "medium", timeStyle: "short" })}` : null, propertyTitle].filter(Boolean).join(" · ") || null,
              link: link(openId),
              meta: { id: todoId },
            });
          }
          if (id) return;
          if (parent) {
            // A new task on someone's to-do: its owner and assignees hear about it (unless it was given to them).
            await notify([parent.created_by, ...parent.assignees].filter((email) => !added.includes(email)), {
              kind: "todo.added", actor: me, title: `New task on “${parent.title}”: ${title}`, body: `Added by ${staff.name}`, link: link(openId), meta: { id: todoId },
            });
          } else if (propertyId) {
            // Others already working on the same property hear about new to-dos on it.
            const { rows: followers } = await db().query<{ email: string }>(
              `SELECT a.email FROM todos t JOIN todo_assignees a ON a.todo_id = t.id WHERE t.property_id = $1 AND t.id <> $2
               UNION SELECT created_by FROM todos WHERE property_id = $1 AND id <> $2`,
              [propertyId, todoId]
            );
            await notify(followers.map((row) => row.email).filter((email) => !added.includes(email)), {
              kind: "todo.added", actor: me, title: `New to-do on ${propertyTitle ?? "a property"}: ${title}`, body: `Added by ${staff.name}`, link: link(todoId), meta: { id: todoId },
            });
          }
        });
        return json({ ok: true, id: todoId });
      }

      case "status": {
        const id = String(body.id ?? "");
        const access = UUID.test(id) ? await todoAccess(me, id, all) : null;
        if (!access?.edit) return json({ error: DENIED }, 403);
        const done = body.status === "done";
        const { rows } = await db().query<{ title: string; created_by: string; parent_id: string | null; was: string }>(
          `UPDATE todos t SET status = $2, completed_by = CASE WHEN $3 THEN $4 END, completed_at = CASE WHEN $3 THEN now() END, updated_at = now()
             FROM (SELECT id, status AS was FROM todos WHERE id = $1) old
            WHERE t.id = old.id RETURNING t.title, t.created_by, t.parent_id, old.was`,
          [id, done ? "done" : "open", done, me]
        );
        const row = rows[0];
        if (done && row && row.was !== "done") {
          after(async () => {
            const parent = row.parent_id ? (await db().query<{ title: string; created_by: string }>("SELECT title, created_by FROM todos WHERE id = $1", [row.parent_id])).rows[0] : null;
            await notify([row.created_by, parent?.created_by].filter((email): email is string => Boolean(email)), {
              kind: "todo.done",
              actor: me,
              title: `Done: ${row.title}`,
              body: [parent ? `On “${parent.title}”` : null, `Completed by ${staff.name}`].filter(Boolean).join(" · "),
              link: link(row.parent_id ?? id),
              meta: { id },
            });
          });
        }
        return json({ ok: true });
      }

      case "checklist": {
        const id = String(body.id ?? "");
        const access = UUID.test(id) ? await todoAccess(me, id, all) : null;
        if (!access?.edit) return json({ error: DENIED }, 403);
        const { rows } = await db().query<{ kind: string | null; items: ChecklistItem[] | null }>(
          "SELECT t.kind, COALESCE(t.checklist_def, c.checklist) AS items FROM todos t LEFT JOIN todo_categories c ON c.id = t.category_id WHERE t.id = $1",
          [id]
        );
        const items = checklistFor(rows[0]?.items ? { checklist: rows[0].items } : undefined, rows[0]?.kind ?? null);
        const key = String(body.key ?? "");
        if (!items.some((item) => item.id === key)) return json({ error: "That item is not on this to-do's checklist." }, 400);
        const { rows: saved } = await db().query<{ checklist: Record<string, unknown> }>(
          "UPDATE todos SET checklist = jsonb_set(checklist, ARRAY[$2::text], $3::jsonb, true), updated_at = now() WHERE id = $1 RETURNING checklist",
          [id, key, JSON.stringify(cleanValue(body.value))]
        );
        const ready = items.filter((item) => item.required).every((item) => itemDone(item, saved[0]?.checklist?.[item.id]));
        return json({ ok: true, ready });
      }

      case "template.latest": {
        // "Use latest": this to-do takes its category's current checklist. Answers already given are kept (keyed by item id).
        const id = String(body.id ?? "");
        const access = UUID.test(id) ? await todoAccess(me, id, all) : null;
        if (!access?.edit) return json({ error: DENIED }, 403);
        const { rowCount } = await db().query(
          `UPDATE todos t SET checklist_def = c.checklist, publish_hint = c.publish_hint, updated_at = now()
             FROM todo_categories c WHERE c.id = t.category_id AND t.id = $1`,
          [id]
        );
        if (!rowCount) return json({ error: "This to-do has no category to update from." }, 404);
        return json({ ok: true });
      }

      case "category.template": {
        // A starter template becomes the team's own category, which they then edit like any other.
        if (!managesCategories(staff.role)) return json({ error: "Only admins can change categories." }, 403);
        const template = TODO_TEMPLATES.find((item) => item.id === body.template);
        if (!template) return json({ error: "That template does not exist." }, 400);
        const { rows: taken } = await db().query<{ name: string }>("SELECT name FROM todo_categories");
        const names = new Set(taken.map((row) => row.name.toLowerCase()));
        let name = template.name;
        for (let copy = 2; names.has(name.toLowerCase()); copy++) name = `${template.name} ${copy}`;
        const { rows } = await db().query<{ id: string }>(
          "INSERT INTO todo_categories (name, color, icon, kinds, checklist, publish_hint, sort, created_by) VALUES ($1,$2,$3,$4,$5,$6,(SELECT COALESCE(max(sort),0)+1 FROM todo_categories),$7) RETURNING id",
          [name, template.color, template.icon, template.kinds, JSON.stringify(cleanChecklist(template.checklist, template.kinds)), template.publishHint, me]
        );
        await audit(me, "todo.category_created", rows[0].id, { template: template.id });
        return json({ ok: true, id: rows[0].id, name });
      }

      case "delete": {
        const id = String(body.id ?? "");
        const access = UUID.test(id) ? await todoAccess(me, id, all) : null;
        if (!access?.remove) return json({ error: "Only the person who created it can delete it." }, 403);
        await db().query("DELETE FROM todos WHERE id = $1", [id]);
        return json({ ok: true });
      }

      case "category.save": {
        if (!managesCategories(staff.role)) return json({ error: "Only admins can change categories." }, 403);
        const name = clip(body.name, 60);
        if (!name) return json({ error: "Name the category." }, 400);
        const kinds = Array.isArray(body.kinds) ? [...new Set<string>(body.kinds.map((kind: unknown) => String(kind).trim().slice(0, 30)).filter(Boolean))].slice(0, 10) : [];
        const values = [name, /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : "#a8323c", clip(body.icon, 30) ?? "tag", kinds, JSON.stringify(cleanChecklist(body.checklist, kinds)), Boolean(body.publishHint)];
        if (body.id) {
          const id = String(body.id);
          if (!UUID.test(id)) return json({ error: "That category no longer exists." }, 404);
          const { rowCount } = await db().query("UPDATE todo_categories SET name=$2, color=$3, icon=$4, kinds=$5, checklist=$6, publish_hint=$7, updated_at=now() WHERE id=$1", [id, ...values]);
          if (!rowCount) return json({ error: "That category no longer exists." }, 404);
          await audit(me, "todo.category_updated", id);
          return json({ ok: true, id });
        }
        const { rows } = await db().query<{ id: string }>(
          "INSERT INTO todo_categories (name, color, icon, kinds, checklist, publish_hint, sort, created_by) VALUES ($1,$2,$3,$4,$5,$6,(SELECT COALESCE(max(sort),0)+1 FROM todo_categories),$7) RETURNING id",
          [...values, me]
        );
        await audit(me, "todo.category_created", rows[0].id);
        return json({ ok: true, id: rows[0].id });
      }

      case "category.delete": {
        if (!managesCategories(staff.role)) return json({ error: "Only admins can change categories." }, 403);
        const id = String(body.id ?? "");
        if (!UUID.test(id)) return json({ error: "That category no longer exists." }, 404);
        await db().query("DELETE FROM todo_categories WHERE id = $1", [id]);
        await audit(me, "todo.category_deleted", id);
        return json({ ok: true });
      }

      default:
        return json({ error: "Unknown request." }, 400);
    }
  } catch (error) {
    console.error("To-do request failed:", error);
    return json({ error: "That did not work. Please try again." }, 500);
  }
}
