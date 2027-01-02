"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { PiCaretDown } from "react-icons/pi";
import { NAV_ICONS, type NavGroup, type NavItem } from "@/components/admin/navIcons";
import { NAV_GROUPS } from "./nav";

export type { NavItem };

const OPEN_KEY = "pavani-nav-open";

/** The deepest matching link wins, so /admin only lights up on the lead pages and Content not on Listings. */
export function activeHref(pathname: string, items: { href: string }[]) {
  const matches = items.filter((item) =>
    item.href === "/admin"
      ? pathname === "/admin" || pathname.startsWith("/admin/leads")
      : pathname === item.href || pathname.startsWith(`${item.href}/`)
  );
  return matches.sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;
}

function readOpen(): NavGroup[] {
  try {
    const saved = JSON.parse(localStorage.getItem(OPEN_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id): id is NavGroup => NAV_GROUPS.some((group) => group.id === id)) : [];
  } catch {
    return [];
  }
}

/**
 * The sidebar on wide screens. Everyday pages are pinned at the top; the rest sit in sections that stay open until
 * they are closed (remembered per browser). The section holding the current page opens by itself.
 */
export default function AdminNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const current = activeHref(pathname, items);
  const currentGroup = items.find((item) => item.href === current)?.group;
  const [open, setOpen] = useState<NavGroup[]>([]);

  useEffect(() => {
    const saved = readOpen();
    // After the first paint, so the server and browser render the same markup.
    const timer = setTimeout(() => setOpen(currentGroup && !saved.includes(currentGroup) ? [...saved, currentGroup] : saved), 0);
    return () => clearTimeout(timer);
  }, [currentGroup]);

  function toggle(group: NavGroup) {
    setOpen((list) => {
      const next = list.includes(group) ? list.filter((item) => item !== group) : [...list, group];
      try {
        localStorage.setItem(OPEN_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }

  const link = ({ href, label, icon, badge }: NavItem, nested = false) => {
    const [Outline, Filled] = NAV_ICONS[icon];
    const active = href === current;
    const Icon = active ? Filled : Outline;
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        className={`relative flex shrink-0 items-center gap-2.5 px-3 text-sm font-medium transition-colors duration-150 ${nested ? "min-h-10" : "min-h-11"} ${
          active ? "bg-[#82000d]/25 text-white" : "text-white/75 hover:bg-white/5 hover:text-white"
        }`}
      >
        <span
          aria-hidden="true"
          className={`absolute bottom-2 left-0 top-2 w-0.5 bg-[#cea8aa] transition-opacity duration-150 ${active ? "opacity-100" : "opacity-0"}`}
        />
        <Icon size={nested ? 16 : 17} aria-hidden="true" className={active ? "text-[#cea8aa]" : undefined} />
        {label}
        {badge ? (
          <span className="ml-auto min-w-5 rounded-full bg-[#f0a08a] px-1.5 text-center text-[10px] leading-5 tracking-normal text-[#1c1714] tabular-nums">
            {badge > 99 ? "99+" : badge}
          </span>
        ) : null}
      </Link>
    );
  };

  return (
    <nav aria-label="Workspace" className="flex flex-col gap-1 px-3 pb-2">
      {items.filter((item) => !item.group).map((item) => link(item))}
      {NAV_GROUPS.map((group) => {
        const members = items.filter((item) => item.group === group.id);
        if (!members.length) return null;
        const isOpen = open.includes(group.id);
        const holdsCurrent = members.some((item) => item.href === current);
        return (
          <div key={group.id} className="mt-2 border-t border-white/10 pt-2">
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={`nav-${group.id}`}
              onClick={() => toggle(group.id)}
              className="flex min-h-10 w-full items-center justify-between px-3 text-xs font-semibold text-white/65 transition-colors hover:text-white"
            >
              <span>
                {group.label}
                {!isOpen && holdsCurrent ? <span className="ml-2 inline-block h-1.5 w-1.5 rounded-full bg-[#cea8aa] align-middle" aria-label="(current page)" /> : null}
              </span>
              <PiCaretDown size={13} aria-hidden="true" className={`transition-transform duration-150 ${isOpen ? "rotate-180" : ""}`} />
            </button>
            {isOpen && (
              <div id={`nav-${group.id}`} className="flex flex-col gap-0.5">
                {members.map((item) => link(item, true))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
