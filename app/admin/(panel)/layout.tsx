import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { can, homeFor, permissionsFor, roleLabel } from "@/lib/auth/roles";
import { getPool } from "@/lib/db";
import { DEFAULT_CHANNELS, NOTIFICATION_KINDS, type NotificationPrefs } from "@/lib/notify";
import { Avatar } from "@/components/admin/Avatars";
import BottomNav from "@/components/admin/BottomNav";
import LaunchSplash from "@/components/admin/LaunchSplash";
import type { NavItem } from "@/components/admin/navIcons";
import NotificationBell from "@/components/admin/NotificationBell";
import PwaClient from "@/components/admin/PwaClient";
import Toasts from "@/components/admin/Toasts";
import WelcomeFlow from "@/components/admin/WelcomeFlow";
import AdminNav from "./AdminNav";
import { NAV } from "./nav";
import SignOutButton from "./SignOutButton";

// Private, per-request data. None of it may be prerendered or cached.
export const dynamic = "force-dynamic";

// The install manifest is linked only from signed-in pages, so visitors and the login page are
// never offered an install. The public site links its own non-installable manifest.
export const metadata: Metadata = { manifest: "/admin.webmanifest" };

/**
 * Badge counts for menu items, keyed by href. A module adds its own count here
 * (for example open to-dos due today). A failed count never breaks the page.
 */
async function badges(email: string): Promise<Record<string, number>> {
  void email;
  return {};
}

/** The person's profile row; null when they have none yet, undefined when it could not be read. */
async function profile(email: string) {
  try {
    const result = await getPool()?.query<{ display_name: string | null; avatar_url: string | null; notify_prefs: NotificationPrefs & { onboarded?: boolean } }>(
      "SELECT display_name, avatar_url, notify_prefs FROM staff_profiles WHERE email = $1",
      [email]
    );
    return result ? (result.rows[0] ?? null) : undefined;
  } catch {
    return undefined;
  }
}

export default async function AdminPanelLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireAdmin();
  const [counts, me] = await Promise.all([badges(staff.email).catch(() => ({}) as Record<string, number>), profile(staff.email)]);
  const person = { email: staff.email, name: me?.display_name || staff.name, avatarUrl: me?.avatar_url };
  const allowed = NAV.filter((item) => !item.permission || can(staff, item.permission));
  const items: NavItem[] = allowed.map(({ href, label, icon, group }) => ({ href, label, icon, group, badge: counts[href] || undefined }));

  // Phone tabs: home first, then up to two pinned modules; Alerts is added by the bar itself.
  const home = homeFor(staff);
  const homeItem = items.find((item) => item.href === home);
  const pinned = items.filter((item) => allowed.find((entry) => entry.href === item.href)?.tab && item.href !== home).slice(0, 2);
  const tabs = [...(homeItem ? [homeItem] : []), ...pinned];
  const onBar = new Set([...tabs.map((tab) => tab.href), "/admin/notifications"]);
  const more = items.filter((item) => !onBar.has(item.href));

  return (
    <div className="admin-shell lg:flex">
      <PwaClient />
      <Toasts />
      <LaunchSplash />
      <WelcomeFlow
        // A new person has no profile row yet; a failed read never shows it, so it can't nag.
        show={me !== undefined && !me?.notify_prefs?.onboarded}
        name={person.name}
        kinds={NOTIFICATION_KINDS}
        defaults={DEFAULT_CHANNELS}
        prefs={me?.notify_prefs ?? {}}
        permissions={permissionsFor(staff)}
      />
      <aside className="sticky top-0 z-30 border-b border-white/10 bg-[#1c1714]/95 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-r">
        <div className="flex h-14 items-center justify-between gap-2 px-4 lg:h-20 lg:pl-6 lg:pr-3">
          {/* Stacked in the 240px sidebar so the wordmark and the bell never collide. */}
          {/* The wordmark keeps the brand's spaced capitals; everything else in the workspace is sentence case. */}
          <Link href={home} className="brand-caps min-w-0 whitespace-nowrap text-base font-semibold uppercase tracking-[0.18em] lg:leading-none">
            <span className="lg:block lg:text-lg">Pavani</span>{" "}
            <span className="text-white/65 lg:mt-1.5 lg:block lg:text-xs lg:font-medium lg:normal-case lg:tracking-normal">Workspace</span>
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <div className="hidden lg:block"><NotificationBell /></div>
            <Link href="/admin/account" aria-label="Your account" className="press ml-1 lg:hidden">
              <Avatar person={person} size={30} ring={false} />
            </Link>
          </div>
        </div>
        <div className="sidebar-scroll hidden min-h-0 lg:block lg:flex-1 lg:overflow-y-auto">
          <AdminNav items={items} />
        </div>
        <div className="hidden items-center gap-3 border-t border-white/10 px-5 py-4 lg:flex">
          <Link href="/admin/account" className="flex min-w-0 flex-1 items-center gap-3">
            <Avatar person={person} size={34} ring={false} />
            <span className="min-w-0">
              <span className="block truncate text-sm">{person.name}</span>
              <span className="block truncate text-xs text-white/65">{staff.groupName ?? roleLabel(staff.role)}</span>
            </span>
          </Link>
          <SignOutButton compact />
        </div>
      </aside>
      <main className="mx-auto w-full min-w-0 max-w-[1500px] px-4 py-6 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:px-8 lg:py-8 lg:pb-8">
        {children}
      </main>
      <BottomNav tabs={tabs} more={more} />
    </div>
  );
}
