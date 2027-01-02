import { adminFromRequest, audit } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";
import { sendNow, unsentItems } from "@/lib/promote";

export const dynamic = "force-dynamic";

/**
 * Quick actions for a listing or insight (components/admin/PromoteActions.tsx): the pages never sent, and "send now".
 * ?view=access says which quick actions this person can use, so no button is shown that would only fail.
 */
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("view") === "access") {
    const anyone = await adminFromRequest(request);
    if (!anyone) return Response.json({ error: "No access." }, { status: 403 });
    return Response.json({ send: can(anyone, ["search:edit", "content"]), inspect: can(anyone, "search:edit") });
  }
  const staff = await adminFromRequest(request, ["search", "content"]);
  if (!staff) return Response.json({ error: "No access." }, { status: 403 });
  return Response.json({ unsent: await unsentItems() });
}

export async function POST(request: Request) {
  const staff = await adminFromRequest(request, ["search:edit", "content"]);
  if (!staff) return Response.json({ error: "Sending pages to search engines needs Edit on Search, or Content." }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { action?: string; type?: string; id?: string };
  if (body.action !== "send" || (body.type !== "property" && body.type !== "post") || !/^[A-Za-z0-9._-]{1,120}$/.test(body.id ?? "")) {
    return Response.json({ error: "Unknown action." }, { status: 400 });
  }
  try {
    const result = await sendNow(body.type, body.id!, staff.email);
    await audit(staff.email, "promote.send", `${body.type}:${body.id}`, { ok: result.ok, status: result.status });
    if (!result.ok) return Response.json({ error: "Bing didn’t accept the request just now. Nothing is lost; try again in a few minutes." }, { status: 502 });
    return Response.json({ ok: true, submitted: result.submitted, url: result.url });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}
