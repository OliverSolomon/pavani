import { NextResponse } from "next/server";
import { isOwnerEmail } from "@/lib/auth/admin";
import { getPool } from "@/lib/db";
import { clip, withinKeyLimit, withinRateLimit } from "@/lib/leads";
import { notify } from "@/lib/notify";
import { peopleWith } from "@/lib/people";
import { SITE_URL } from "@/lib/seo";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** The same answer whatever happened, so the page never tells anyone who is already staff. */
const SENT = { ok: true, message: "Request sent. You'll get an email once it's approved." };

/**
 * Public: someone asks for a workspace login from /admin/request-access. The request is saved, the people who manage
 * the team are notified, and a to-do to approve it is assigned to them. Approving happens on the Team page.
 */
export async function POST(request: Request) {
  const pool = getPool();
  if (!pool) return NextResponse.json({ error: "Requests are not available right now." }, { status: 503 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  // Hidden from people, so only automated submissions fill it in.
  if (clip(body.website)) return NextResponse.json(SENT);

  const name = (clip(body.name, 80) ?? "").trim();
  const email = (clip(body.email, 200) ?? "").trim().toLowerCase();
  const message = (clip(body.message, 500) ?? "").trim();
  if (!name) return NextResponse.json({ error: "Please tell us your name." }, { status: 400 });
  if (!EMAIL_RE.test(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  if (!(await withinRateLimit(request, "access-request", 5)) || !(await withinKeyLimit(`access-request:${email}`, 3))) {
    return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 });
  }

  try {
    if (isOwnerEmail(email)) return NextResponse.json(SENT);
    const staff = await pool.query("SELECT 1 FROM staff_users WHERE email = $1", [email]);
    if (staff.rowCount) return NextResponse.json(SENT);

    const inserted = await pool.query<{ id: string }>(
      `INSERT INTO access_requests (email, name, message) VALUES ($1, $2, $3)
       ON CONFLICT (email) WHERE status = 'pending' DO NOTHING RETURNING id::text`,
      [email, name, message]
    );
    const id = inserted.rows[0]?.id;
    // Already waiting: nothing new to tell anyone.
    if (!id) return NextResponse.json(SENT);

    const approvers = (await peopleWith("users")).map((person) => person.email);
    const link = `/admin/team?request=${id}`;
    const title = `Access request: ${name} (${email})`.slice(0, 200);
    const notes = [`${name} <${email}> asked for a workspace login.`, message ? `Message: ${message}` : "", `Open the request: ${new URL(link, SITE_URL).href}`].filter(Boolean).join("\n\n");
    const todo = await pool.query<{ id: string }>(
      `INSERT INTO todos (title, notes, priority, created_by) VALUES ($1, $2, 'normal', 'website') RETURNING id::text`,
      [title, notes]
    );
    const todoId = todo.rows[0].id;
    if (approvers.length) {
      await pool.query("INSERT INTO todo_assignees (todo_id, email, assigned_by) SELECT $1::uuid, e, 'website' FROM unnest($2::text[]) AS e ON CONFLICT DO NOTHING", [todoId, approvers]);
    }
    await pool.query("UPDATE access_requests SET todo_id = $2::uuid WHERE id = $1::uuid", [id, todoId]);
    await notify(approvers, {
      kind: "access.request",
      title: `Access request from ${name}`,
      body: `${email} asked for a workspace login.${message ? ` “${message.slice(0, 200)}”` : ""} Approve or decline it on the Team page.`,
      link,
      meta: { id },
    });
  } catch (error) {
    console.error("Access request failed:", error);
    return NextResponse.json({ error: "We could not send that request. Please try again." }, { status: 500 });
  }
  return NextResponse.json(SENT);
}
