"use client";

import { useState } from "react";
import { PiMagnifyingGlass, PiPlus, PiTrash } from "react-icons/pi";
import { createPage } from "@canvix/lib/types";
import type { EstateListing } from "@/lib/design/estateTemplates";
import TemplateGallery from "./TemplateGallery";
import { FormatIcons } from "./TemplateIcons";
import { alertDialog, confirmDialog } from "@/components/admin/Dialogs";

export interface DesignCard {
  id: string;
  name: string;
  width: number;
  height: number;
  thumbnail: string | null;
  updatedAt: string;
}

const SIZES = [
  { name: "Instagram post", width: 1080, height: 1080, format: "post" },
  { name: "Instagram portrait", width: 1080, height: 1350, format: "portrait" },
  { name: "Story or WhatsApp status", width: 1080, height: 1920, format: "story" },
  { name: "Facebook post", width: 1200, height: 630, format: "wide" },
  { name: "LinkedIn post", width: 1200, height: 627, format: "banner" },
  { name: "Video or X post", width: 1600, height: 900, format: "thumb" },
  { name: "Property flyer (A4)", width: 2480, height: 3508, format: "flyer" },
  { name: "Presentation", width: 1920, height: 1080, format: "slide" },
] as const;

const TABS = [
  { id: "templates", label: "Templates" },
  { id: "sizes", label: "Blank sizes" },
  { id: "yours", label: "Your designs" },
] as const;

export default function DesignHome({ initial, listings }: { initial: DesignCard[]; listings: EstateListing[] }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("templates");
  const [query, setQuery] = useState("");
  const [designs, setDesigns] = useState(initial);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [custom, setCustom] = useState({ width: "1080", height: "1080" });

  async function create(name: string, width: number, height: number) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 16 || height < 16 || width > 8000 || height > 8000) {
      setError("Use a width and height between 16 and 8000 pixels.");
      return;
    }
    setBusy(name);
    setError("");
    try {
      const response = await fetch("/api/admin/studio/designs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, width, height, pages: [createPage()] }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      window.location.assign(`/design-studio/${body.id}`);
    } catch (failure) {
      setBusy("");
      setError(failure instanceof Error && failure.message ? failure.message : "The design could not be created.");
    }
  }

  async function remove(design: DesignCard) {
    if (!(await confirmDialog({ title: "Delete this design?", body: `“${design.name}” will be permanently deleted.`, confirmLabel: "Delete", danger: true }))) return;
    const response = await fetch(`/api/admin/studio/designs/${design.id}`, { method: "DELETE" });
    if (!response.ok) return void alertDialog({ title: "Design not deleted", body: "The design could not be deleted. Try again." });
    setDesigns((items) => items.filter((item) => item.id !== design.id));
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl">Design</h1>
          <p className="mt-1 text-sm text-white/55">Flyers and social posts for off-plan, under-construction and ready homes, ready to post.</p>
        </div>
      </div>
      {error && <p role="alert" className="mt-4 border border-[#f0a08a]/40 bg-[#f0a08a]/10 p-3 text-sm text-[#f0a08a]">{error}</p>}

      <div className="mt-5 flex flex-col gap-3 md:flex-row">
        <div role="tablist" aria-label="Design sections" className="flex shrink-0 border border-white/15">
          {TABS.map((item) => (
            <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)} className={`min-h-11 flex-1 whitespace-nowrap px-3 text-[10px] font-bold uppercase tracking-[0.14em] sm:px-4 ${tab === item.id ? "bg-[#82000d]/30 text-white" : "text-white/55"}`}>
              {item.label}{item.id === "yours" && designs.length ? ` (${designs.length})` : ""}
            </button>
          ))}
        </div>
        <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3 border border-white/15 px-4 focus-within:border-[#a8323c]">
          <PiMagnifyingGlass size={16} className="shrink-0 text-white/40" aria-hidden="true" />
          <span className="sr-only">Search templates</span>
          <input value={query} onChange={(event) => { setQuery(event.target.value); setTab("templates"); }} placeholder="Search for sale, to let, story, flyer…" className="min-h-11 w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-white/35" />
        </label>
      </div>

      {tab === "templates" && <div className="mt-4"><TemplateGallery listings={listings} query={query} /></div>}

      {tab === "sizes" && <>
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {SIZES.map((size) => (
          <li key={size.name}>
            <button type="button" disabled={Boolean(busy)} onClick={() => create(size.name, size.width, size.height)} className="press flex h-full min-h-32 w-full flex-col justify-between border border-white/10 bg-[#251e1a] p-3 text-left hover:border-[#a8323c] disabled:opacity-60">
              <span className="flex h-16 items-center">
                <span className="block border border-[#a8323c]/70 bg-[#82000d]/20" style={{ width: Math.round(56 * Math.min(1, size.width / size.height)), height: Math.round(56 * Math.min(1, size.height / size.width)) }} />
              </span>
              <span>
                <span className="flex items-center gap-1.5 text-sm"><span className="text-[#cea8aa]"><FormatIcons id={size.format} /></span>{busy === size.name ? "Creating…" : size.name}</span>
                <span className="mt-0.5 block text-[11px] tabular-nums text-white/45">{size.width} × {size.height}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void create("Custom design", Number(custom.width), Number(custom.height)); }}>
        <label className="text-xs text-white/55">Width
          <input inputMode="numeric" value={custom.width} onChange={(event) => setCustom({ ...custom, width: event.target.value })} className="mt-1 block min-h-11 w-24 border border-white/15 bg-transparent px-3 text-sm outline-none focus:border-[#a8323c]" />
        </label>
        <label className="text-xs text-white/55">Height
          <input inputMode="numeric" value={custom.height} onChange={(event) => setCustom({ ...custom, height: event.target.value })} className="mt-1 block min-h-11 w-24 border border-white/15 bg-transparent px-3 text-sm outline-none focus:border-[#a8323c]" />
        </label>
        <button type="submit" disabled={Boolean(busy)} className="press inline-flex min-h-11 items-center gap-2 border border-white/20 px-4 text-[10px] font-bold uppercase tracking-[0.14em] disabled:opacity-60">
          <PiPlus size={14} aria-hidden="true" />
          Custom size
        </button>
      </form>
      </>}

      {tab === "yours" && (designs.length === 0 ? (
        <p className="mt-4 border border-white/10 bg-[#251e1a] px-6 py-12 text-center text-sm text-white/55">No designs yet. Start from a template.</p>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {designs.map((design) => (
            <li key={design.id} className="min-w-0 border border-white/10 bg-[#251e1a]">
              <a href={`/design-studio/${design.id}`} className="flex aspect-square items-center justify-center overflow-hidden bg-white/5">
                {design.thumbnail ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={design.thumbnail} alt="" className="max-h-full max-w-full object-contain" />
                ) : <span className="text-xs text-white/35">{design.width} × {design.height}</span>}
              </a>
              <div className="flex items-center gap-1 p-2">
                <a href={`/design-studio/${design.id}`} className="min-w-0 flex-1 truncate text-xs">{design.name}</a>
                <button type="button" aria-label={`Delete ${design.name}`} onClick={() => remove(design)} className="flex h-11 w-11 shrink-0 items-center justify-center text-[#f0a08a]"><PiTrash size={14} /></button>
              </div>
            </li>
          ))}
        </ul>
      ))}
    </>
  );
}
