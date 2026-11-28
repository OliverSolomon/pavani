import type { Permission } from "@/lib/auth/roles";
import type { NavIcon } from "@/components/admin/navIcons";

export interface NavEntry {
  href: string;
  label: string;
  icon: NavIcon;
  /** Only people whose role or group includes this module see it. No permission: all staff. */
  permission?: Permission;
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
  { href: "/admin/shared", label: "Shared", icon: "shared", tab: true },
  { href: "/admin/forms", label: "Forms", icon: "forms", permission: "leads" },
  { href: "/admin/team", label: "Team", icon: "team", permission: "users" },
  { href: "/admin/notifications", label: "Notifications", icon: "notifications" },
  { href: "/admin/account", label: "Account", icon: "account" },
];
