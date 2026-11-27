"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ICONS, type NavItem } from "./navIcons";

export type MoreItem = NavItem;

/** The "More" grid on phones: big, labelled tiles, the current page marked. */
export default function MoreList({ items }: { items: MoreItem[] }) {
  const pathname = usePathname();
  return (
    <ul className="grid grid-cols-3 gap-2 pb-2">
      {items.map(({ href, label, icon, badge }) => {
        const [Outline, Filled] = NAV_ICONS[icon];
        const active = href === "/admin" ? pathname === "/admin" || pathname.startsWith("/admin/leads") : pathname === href || pathname.startsWith(`${href}/`);
        const Icon = active ? Filled : Outline;
        return (
          <li key={href}>
            <Link href={href} aria-current={active ? "page" : undefined} className={`press relative flex aspect-square flex-col items-center justify-center gap-2 border text-xs transition-colors ${active ? "border-[#a8323c] bg-[#82000d]/20 text-white" : "border-white/10 bg-white/[0.02] text-white/70"}`}>
              <Icon size={24} aria-hidden="true" className={active ? "text-[#cea8aa]" : ""} />
              {label}
              {badge ? <span className="absolute right-2 top-2 min-w-[18px] rounded-full bg-[#f0a08a] px-1 text-center text-[10px] font-bold leading-[18px] text-[#1c1714]">{badge > 99 ? "99+" : badge}</span> : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
