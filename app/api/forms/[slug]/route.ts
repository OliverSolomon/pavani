import { getPool } from "@/lib/db";
import { formBySlug } from "@/lib/formSlugs";
import { contactAnswer, responseScore, validateAnswers, type FormSettings, type Question } from "@/lib/forms";
import { BOT_PATTERN, withinRateLimit } from "@/lib/leads";
import { notify, notifyPermission, type NotifyInput } from "@/lib/notify";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });

/** A visitor answers a public form: live forms only, honeypot-checked and rate limited per visitor. */
export async function POST(request: Request, ctx: RouteContext<"/api/forms/[slug]">) {
  const { slug } = await ctx.params;
  const pool = getPool();
  if (!pool) return json({ error: "Forms are unavailable right now. Please try again later." }, 503);

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !/^[a-z0-9-]{3,80}$/.test(slug)) return json({ error: "Your answers could not be read. Please try again." }, 400);
  // People never see the "website" field; bots that fill every input do. They get a quiet success.
  if (body.website || BOT_PATTERN.test(request.headers.get("user-agent") ?? "")) return json({ ok: true });
  if (!(await withinRateLimit(request, "form", 10))) return json({ error: "Too many submissions from this connection. Please try again in a few minutes." }, 429);

  try {
    // An older link name still reaches the form it belonged to.
    const found = await formBySlug<{ id: string; slug: string; title: string; questions: Question[]; settings: FormSettings; status: string }>(pool, slug, "f.id, f.title, f.questions, f.settings, f.status");
    const form = found?.form;
    if (!form || form.status !== "open") return json({ error: "This form is not taking responses." }, 404);

    const answersIn = body.answers && typeof body.answers === "object" && !Array.isArray(body.answers) ? body.answers : {};
    const checked = validateAnswers(form.questions, answersIn);
    if (!checked.ok) return json({ error: checked.error, field: checked.field }, 400);
    const answers = checked.answers;
    const name = contactAnswer(form.questions, answers, "name");
    const score = responseScore(form.questions, answers);
    const { rows: saved } = await pool.query<{ id: string }>(
      "INSERT INTO form_responses (form_id, answers, name, email, phone, score, source) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
      [form.id, JSON.stringify(answers), name, contactAnswer(form.questions, answers, "email"), contactAnswer(form.questions, answers, "phone"), score, typeof body.source === "string" ? body.source.slice(0, 100) || null : null]
    );

    const input: NotifyInput = {
      kind: "form.response",
      title: `New response to “${form.title}”`.slice(0, 200),
      body: [name, score !== null ? `Score ${score}/5` : null].filter(Boolean).join(" · ") || null,
      link: `/admin/forms/${form.id}?response=${saved[0].id}`,
      meta: { form: form.id, response: saved[0].id },
    };
    if (form.settings?.notify?.length) await notify(form.settings.notify, input);
    else await notifyPermission("leads", input);
    return json({ ok: true });
  } catch (error) {
    console.error("Form response failed:", error);
    return json({ error: "Your answers could not be saved. Please try again in a moment." }, 500);
  }
}
