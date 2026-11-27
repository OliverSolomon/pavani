"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { PiArrowRight, PiUserFocus, PiWhatsappLogo } from "react-icons/pi";
import { assignWork } from "@/app/admin/actions";
import { Avatar } from "@/components/admin/Avatars";
import Select from "@/components/admin/Select";

export interface PipelineItem {
  id: string;
  ref: string;
  title: string;
  where: string;
  /** The property status, for example Off-Plan. */
  badge: string | null;
  assignedTo: string | null;
  ago: string;
}

export interface Assigned {
  id: string;
  name: string;
  detail: string;
  ago: string;
}

/** Work that exists before something is a lead: WhatsApp taps, and leads given to this person. */
export default function Pipeline({ clicks, assigned, people, canAssign, emphasis }: {
  clicks: PipelineItem[];
  assigned: Assigned[];
  people: { email: string; name: string; avatarUrl: string | null }[];
  canAssign: boolean;
  emphasis: boolean;
}) {
  const [items, setItems] = useState(clicks);
  const [, start] = useTransition();
  const options = [{ value: "", label: "Unassigned" }, ...people.map((person) => ({ value: person.email, label: person.name }))];

  function assign(id: string, email: string) {
    setItems((list) => list.map((item) => (item.id === id ? { ...item, assignedTo: email || null } : item)));
    start(async () => {
      const result = await assignWork("click", id, email || null);
      if (!result.ok) toast.error(result.error);
      else toast.success(email ? `Given to ${people.find((person) => person.email === email)?.name ?? email}` : "Unassigned");
    });
  }

  if (!items.length && !assigned.length) {
    return emphasis ? (
      <div className="mt-6 border border-white/10 bg-[#251e1a] px-6 py-12 text-center">
        <PiWhatsappLogo size={28} aria-hidden="true" className="mx-auto text-[#cea8aa]" />
        <h2 className="mt-3 font-serif text-2xl">All quiet for now</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-white/55">Website enquiries, WhatsApp taps and anything assigned to you show up here the moment they happen.</p>
      </div>
    ) : null;
  }

  return (
    <div className={`mt-6 grid gap-4 ${assigned.length && items.length ? "xl:grid-cols-2" : ""}`}>
      {assigned.length > 0 && (
        <section aria-labelledby="assigned-heading" className="border border-[#d1b97e]/30 bg-[#251e1a]">
          <h2 id="assigned-heading" className="flex items-center gap-2 border-b border-white/10 px-4 py-3 text-[10px] font-bold uppercase tracking-[0.16em] text-[#d1b97e]"><PiUserFocus size={14} aria-hidden="true" /> Assigned to you · {assigned.length}</h2>
          <ul className="divide-y divide-white/[0.06]">
            {assigned.map((lead) => (
              <li key={lead.id}>
                <Link href={`/admin/leads/${lead.id}`} className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-white/[0.03]">
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm">{lead.name}</span><span className="block truncate text-xs text-white/45">{lead.detail}</span></span>
                  <span className="shrink-0 text-xs text-white/40">{lead.ago}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {items.length > 0 && (
        <section aria-labelledby="pipeline-heading" className="border border-[#a8323c]/30 bg-[#251e1a]">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
            <h2 id="pipeline-heading" className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#cea8aa]"><PiWhatsappLogo size={14} aria-hidden="true" /> WhatsApp taps, not yet leads · {items.length}</h2>
            <Link href="/admin/whatsapp" className="inline-flex min-h-9 items-center gap-1 text-xs text-white/55 hover:text-white">All <PiArrowRight size={12} aria-hidden="true" /></Link>
          </div>
          <p className="px-4 pt-3 text-xs leading-relaxed text-white/45">Someone tapped WhatsApp on these pages. When their message reaches the phone, add their number on the WhatsApp page to make them a lead. Give each one to someone now so the follow-up is ready.</p>
          <ul className="mt-2 divide-y divide-white/[0.06]">
            {items.map((item) => {
              const owner = people.find((person) => person.email === item.assignedTo);
              return (
                <li key={item.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1 basis-48">
                    <span className="flex items-center gap-2 text-sm">
                      {item.badge && <span className="shrink-0 border border-[#a8323c]/60 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-[#cea8aa]">{item.badge}</span>}
                      <span className="truncate">{item.title}</span>
                    </span>
                    <span className="block truncate text-xs text-white/45">{item.where} · {item.ago} · {item.ref}</span>
                  </span>
                  {canAssign ? (
                    <div className="w-full sm:w-44"><Select size="sm" value={item.assignedTo ?? ""} onChange={(email) => assign(item.id, email)} options={options} label={`Assign ${item.title}`} align="end" /></div>
                  ) : owner ? (
                    <Avatar person={owner} size={24} ring={false} />
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
