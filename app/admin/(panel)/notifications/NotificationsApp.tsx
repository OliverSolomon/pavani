"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PiChecks, PiGearSix } from "react-icons/pi";
import { useNotifications } from "@/components/admin/NotificationBell";
import { NotificationIcon, timeAgoShort } from "@/components/admin/notificationUi";

export default function NotificationsApp() {
  const router = useRouter();
  const { items, unread, markRead } = useNotifications(200);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [now, setNow] = useState(0);
  useEffect(() => { const timer = setTimeout(() => setNow(Date.now()), 0); return () => clearTimeout(timer); }, [items]);
  const list = onlyUnread ? items.filter((item) => !item.read_at) : items;

  // Group by day for a calmer list.
  const groups = new Map<string, typeof list>();
  for (const item of list) {
    const day = new Date(item.created_at);
    const key = now && new Date(now).toDateString() === day.toDateString() ? "Today" : day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }

  return (
    <div className="max-w-2xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl">Notifications</h1>
          <p className="mt-1 text-sm text-white/55">{unread ? `${unread} unread` : "You are all caught up."}</p>
        </div>
        <div className="flex gap-2">
          {unread > 0 && <button type="button" onClick={() => void markRead()} className="press inline-flex min-h-11 items-center gap-2 border border-white/20 px-3 text-[10px] font-bold uppercase tracking-[0.14em]"><PiChecks size={15} aria-hidden="true" /> Mark all read</button>}
          <Link href="/admin/account#notifications" aria-label="Notification settings" className="press flex h-11 w-11 items-center justify-center border border-white/15 text-white/70"><PiGearSix size={18} /></Link>
        </div>
      </div>
      <div className="mt-5 flex border border-white/15" role="group" aria-label="Show">
        {[false, true].map((value) => (
          <button key={String(value)} type="button" aria-pressed={onlyUnread === value} onClick={() => setOnlyUnread(value)} className={`min-h-10 flex-1 text-xs ${onlyUnread === value ? "bg-[#82000d] text-white" : "text-white/60"}`}>{value ? "Unread" : "All"}</button>
        ))}
      </div>
      {list.length === 0 && <p className="mt-6 border border-white/10 bg-[#251e1a] px-6 py-12 text-center text-sm text-white/50">Nothing here.</p>}
      {[...groups].map(([day, rows]) => (
        <section key={day} className="mt-6">
          <h2 className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">{day}</h2>
          <ul className="divide-y divide-white/[0.06] border border-white/10 bg-[#251e1a]">
            {rows.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => { void markRead([item.id]); if (item.link) router.push(item.link); }} className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-white/[0.04] ${item.read_at ? "" : "bg-[#82000d]/[0.08]"}`}>
                  <NotificationIcon kind={item.kind} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm leading-snug">{item.title}</span>
                    {item.body && <span className="mt-0.5 block text-xs leading-relaxed text-white/50">{item.body}</span>}
                    <span className="mt-1 block text-[10px] uppercase tracking-[0.12em] text-white/35">{item.actor_name ? `${item.actor_name} · ` : ""}{now ? timeAgoShort(item.created_at, now) : ""}</span>
                  </span>
                  {!item.read_at && <span aria-label="Unread" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#cea8aa]" />}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
