import type { Permission } from "@/lib/auth/roles";
import type { NavIcon } from "@/components/admin/navIcons";

export interface NavEntry {
  href: string;
  label: string;
  icon: NavIcon;
  /** Only people whose role or group includes this module (or any of these) see it. No permission: all staff. */
  permission?: Permission | Permission[];
  /** Pinned as a phone tab next to the home tab (at most two are shown). Everything else goes in More. */
  tab?: boolean;
}

/**
 * The workspace menu, in order. Each module adds its own line here, for example
 *   { href: "/admin/shared", label: "Shared", icon: "shared", tab: true },
 */
export const NAV: NavEntry[] = [
  { href: "/admin", label: "Leads", icon: "leads", permission: "leads" },
  { href: "/admin/whatsapp", label: "WhatsApp", icon: "whatsapp", permission: "whatsapp" },
  { href: "/admin/tasks", label: "To-dos", icon: "tasks", tab: true },
  { href: "/admin/shared", label: "Shared", icon: "shared", tab: true },
  { href: "/admin/mail", label: "Mail", icon: "mail", permission: "mail" },
  { href: "/admin/content", label: "Content", icon: "content", permission: "content" },
  { href: "/admin/search", label: "Search", icon: "search", permission: "search" },
  { href: "/admin/ads", label: "Google Ads", icon: "ads", permission: "ads" },
  { href: "/admin/google", label: "Google", icon: "google", permission: ["search", "ads"] },
  { href: "/admin/library", label: "Library", icon: "library", permission: "library" },
  { href: "/admin/design", label: "Design", icon: "design", permission: "design" },
  { href: "/admin/posts", label: "Posts", icon: "posts", permission: "posts" },
  { href: "/admin/forms", label: "Forms", icon: "forms", permission: "leads" },
  { href: "/admin/team", label: "Team", icon: "team", permission: "users" },
  { href: "/admin/notifications", label: "Notifications", icon: "notifications" },
  { href: "/admin/account", label: "Account", icon: "account" },
];
