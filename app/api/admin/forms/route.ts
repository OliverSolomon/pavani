import { randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { adminFromRequest, audit } from "@/lib/auth/admin";
import { getPool } from "@/lib/db";
import { CURRENCIES, DEFAULT_CURRENCIES, FORM_TEMPLATES, QUESTION_TYPES, answerText, canHoldContact, hasOptions, withIds, type Answers, type FormSettings, type Question } from "@/lib/forms";
import { baseSlug, claimSlug } from "@/lib/formSlugs";
import { recordLead } from "@/lib/leads";
import { listPeople } from "@/lib/people";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TYPES = new Set(QUESTION_TYPES.map((item) => item.value));
const FORM_STATUSES = ["draft", "open", "closed"];
const RESPONSE_STATUSES = ["new", "reviewed", "actioned", "archived"];
const clip = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

class Problem extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

function db() {
  const pool = getPool();
  if (!pool) throw new Problem("The database is not configured.", 503);
  return pool;
}

/** Runs work in one transaction on a dedicated connection. */
async function transaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

const UNIQUE_VIOLATION = "23505";
const isUniqueViolation = (error: unknown) => (error as { code?: string } | null)?.code === UNIQUE_VIOLATION;

/** Retries a transaction that lost a race for a link name to another save. */
async function withSlugRetry<T>(work: () => Promise<T>) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (!isUniqueViolation(error) || attempt >= 3) throw error;
    }
  }
}

/** Keeps the current link name while it still belongs to the wanted base ("x", "x-2"…), so names never hop. */
const fitsBase = (current: string, base: string) => current === base || new RegExp(`^${base}-[0-9]+$`).test(current);

/** Keeps only well-formed questions. Ids stay stable so answers keep matching after edits. */
function cleanQuestions(raw: unknown): Question[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const roles = new Set<string>();
  return raw.slice(0, 80).flatMap((item): Question[] => {
    const label = clip(item?.label, 300);
    if (!label || !TYPES.has(item.type)) return [];
    let id = clip(item.id, 20).replace(/[^\w-]/g, "");
    if (!id || seen.has(id)) id = randomBytes(4).toString("hex");
    seen.add(id);
    const type = item.type as Question["type"];
    if (type === "section") return [{ id, type, label }];
    const list = Array.isArray(item.options) ? ([...new Set(item.options.map((option: unknown) => clip(option, 120)).filter(Boolean))] as string[]) : [];
    const options = hasOptions(type) ? list.slice(0, 30) : type === "money" ? (list.filter((code) => CURRENCIES.includes(code)).length ? list.filter((code) => CURRENCIES.includes(code)) : DEFAULT_CURRENCIES) : undefined;
    // One question per contact role, and only on fields that can hold it.
    const role = ["name", "email", "phone"].includes(item.role) && canHoldContact(type) && !roles.has(item.role) ? (item.role as Question["role"]) : undefined;
    if (role) roles.add(role);
    return [{ id, type, label, help: clip(item.help, 300) || undefined, required: Boolean(item.required), options, role }];
  });
}

async function cleanSettings(raw: Record<string, unknown> | undefined): Promise<FormSettings> {
  const known = new Set((await listPeople()).map((person) => person.email));
  const notify = Array.isArray(raw?.notify) ? [...new Set(raw.notify.map((email) => String(email).toLowerCase()))].filter((email) => known.has(email)).slice(0, 30) : [];
  return {
    confirmation: clip(raw?.confirmation, 500) || undefined,
    leadCapture: Boolean(raw?.leadCapture),
    notify,
    layout: raw?.layout === "single" ? "single" : "page",
    customSlug: Boolean(raw?.customSlug),
  };
}

