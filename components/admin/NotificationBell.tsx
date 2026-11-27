"use client";

import * as Popover from "@radix-ui/react-popover";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PiBell, PiChecks } from "react-icons/pi";
import { NotificationIcon, timeAgoShort } from "./notificationUi";

export interface NotificationRow {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  actor: string | null;
  actor_name: string | null;
  read_at: string | null;
  created_at: string;
}

/**
 * One shared feed for the whole page: the bell, the bottom bar and the Notifications page
 * all read the same store, so there is a single request every 45 seconds rather than one each.
 */
const feed = {
  items: [] as NotificationRow[],
  unread: 0,
  listeners: new Set<() => void>(),
  timer: null as ReturnType<typeof setInterval> | null,
  inflight: null as Promise<void> | null,
};

function emit() {
  feed.listeners.forEach((listener) => listener());
}

function loadFeed() {
  feed.inflight ??= (async () => {
    try {
      const response = await fetch("/api/admin/notifications", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      feed.items = data.items as NotificationRow[];
      feed.unread = data.unread;
      emit();
    } catch {
      // Offline: keep what we have.
    } finally {
      feed.inflight = null;
    }
  })();
  return feed.inflight;
}

const refreshFeed = () => void loadFeed();

function subscribe(listener: () => void) {
  feed.listeners.add(listener);
  if (feed.listeners.size === 1) {
    void loadFeed();
    feed.timer = setInterval(() => { if (document.visibilityState === "visible") void loadFeed(); }, 45_000);
    window.addEventListener("pavani:notification", refreshFeed);
    window.addEventListener("focus", refreshFeed);
  }
  return () => {
    feed.listeners.delete(listener);
    if (!feed.listeners.size) {
      if (feed.timer) clearInterval(feed.timer);
      feed.timer = null;
      window.removeEventListener("pavani:notification", refreshFeed);
      window.removeEventListener("focus", refreshFeed);
    }
  };
}

export function useNotifications(limit = 8) {
  const [, setVersion] = useState(0);
  useEffect(() => subscribe(() => setVersion((value) => value + 1)), []);

  const markRead = useCallback(async (ids?: string[]) => {
    feed.items = feed.items.map((item) => (!ids || ids.includes(item.id) ? { ...item, read_at: item.read_at ?? new Date().toISOString() } : item));
    feed.unread = ids ? Math.max(0, feed.unread - ids.length) : 0;
    emit();
    await fetch("/api/admin/notifications", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "read", ids }) }).catch(() => undefined);
  }, []);

  return { items: feed.items.slice(0, limit), unread: feed.unread, markRead, reload: loadFeed };
}

export default function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { items, unread, markRead } = useNotifications();
  // New arrivals while the app is open show as a toast with a way straight to them.
  const seen = useRef<string | null>(null);
  useEffect(() => {
    const newest = items[0];
    if (!newest) return;
    if (seen.current && newest.id !== seen.current && !newest.read_at && Number(newest.id) > Number(seen.current)) {
      toast(newest.title, {
        description: newest.body ?? undefined,
        action: newest.link ? { label: "Open", onClick: () => { void markRead([newest.id]); router.push(newest.link!); } } : undefined,
      });
    }
    seen.current = newest.id;
  }, [items, markRead, router]);
  const [now, setNow] = useState(0);
  useEffect(() => { if (open) setTimeout(() => setNow(Date.now()), 0); }, [open]);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button type="button" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} className="press relative flex h-10 w-10 items-center justify-center text-white/70 transition-colors hover:text-white">
          <PiBell size={20} aria-hidden="true" />
          {unread > 0 && (
            <span className="absolute right-1 top-1 min-w-[18px] rounded-full bg-[#f0a08a] px-1 text-center text-[10px] font-bold leading-[18px] text-[#1c1714] tabular-nums">{unread > 99 ? "99+" : unread}</span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={12} className="kpop-content z-[90] w-[min(24rem,calc(100vw-24px))] border border-white/12 bg-[#2c2420]/95 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.65)] backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <p className="font-serif text-lg">Notifications</p>
            {unread > 0 && (
              <button type="button" onClick={() => void markRead()} className="inline-flex min-h-9 items-center gap-1.5 px-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[#cea8aa]">
                <PiChecks size={14} aria-hidden="true" /> Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-[min(26rem,60dvh)] overflow-y-auto overscroll-contain">
            {items.length === 0 && <li className="px-4 py-10 text-center text-sm text-white/50">You are all caught up.</li>}
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => { void markRead([item.id]); setOpen(false); if (item.link) router.push(item.link); }}
                  className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[0.05] ${item.read_at ? "" : "bg-[#82000d]/[0.08]"}`}
                >
                  <NotificationIcon kind={item.kind} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm leading-snug">{item.title}</span>
                    {item.body && <span className="mt-0.5 line-clamp-2 block text-xs leading-relaxed text-white/50">{item.body}</span>}
                    <span className="mt-1 block text-[10px] uppercase tracking-[0.12em] text-white/35">
                      {item.actor_name ? `${item.actor_name} · ` : ""}{now ? timeAgoShort(item.created_at, now) : ""}
                    </span>
                  </span>
                  {!item.read_at && <span aria-label="Unread" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#cea8aa]" />}
                </button>
              </li>
            ))}
          </ul>
          <Link href="/admin/notifications" onClick={() => setOpen(false)} className="block border-t border-white/10 px-4 py-3 text-center text-[10px] font-bold uppercase tracking-[0.16em] text-white/60 hover:text-white">
            See all and settings
          </Link>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
