import { adminFromRequest, audit } from "@/lib/auth/admin";
import { sanityWriter } from "@/lib/sanityAdmin";

const ID = /^(image|file)-[A-Za-z0-9-]+$/;

/**
 * Deletes Library files, one or many (`id` or `ids`). A file still used anywhere on the site is never deleted; it is
 * reported back as skipped. Pavani's Library permission has no levels, so anyone with it may delete any unused file.
 */
export async function POST(request: Request) {
  const admin = await adminFromRequest(request, "library");
  if (!admin) return Response.json({ error: "Your session has ended, or you do not have the Library. Sign in again." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { op?: string; id?: string; ids?: unknown };
  const ids = [...new Set([...(Array.isArray(body.ids) ? body.ids : []), ...(body.id ? [body.id] : [])].map(String))].slice(0, 100);
  if (body.op !== "delete" || !ids.length || !ids.every((id) => ID.test(id))) return Response.json({ error: "Invalid request." }, { status: 400 });
  try {
    const client = sanityWriter();
    const rows = await client.fetch<{ id: string; uses: number }[]>(`*[_id in $ids]{ "id": _id, "uses": count(*[references(^._id)]) }`, { ids });
    const deleted: string[] = [];
    const skipped: { id: string; reason: string }[] = [];
    for (const id of ids) {
      const row = rows.find((item) => item.id === id);
      if (!row) {
        deleted.push(id); // Already gone.
        continue;
      }
      if (row.uses) {
        skipped.push({ id, reason: `used in ${row.uses} place${row.uses === 1 ? "" : "s"}` });
        continue;
      }
      await client.delete(id);
      deleted.push(id);
    }
    if (deleted.length) await audit(admin.email, "asset.deleted", deleted.slice(0, 20).join(","), { count: deleted.length });
    if (ids.length === 1 && skipped.length) {
      return Response.json({ error: `This file is ${skipped[0].reason}. Remove it there first.`, deleted, skipped }, { status: 409 });
    }
    return Response.json({ ok: true, deleted, skipped });
  } catch (error) {
    console.error("Library delete failed:", error);
    return Response.json({ error: "The files could not be deleted." }, { status: 502 });
  }
}