export async function GET(request: Request) {
  const staff = await adminFromRequest(request, "leads");
  if (!staff) return json({ error: "Unauthorized" }, 401);
  try {
    const id = new URL(request.url).searchParams.get("id");
    if (id) {
      if (!UUID.test(id)) return json({ error: "Not found" }, 404);
      const [form, responses, people, slugs] = await Promise.all([
        db().query("SELECT id, slug, title, description, kind, status, questions, settings, property_slug, property_title, created_by, created_at, updated_at FROM forms WHERE id = $1", [id]),
        db().query("SELECT id, answers, name, email, phone, score, status, lead_id, note, source, created_at FROM form_responses WHERE form_id = $1 ORDER BY created_at DESC LIMIT 2000", [id]),
        listPeople(),
        db().query<{ slug: string }>("SELECT s.slug FROM form_slugs s JOIN forms f ON f.id = s.form_id WHERE s.form_id = $1 AND s.slug <> f.slug ORDER BY s.created_at DESC", [id]),
      ]);
      if (!form.rows[0]) return json({ error: "Not found" }, 404);
      return json({
        form: form.rows[0],
        oldSlugs: slugs.rows.map((row) => row.slug),
        responses: responses.rows,
        people: people.map(({ email, name, title, avatarUrl }) => ({ email, name, title, avatarUrl })),
      });
    }
    const { rows } = await db().query(
      `SELECT f.id, f.slug, f.title, f.kind, f.status, f.updated_at, f.property_title,
              count(r.id)::int AS responses,
              (count(r.id) FILTER (WHERE r.status = 'new'))::int AS fresh,
              round(avg(r.score) FILTER (WHERE r.status <> 'archived'), 1) AS average,
              max(r.created_at) AS last_response
         FROM forms f LEFT JOIN form_responses r ON r.form_id = f.id
        GROUP BY f.id
        ORDER BY f.updated_at DESC`
    );
    return json({ forms: rows, templates: FORM_TEMPLATES });
  } catch (error) {
    if (error instanceof Problem) return json({ error: error.message }, error.status);
    console.error("Forms list failed:", error);
    return json({ error: "Forms could not be loaded." }, 500);
  }
}

