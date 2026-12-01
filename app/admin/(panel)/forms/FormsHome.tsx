"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PiClipboardText, PiFilePlus, PiHouseLine, PiListMagnifyingGlass, PiPersonSimpleWalk, PiStar, PiSuitcaseRolling, PiThumbsUp } from "react-icons/pi";
import { FORM_STATUS_LABEL, type FormStatus, type FormTemplate } from "@/lib/forms";

interface Row {
  id: string;
  slug: string;
  title: string;
  kind: string;
  status: FormStatus;
  responses: number;
  fresh: number;
  average: string | null;
  property_title: string | null;
  last_response: string | null;
}

const ICONS: Record<string, typeof PiStar> = {
  "viewing-feedback": PiPersonSimpleWalk,
  "stay-review": PiSuitcaseRolling,
  "seller-intake": PiHouseLine,
  "buyer-requirements": PiListMagnifyingGlass,
  "client-satisfaction": PiThumbsUp,
  "scout-report": PiClipboardText,
};
const DOT: Record<FormStatus, string> = { open: "bg-[#7fd0a0]", draft: "bg-[#d1b97e]", closed: "bg-white/25" };

export default function FormsHome() {
  const router = useRouter();
  const [forms, setForms] = useState<Row[] | null>(null);
  const [templates, setTemplates] = useState<FormTemplate[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    let live = true;
    fetch("/api/admin/forms", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (live) { setForms(data.forms ?? []); setTemplates(data.templates ?? []); }
      })
      .catch(() => { if (live) { setForms([]); setFailed(true); } });
    return () => { live = false; };
  }, []);

  async function create(template?: string) {
    setBusy(template ?? "blank");
    try {
      const response = await fetch("/api/admin/forms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "create", template }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      router.push(`/admin/forms/${data.id}`);
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "The form could not be created.");
      setBusy("");
    }
  }

  return (
    <div className="max-w-5xl">
      <h1 className="font-serif text-3xl">Forms</h1>
      <p className="mt-1 max-w-2xl text-sm leading-relaxed text-white/55">Questionnaires and reviews for buyers, guests and owners. Every answer lands here, and any response with a phone or email can become a lead.</p>

      <section className="mt-8" aria-labelledby="your-forms">
        <h2 id="your-forms" className="mb-3 text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">Your forms</h2>
        {forms === null ? (
          <div className="h-24 animate-pulse bg-white/[0.04]" />
        ) : failed ? (
          <p className="border border-white/10 bg-[#251e1a] px-6 py-10 text-center text-sm text-white/55">Forms could not be loaded. Refresh to try again.</p>
        ) : forms.length === 0 ? (
          <p className="border border-white/10 bg-[#251e1a] px-6 py-10 text-center text-sm text-white/55">No forms yet. Start from a template below.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06] border border-white/10 bg-[#251e1a]">
            {forms.map((form) => (
              <li key={form.id}>
                <Link href={`/admin/forms/${form.id}`} className="flex min-h-16 items-center gap-4 px-4 py-3 transition-colors hover:bg-white/[0.03]">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[form.status]}`} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{form.title}</span>
                    <span className="mt-0.5 block truncate text-xs text-white/45">{[FORM_STATUS_LABEL[form.status], form.property_title, `/forms/${form.slug}`].filter(Boolean).join(" · ")}</span>
                  </span>
                  {form.average && <span className="hidden items-center gap-1 text-sm tabular-nums text-[#d1b97e] sm:flex" aria-label={`Average score ${form.average} out of 5`}><PiStar size={14} aria-hidden="true" />{form.average}</span>}
                  <span className="shrink-0 text-right">
                    <span className="block font-serif text-xl tabular-nums">{form.responses}</span>
                    <span className={`block text-[10px] uppercase tracking-[0.1em] ${form.fresh ? "text-[#cea8aa]" : "text-white/40"}`}>{form.fresh ? `${form.fresh} new` : form.responses === 1 ? "response" : "responses"}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10" aria-labelledby="templates">
        <h2 id="templates" className="mb-3 text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">Start a new form</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {templates.map((template) => {
            const Icon = ICONS[template.id] ?? PiClipboardText;
            const count = template.questions.filter((question) => question.type !== "section").length;
            return (
              <li key={template.id}>
                <button type="button" disabled={Boolean(busy)} onClick={() => void create(template.id)} className="press group flex h-full w-full flex-col gap-3 border border-white/10 bg-[#251e1a] p-4 text-left transition-colors hover:border-[#a8323c]/70 disabled:opacity-60">
                  <span className="flex items-center justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center bg-[#82000d]/25 text-[#cea8aa]"><Icon size={20} aria-hidden="true" /></span>
                    <span className="border border-white/12 px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] text-white/50">{template.kind}</span>
                  </span>
                  <span>
                    <span className="block font-medium">{busy === template.id ? "Creating…" : template.name}</span>
                    <span className="mt-1 block text-xs leading-relaxed text-white/50">{template.blurb}</span>
                  </span>
                  <span className="mt-auto text-[11px] text-white/35">{count} questions</span>
                </button>
              </li>
            );
          })}
          <li>
            <button type="button" disabled={Boolean(busy)} onClick={() => void create()} className="press flex h-full min-h-40 w-full flex-col items-center justify-center gap-2 border border-dashed border-white/20 text-sm text-white/65 transition-colors hover:border-white/40 disabled:opacity-60">
              <PiFilePlus size={24} aria-hidden="true" /> {busy === "blank" ? "Creating…" : "Blank form"}
            </button>
          </li>
        </ul>
      </section>
    </div>
  );
}
