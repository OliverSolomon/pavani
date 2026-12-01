"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { PiDotsThreeOutline, PiDotsThreeOutlineFill } from "react-icons/pi";
import { useNotifications } from "./NotificationBell";
import Sheet from "./Sheet";
import MoreList from "./MoreList";
import { NAV_ICONS, type NavItem } from "./navIcons";

const matches = (href: string, path: string) =>
  href === "/admin" ? path === "/admin" || path.startsWith("/admin/leads") : path === href || path.startsWith(`${href}/`);

/**
 * Phone navigation: home, up to two pinned modules, Alerts and More. Always labelled, with an active
 * pill. Hidden while the keyboard is open so it never covers a field.
 */
export default function BottomNav({ tabs, more }: { tabs: NavItem[]; more: NavItem[] }) {
  const pathname = usePathname();
  const { unread } = useNotifications(1);
  const [keyboard, setKeyboard] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const check = () => setKeyboard(window.innerHeight - viewport.height > 150);
    viewport.addEventListener("resize", check);
    return () => viewport.removeEventListener("resize", check);
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => setMoreOpen(false), 0);
    return () => clearTimeout(timer);
  }, [pathname]);

  const all: NavItem[] = [...tabs, { href: "/admin/notifications", label: "Alerts", icon: "notifications", badge: unread }];
  const shown = all.filter((tab, index) => all.findIndex((other) => other.href === tab.href) === index);
  const onMore = !shown.some((tab) => matches(tab.href, pathname));

  return (
    <>
      <nav aria-label="Main" className={`kbottom fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#1c1714]/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl transition-transform duration-200 lg:hidden ${keyboard ? "translate-y-full" : ""}`}>
        <ul className="mx-auto grid h-16 max-w-lg" style={{ gridTemplateColumns: `repeat(${shown.length + (more.length ? 1 : 0)}, minmax(0, 1fr))` }}>
          {shown.map(({ href, label, icon, badge }) => {
            const active = matches(href, pathname);
            const [Outline, Filled] = NAV_ICONS[icon];
            const Glyph = active ? Filled : Outline;
            return (
              <li key={href} className="min-w-0">
                <Link href={href} aria-current={active ? "page" : undefined} className="press flex h-full flex-col items-center justify-center gap-1">
                  <span className={`relative flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200 ${active ? "bg-[#82000d]/40 text-[#f0dcdd]" : "text-white/55"}`}>
                    <Glyph size={21} aria-hidden="true" />
                    {badge ? <span className="absolute right-2 top-0 min-w-[16px] rounded-full bg-[#f0a08a] px-1 text-center text-[9px] font-bold leading-4 text-[#1c1714]">{badge > 99 ? "99+" : badge}</span> : null}
                  </span>
                  <span className={`max-w-full truncate px-1 text-[10px] font-semibold tracking-wide ${active ? "text-white" : "text-white/50"}`}>{label}</span>
                </Link>
              </li>
            );
          })}
          {more.length > 0 && (
            <li>
              <button type="button" onClick={() => setMoreOpen(true)} aria-expanded={moreOpen} className="press flex h-full w-full flex-col items-center justify-center gap-1">
                <span className={`flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200 ${onMore ? "bg-[#82000d]/40 text-[#f0dcdd]" : "text-white/55"}`}>
                  {onMore ? <PiDotsThreeOutlineFill size={21} aria-hidden="true" /> : <PiDotsThreeOutline size={21} aria-hidden="true" />}
                </span>
                <span className={`text-[10px] font-semibold tracking-wide ${onMore ? "text-white" : "text-white/50"}`}>More</span>
              </button>
            </li>
          )}
        </ul>
      </nav>
      <Sheet open={moreOpen} onOpenChange={setMoreOpen} title="Everything else">
        <MoreList items={more} />
      </Sheet>
    </>
  );
}