export async function POST(request: Request) {
  const staff = await adminFromRequest(request, "leads");
  if (!staff) return json({ error: "Unauthorized" }, 401);
  const body = await request.json().catch(() => ({}));
  try {
    switch (body.op) {
      case "create": {
        const template = FORM_TEMPLATES.find((item) => item.id === body.template);
        if (body.template && !template) throw new Problem("That template does not exist.");
        const title = template?.title ?? "Untitled form";
        const id = randomUUID();
        const slug = await withSlugRetry(() =>
          transaction(async (client) => {
            const claimed = await claimSlug(client, title, id);
            await client.query(
              `INSERT INTO forms (id, slug, title, description, kind, questions, settings, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
              [id, claimed, title, template?.description ?? "", template?.kind ?? "Survey", JSON.stringify(template ? withIds(template.questions) : []), JSON.stringify({ notify: [], leadCapture: true, layout: "page", ...template?.settings }), staff.email]
            );
            return claimed;
          })
        );
        await audit(staff.email, "form.created", id, { template: template?.id ?? null, slug });
        return json({ ok: true, id });
      }

      case "save": {
        const id = String(body.id ?? "");
        if (!UUID.test(id)) throw new Problem("That form was not found.", 404);
        const title = clip(body.title, 150);
        if (!title) throw new Problem("Give the form a title.");
        const questions = cleanQuestions(body.questions);
        const status = FORM_STATUSES.includes(body.status) ? body.status : "draft";
        if (status === "open" && !questions.some((question) => question.type !== "section")) throw new Problem("Add at least one question before the form goes live.");
        const settings = await cleanSettings(body.settings);
        // The link name follows the title unless someone typed their own.
        const wanted = settings.customSlug ? clip(body.slug, 80) || title : title;
        const base = baseSlug(wanted);
        const result = await withSlugRetry(() =>
          transaction(async (client) => {
            const before = await client.query<{ status: string; slug: string }>("SELECT status, slug FROM forms WHERE id = $1 FOR UPDATE", [id]);
            if (!before.rows[0]) throw new Problem("That form was not found.", 404);
            const slug = fitsBase(before.rows[0].slug, base) ? before.rows[0].slug : await claimSlug(client, base, id);
            await client.query(
              `UPDATE forms SET title=$2, description=$3, slug=$4, status=$5, questions=$6, settings=$7, property_slug=$8, property_title=$9, updated_at=now() WHERE id=$1`,
              [id, title, clip(body.description, 2000), slug, status, JSON.stringify(questions), JSON.stringify(settings), clip(body.property_slug, 120) || null, clip(body.property_title, 200) || null]
            );
            return { slug, previous: before.rows[0] };
          })
        );
        if (result.previous.status !== status) await audit(staff.email, `form.${status}`, id);
        if (result.previous.slug !== result.slug) await audit(staff.email, "form.renamed", id, { from: result.previous.slug, to: result.slug });
        return json({
          ok: true,
          slug: result.slug,
          questions,
          settings,
          // Tell the editor when a typed name was taken and a number was added.
          slugNote: settings.customSlug && result.slug !== base && !fitsBase(result.previous.slug, base) ? `“${base}” is taken, so the link is “${result.slug}”.` : null,
          renamedFrom: result.previous.slug !== result.slug ? result.previous.slug : null,
        });
      }

      case "delete": {
        const id = String(body.id ?? "");
        if (!UUID.test(id)) throw new Problem("That form was not found.", 404);
        await db().query("DELETE FROM forms WHERE id = $1", [id]);
        await audit(staff.email, "form.deleted", id);
        return json({ ok: true });
      }

      case "response": {
        const id = String(body.id ?? "");
        if (!UUID.test(id)) throw new Problem("That response was not found.", 404);
        if (body.delete) {
          await db().query("DELETE FROM form_responses WHERE id = $1", [id]);
          await audit(staff.email, "form.response.deleted", id);
          return json({ ok: true });
        }
        if (body.status !== undefined && !RESPONSE_STATUSES.includes(body.status)) throw new Problem("Unknown status.");
        const { rowCount } = await db().query(
          "UPDATE form_responses SET status = COALESCE($2, status), note = CASE WHEN $3::boolean THEN $4 ELSE note END WHERE id = $1",
          [id, body.status ?? null, typeof body.note === "string", typeof body.note === "string" ? body.note.trim().slice(0, 2000) || null : null]
        );
        if (!rowCount) throw new Problem("That response was not found.", 404);
        return json({ ok: true });
      }

      case "lead": {
        const id = String(body.id ?? "");
        if (!UUID.test(id)) throw new Problem("That response was not found.", 404);
        const { rows } = await db().query<{ name: string | null; email: string | null; phone: string | null; lead_id: string | null; answers: Answers; title: string; questions: Question[]; property_slug: string | null; property_title: string | null; slug: string }>(
          `SELECT r.name, r.email, r.phone, r.lead_id, r.answers, f.title, f.questions, f.property_slug, f.property_title, f.slug
             FROM form_responses r JOIN forms f ON f.id = r.form_id WHERE r.id = $1`,
          [id]
        );
        const row = rows[0];
        if (!row) throw new Problem("That response was not found.", 404);
        if (row.lead_id) return json({ ok: true, leadId: row.lead_id });
        if (!row.phone && !row.email) throw new Problem("This response has no phone number or email to follow up.");
        // The first few answers travel with the lead so the person following up has context.
        const asked = row.questions.filter((question) => question.type !== "section" && !question.role && row.answers[question.id] !== undefined);
        const details = Object.fromEntries(asked.slice(0, 12).map((question) => [question.label.slice(0, 80), answerText(question, row.answers[question.id]).slice(0, 300)]));
        const lead = await recordLead({
          kind: "form",
          name: row.name,
          email: row.email,
          phone: row.phone,
          message: `Answered “${row.title}”`,
          listingSlug: row.property_slug,
          listingTitle: row.property_title,
          path: `/forms/${row.slug}`,
          details,
        });
        if (!lead) throw new Problem("The lead could not be created. Try again in a moment.", 500);
        await db().query("UPDATE form_responses SET lead_id = $2, status = 'actioned' WHERE id = $1 AND lead_id IS NULL", [id, lead.id]);
        await audit(staff.email, "form.response.lead", id, { lead: lead.id });
        return json({ ok: true, leadId: lead.id, ref: lead.ref });
      }

      default:
        throw new Problem("Unknown request.");
    }
  } catch (error) {
    if (error instanceof Problem) return json({ error: error.message }, error.status);
    console.error("Form request failed:", error);
    return json({ error: "That did not work. Try again in a moment." }, 500);
  }
}
