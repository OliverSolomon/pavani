"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ICONS, type NavItem } from "@/components/admin/navIcons";

export type { NavItem };

/** The deepest matching link wins, so /admin only lights up on the lead pages. */
export function activeHref(pathname: string, items: { href: string }[]) {
  const matches = items.filter((item) =>
    item.href === "/admin"
      ? pathname === "/admin" || pathname.startsWith("/admin/leads")
      : pathname === item.href || pathname.startsWith(`${item.href}/`)
  );
  return matches.sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;
}

export default function AdminNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const current = activeHref(pathname, items);
  return (
    <nav aria-label="Workspace" className="flex flex-col gap-1 px-3 pb-2">
      {items.map(({ href, label, icon, badge }) => {
        const [Outline, Filled] = NAV_ICONS[icon];
        const active = href === current;
        const Icon = active ? Filled : Outline;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`relative flex min-h-11 shrink-0 items-center gap-2.5 px-3 text-[11px] font-semibold uppercase tracking-[0.12em] transition-colors duration-150 ${
              active ? "bg-[#82000d]/25 text-white" : "text-white/60 hover:bg-white/5 hover:text-white"
            }`}
          >
            <span
              aria-hidden="true"
              className={`absolute bottom-2 left-0 top-2 w-0.5 bg-[#cea8aa] transition-opacity duration-150 ${active ? "opacity-100" : "opacity-0"}`}
            />
            <Icon size={17} aria-hidden="true" className={active ? "text-[#cea8aa]" : undefined} />
            {label}
            {badge ? (
              <span className="ml-auto min-w-5 rounded-full bg-[#f0a08a] px-1.5 text-center text-[10px] leading-5 tracking-normal text-[#1c1714] tabular-nums">
                {badge > 99 ? "99+" : badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
