"use client";

import * as Popover from "@radix-ui/react-popover";
import { useId, useMemo, useRef, useState } from "react";
import { PiCaretDown, PiCheck, PiMagnifyingGlass } from "react-icons/pi";

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
  group?: string;
  disabled?: boolean;
}

/**
 * The admin dropdown. A themed listbox in a popover that opens from its trigger,
 * with arrow keys, type-to-jump, and a filter box once there are many options.
 */
export default function Select({
  value,
  onChange,
  options,
  placeholder = "Select",
  label,
  disabled,
  className = "",
  size = "md",
  align = "start",
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  label?: string;
  disabled?: boolean;
  className?: string;
  size?: "sm" | "md";
  align?: "start" | "end";
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const selected = options.find((option) => option.value === value);
  const searchable = options.length > 8;

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term ? options.filter((option) => `${option.label} ${option.hint ?? ""}`.toLowerCase().includes(term)) : options;
  }, [options, query]);

  /** Opening highlights the current choice and brings it into view. */
  function openList(next: boolean) {
    setOpen(next);
    if (!next) { setQuery(""); return; }
    const index = Math.max(0, options.findIndex((option) => option.value === value));
    setActive(index);
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" }));
  }

  function choose(option?: SelectOption) {
    if (!option || option.disabled) return;
    onChange(option.value);
    setOpen(false);
    setQuery("");
  }

  function move(delta: number) {
    if (!visible.length) return;
    let next = active;
    for (let step = 0; step < visible.length; step += 1) {
      next = (next + delta + visible.length) % visible.length;
      if (!visible[next]?.disabled) break;
    }
    setActive(next);
    listRef.current?.querySelector<HTMLElement>(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" });
  }

  function onKey(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown") { event.preventDefault(); move(1); }
    else if (event.key === "ArrowUp") { event.preventDefault(); move(-1); }
    else if (event.key === "Home") { event.preventDefault(); setActive(0); }
    else if (event.key === "End") { event.preventDefault(); setActive(visible.length - 1); }
    else if (event.key === "Enter") { event.preventDefault(); choose(visible[active]); }
    else if (!searchable && event.key.length === 1 && /\S/.test(event.key)) {
      const now = Date.now();
      typed.current = { text: now - typed.current.at < 600 ? typed.current.text + event.key.toLowerCase() : event.key.toLowerCase(), at: now };
      const hit = visible.findIndex((option) => option.label.toLowerCase().startsWith(typed.current.text));
      if (hit >= 0) { setActive(hit); listRef.current?.querySelector<HTMLElement>(`[data-index="${hit}"]`)?.scrollIntoView({ block: "nearest" }); }
    }
  }

  const height = size === "sm" ? "min-h-9 text-xs" : "min-h-11 text-sm";

  return (
    <Popover.Root open={open} onOpenChange={openList}>
      <Popover.Trigger asChild disabled={disabled}>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={label}
          onKeyDown={(event) => { if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) { event.preventDefault(); openList(true); } }}
          className={`kselect-trigger group inline-flex w-full min-w-0 items-center justify-between gap-2 border border-white/15 bg-[#1c1714]/60 px-3 text-left outline-none transition-[border-color,background-color] duration-150 hover:border-white/30 focus-visible:border-[#a8323c] disabled:opacity-40 data-[state=open]:border-[#a8323c] ${height} ${className}`}
        >
          <span className={`min-w-0 truncate ${selected ? "text-[#faf8f4]" : "text-white/40"}`}>{selected?.label ?? placeholder}</span>
          <PiCaretDown size={13} aria-hidden="true" className="shrink-0 text-white/45 transition-transform duration-200 group-data-[state=open]:rotate-180" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align={align}
          sideOffset={6}
          collisionPadding={12}
          onKeyDown={onKey}
          onOpenAutoFocus={(event) => { if (!searchable) { event.preventDefault(); listRef.current?.focus(); } }}
          className="kselect-content z-[90] w-[var(--radix-popover-trigger-width)] min-w-[12rem] max-w-[min(24rem,calc(100vw-24px))] overflow-hidden border border-white/12 bg-[#2c2420]/95 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.65),0_0_0_1px_rgba(127,208,193,0.06)] backdrop-blur-xl"
        >
          {searchable && (
            <div className="flex items-center gap-2 border-b border-white/10 px-3">
              <PiMagnifyingGlass size={14} aria-hidden="true" className="shrink-0 text-white/40" />
              <input autoFocus value={query} onChange={(event) => { setQuery(event.target.value); setActive(0); }} placeholder="Filter" aria-label="Filter options" className="min-h-10 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-white/30 sm:text-sm" />
            </div>
          )}
          <ul ref={listRef} id={listId} role="listbox" tabIndex={-1} aria-activedescendant={visible[active] ? `${listId}-${active}` : undefined} className="max-h-[min(18rem,50dvh)] overflow-y-auto overscroll-contain py-1 outline-none">
            {visible.length === 0 && <li className="px-3 py-3 text-xs text-white/45">No matches</li>}
            {visible.map((option, index) => {
              const header = option.group && option.group !== visible[index - 1]?.group ? option.group : null;
              const isSelected = option.value === value;
              return (
                <li key={option.value} role="presentation">
                  {header && <p className="px-3 pb-1 pt-2.5 text-[9px] font-bold uppercase tracking-[0.16em] text-white/35">{header}</p>}
                  <div
                    id={`${listId}-${index}`}
                    role="option"
                    data-index={index}
                    aria-selected={isSelected}
                    aria-disabled={option.disabled}
                    onPointerMove={() => setActive(index)}
                    onClick={() => choose(option)}
                    className={`mx-1 flex min-h-10 cursor-pointer select-none items-center gap-2.5 px-2.5 text-sm transition-colors duration-100 ${
                      index === active ? "bg-white/[0.07] text-white" : "text-white/75"
                    } ${option.disabled ? "pointer-events-none opacity-35" : ""}`}
                  >
                    <span className={`flex h-4 w-4 shrink-0 items-center justify-center ${isSelected ? "text-[#cea8aa]" : "text-transparent"}`}>
                      <PiCheck size={13} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{option.label}</span>
                      {option.hint && <span className="block truncate text-[11px] text-white/40">{option.hint}</span>}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
