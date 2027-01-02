import { requireAdmin } from "@/lib/auth/admin";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PiArrowLeft, PiMagnifyingGlass, PiPlus } from "react-icons/pi";
import { listDocuments } from "@/lib/cms/server";
import { CMS_TYPES, HIDDEN_TYPES, SINGLETONS } from "@/lib/cms/types";
import WordcraftPreload from "@/components/admin/WordcraftPreload";

const LIST_TITLES: Record<string, string> = { property: "Listings", post: "Insights" };

export default async function ContentListPage({
  params,
  searchParams,
}: {
  params: Promise<{ type: string }>;
  searchParams: Promise<{ listing?: string; q?: string; status?: string }>;
}) {
  await requireAdmin("content");
  const { type } = await params;
  const query = await searchParams;
  if (!CMS_TYPES[type] || HIDDEN_TYPES.has(type)) notFound();
  if (SINGLETONS.has(type)) redirect(`/admin/content/${type}/${type}`);
  // Pavani properties have no buy/sell/stay type, so there is no listing filter.
  const listing: string | null = null;
  const q = (query.q ?? "").slice(0, 80);
  const status = query.status === "draft" || query.status === "published" ? query.status : null;
  const all = await listDocuments(type, listing, q);
  const items = all.filter((item) => !status || (status === "draft" ? item.draft : item.published));
  const statusHref = (next: string | null) => {
    const search = new URLSearchParams();
    if (listing) search.set("listing", listing);
    if (q) search.set("q", q);
    if (next) search.set("status", next);
    const suffix = search.toString();
    return `/admin/content/${type}${suffix ? `?${suffix}` : ""}`;
  };
  // Listings and Insights have their own sidebar entries; the heading uses the same words.
  const title = LIST_TITLES[type] ?? CMS_TYPES[type].title;

  return (
    <>
      {/* Writers usually open an insight next: fetch the Word editor in the background. */}
      {type === "post" && <WordcraftPreload />}
      <Link href="/admin/content" className="inline-flex min-h-11 items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#a8323c] lg:hidden">
        <PiArrowLeft size={13} aria-hidden="true" />
        Content
      </Link>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-3xl">{title}</h1>
        <Link href={`/admin/content/${type}/new${listing ? `?listing=${listing}` : ""}`} className="press inline-flex min-h-11 items-center gap-2 border border-[#a8323c] bg-[#82000d] px-4 text-[10px] font-bold uppercase tracking-[0.16em]">
          <PiPlus size={14} aria-hidden="true" />
          New
        </Link>
      </div>
      <form className="mt-4 flex items-center gap-3 border border-white/15 px-4 focus-within:border-[#a8323c]">
        <PiMagnifyingGlass size={16} className="shrink-0 text-white/40" aria-hidden="true" />
        <label htmlFor="content-search" className="sr-only">Search</label>
        <input id="content-search" name="q" defaultValue={q} placeholder="Search" className="min-h-12 w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-white/35" />
        {listing && <input type="hidden" name="listing" value={listing} />}
        {status && <input type="hidden" name="status" value={status} />}
      </form>
      <nav aria-label="Filter by status" className="mt-3 flex gap-2">
        {([[null, "All"], ["draft", "Drafts"], ["published", "Published"]] as const).map(([value, label]) => (
          <Link key={label} href={statusHref(value)} aria-current={status === value ? "page" : undefined} className={`inline-flex min-h-11 items-center border px-4 text-[10px] font-bold uppercase tracking-[0.14em] ${status === value ? "border-[#a8323c] bg-[#82000d]/20" : "border-white/15 text-white/55"}`}>{label}</Link>
        ))}
      </nav>
      {items.length === 0 ? (
        <p className="mt-4 border border-white/10 bg-[#251e1a] px-6 py-12 text-center text-sm text-white/55">Nothing here yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-white/10 border border-white/10 bg-[#251e1a]">
          {items.map((item) => (
            <li key={item.id}>
              <Link href={`/admin/content/${type}/${encodeURIComponent(item.id)}`} className="flex items-center gap-3 p-3 hover:bg-white/5">
                <span className="h-12 w-16 shrink-0 overflow-hidden bg-white/5">
                  {item.image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`${item.image}?w=128&h=96&fit=crop&auto=format`} alt="" loading="lazy" className="h-full w-full object-cover" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{item.title}</span>
                  {item.subtitle && <span className="block truncate text-xs capitalize text-white/45">{item.subtitle}</span>}
                </span>
                {item.draft && <span className="shrink-0 border border-[#d1b97e]/60 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-[#d1b97e]">{item.published ? "Edited" : "Draft"}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
