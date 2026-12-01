"use client";
/* eslint-disable @next/next/no-img-element -- listing thumbnails come from the media edge. */

import { useEffect, useState } from "react";
import { PiBuildings, PiCheck, PiMagnifyingGlass, PiX } from "react-icons/pi";
import { Avatar, type AvatarPerson } from "./Avatars";

export interface PersonOption extends AvatarPerson {
  title?: string | null;
}

/** Tap people to pick them. Chosen people show first with a tick. */
export function PeoplePicker({ people, value, onChange, exclude = [] }: { people: PersonOption[]; value: string[]; onChange: (emails: string[]) => void; exclude?: string[] }) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const list = people
    .filter((person) => !exclude.includes(person.email))
    .filter((person) => !term || `${person.name} ${person.email} ${person.title ?? ""}`.toLowerCase().includes(term));
  return (
    <div>
      <label className="flex items-center gap-2 border border-white/15 px-3 focus-within:border-[#a8323c]">
        <PiMagnifyingGlass size={14} aria-hidden="true" className="text-white/40" />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search people" aria-label="Search people" className="min-h-11 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-white/30 sm:text-sm" />
      </label>
      <ul className="mt-2 max-h-64 overflow-y-auto overscroll-contain">
        {list.length === 0 && <li className="px-2 py-4 text-center text-xs text-white/45">No one matches.</li>}
        {list.map((person) => {
          const on = value.includes(person.email);
          return (
            <li key={person.email}>
              <button type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((email) => email !== person.email) : [...value, person.email])} className={`flex min-h-12 w-full items-center gap-3 px-2 text-left transition-colors ${on ? "bg-[#82000d]/15" : "hover:bg-white/5"}`}>
                <Avatar person={person} size={32} ring={false} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{person.name}</span>
                  <span className="block truncate text-xs text-white/45">{person.title || person.email}</span>
                </span>
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center border ${on ? "border-[#cea8aa] bg-[#82000d] text-white" : "border-white/25"}`}>{on && <PiCheck size={12} aria-hidden="true" />}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export interface PropertyOption {
  id: string;
  title: string;
  listingType: string | null;
  location: string | null;
  image: string | null;
  /** The listing's slug, for links and for lead attribution. */
  slug?: string | null;
}

export interface PickedProperty {
  id: string;
  title: string;
  slug?: string | null;
}

/** Search published listings and pick one. The pick carries the Sanity id, title and slug. */
export function PropertyPicker({ value, onChange }: { value: PickedProperty | null; onChange: (property: PickedProperty | null, option?: PropertyOption) => void }) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<PropertyOption[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      fetch(`/api/admin/properties?q=${encodeURIComponent(query)}`).then((response) => response.json()).then((data) => setItems(data.items ?? [])).catch(() => setItems([]));
    }, 180);
    return () => clearTimeout(timer);
  }, [open, query]);

  if (value && !open) {
    return (
      <div className="flex min-h-11 items-center gap-2 border border-[#a8323c]/50 bg-[#82000d]/10 px-3">
        <PiBuildings size={16} aria-hidden="true" className="shrink-0 text-[#cea8aa]" />
        <span className="min-w-0 flex-1 truncate text-sm">{value.title}</span>
        <button type="button" onClick={() => setOpen(true)} className="min-h-9 px-2 text-xs text-[#cea8aa]">Change</button>
        <button type="button" aria-label="Remove property" onClick={() => onChange(null)} className="min-h-9 px-1 text-white/50"><PiX size={13} /></button>
      </div>
    );
  }
  return (
    <div>
      <label className="flex items-center gap-2 border border-white/15 px-3 focus-within:border-[#a8323c]">
        <PiBuildings size={15} aria-hidden="true" className="text-white/40" />
        <input value={query} onFocus={() => setOpen(true)} onChange={(event) => setQuery(event.target.value)} placeholder="Search listings by name or area" aria-label="Search listings" className="min-h-11 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-white/30 sm:text-sm" />
      </label>
      {open && (
        <ul className="mt-1 max-h-60 overflow-y-auto overscroll-contain border border-white/10 bg-[#2c2420]">
          {items.length === 0 && <li className="px-3 py-4 text-center text-xs text-white/45">No listings found.</li>}
          {items.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => { onChange({ id: item.id, title: item.title, slug: item.slug ?? null }, item); setOpen(false); setQuery(""); }} className="flex min-h-14 w-full items-center gap-3 px-2 text-left hover:bg-white/5">
                {item.image ? <img src={item.image} alt="" className="h-10 w-14 shrink-0 object-cover" /> : <span className="flex h-10 w-14 shrink-0 items-center justify-center bg-white/5"><PiBuildings size={16} className="text-white/30" /></span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{item.title}</span>
                  <span className="block truncate text-xs capitalize text-white/45">{[item.listingType, item.location].filter(Boolean).join(" · ")}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
