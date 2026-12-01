import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PiArrowRight } from "react-icons/pi";
import { requireAdmin } from "@/lib/auth/admin";
import { getPool } from "@/lib/db";
import { listPeople } from "@/lib/people";
import SharedApp from "./SharedApp";

export const metadata: Metadata = { title: "Shared · Pavani Workspace" };

interface Invitation {
  kind: "content" | "design";
  item_id: string;
  title: string;
  created_by: string;
}

/** Where an invitation opens: content items are stored as "<type>:<id>". */
function hrefFor(item: Invitation) {
  if (item.kind === "design") return `/admin/design/${encodeURIComponent(item.item_id)}`;
  const at = item.item_id.indexOf(":");
  return `/admin/content/${encodeURIComponent(item.item_id.slice(0, at))}/${encodeURIComponent(item.item_id.slice(at + 1))}`;
}

/** Articles and designs other people asked this person to work on. A failed read hides the section. */
async function invitations(email: string) {
  try {
    const result = await getPool()?.query<Invitation>(
      "SELECT kind, item_id, title, created_by FROM shared_items WHERE email = $1 ORDER BY created_at DESC LIMIT 200",
      [email]
    );
    return (result?.rows ?? []).filter((item) => item.kind === "design" || item.item_id.includes(":"));
  } catch (error) {
    console.error("Co-editing invitations could not be read:", error);
    return [];
  }
}

/** Every member of staff (guests too) has Shared; what each person sees is decided per item by the API. */
export default async function SharedPage() {
  const staff = await requireAdmin();
  const [items, people] = await Promise.all([invitations(staff.email), listPeople().catch(() => [])]);
  const nameOf = (email: string) => people.find((person) => person.email === email)?.name ?? email;

  const coEdits = items.length ? (
    <section aria-labelledby="co-edit-heading">
      <h2 id="co-edit-heading" className="font-serif text-2xl">Invited to edit</h2>
      <p className="mt-1 text-sm text-white/55">Articles and designs other people asked you to work on.</p>
      <ul className="mt-4 divide-y divide-white/10 border border-white/10 bg-[#251e1a]">
        {items.map((item) => (
          <li key={`${item.kind}:${item.item_id}`}>
            <Link href={hrefFor(item)} className="press group flex min-h-14 items-center gap-3 p-3 transition-colors hover:bg-white/5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{item.title}</span>
                <span className="block truncate text-xs text-white/45">Shared by {nameOf(item.created_by)}</span>
              </span>
              <span className="shrink-0 border border-white/15 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-white/60">{item.kind === "design" ? "Design" : "Article"}</span>
              <PiArrowRight size={14} aria-hidden="true" className="shrink-0 text-white/35 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  ) : null;

  return (
    <Suspense>
      <SharedApp coEdits={coEdits} />
    </Suspense>
  );
}
