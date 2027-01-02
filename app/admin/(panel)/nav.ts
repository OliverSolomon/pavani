import type { Permission } from "@/lib/auth/roles";
import type { NavGroup, NavIcon } from "@/components/admin/navIcons";

/** Anyone with a module that relies on a connection can see Team & settings → Integrations. */
export const INTEGRATIONS_VISIBLE_TO: Permission[] = ["search", "ads", "whatsapp", "mail", "posts", "content", "library", "users"];

export interface NavEntry {
  href: string;
  label: string;
  icon: NavIcon;
  /** Only people whose role or group includes this module (or any of these) see it. No permission: all staff. */
  permission?: Permission | Permission[];
  /** Pinned as a phone tab next to the home tab (at most two are shown). Everything else goes in More. */
  tab?: boolean;
  /** The sidebar section it sits in. No group: an everyday page, pinned at the top of the sidebar. */
  group?: NavGroup;
}

/** Sidebar sections, in order. Each stays open until it is closed, and opens by itself for the current page. */
export const NAV_GROUPS: { id: NavGroup; label: string }[] = [
  { id: "website", label: "Website" },
  { id: "marketing", label: "Marketing" },
  { id: "workspace", label: "Team & settings" },
];

/**
 * The workspace menu, in order: the everyday pages first, then each section. Each module adds its own line here,
 * for example
 *   { href: "/admin/shared", label: "Shared", icon: "shared", tab: true },
 */
export const NAV: NavEntry[] = [
  { href: "/admin", label: "Leads", icon: "leads", permission: "leads" },
  { href: "/admin/whatsapp", label: "WhatsApp Leads", icon: "whatsapp", permission: "whatsapp" },
  { href: "/admin/mail", label: "Mail", icon: "mail", permission: "mail" },
  { href: "/admin/tasks", label: "To-dos", icon: "tasks", tab: true },
  { href: "/admin/shared", label: "Shared", icon: "shared", tab: true },
  { href: "/admin/forms", label: "Forms", icon: "forms", permission: "leads" },
  { href: "/admin/content/property", label: "Listings", icon: "listings", permission: "content" },

  { href: "/admin/content", label: "Content", icon: "content", permission: "content", group: "website" },
  { href: "/admin/content/post", label: "Insights", icon: "blog", permission: "content", group: "website" },
  { href: "/admin/library", label: "Library", icon: "library", permission: "library", group: "website" },
  // The general settings singleton (site name, SEO, currency); brand, contact and social settings sit beside it in Content.
  { href: "/admin/content/generalSettings/generalSettings", label: "Site settings", icon: "settings", permission: "content", group: "website" },

  { href: "/admin/posts", label: "Social posts", icon: "posts", permission: "posts", group: "marketing" },
  { href: "/admin/design", label: "Design", icon: "design", permission: "design", group: "marketing" },
  { href: "/admin/search", label: "SEO & Indexing", icon: "search", permission: "search", group: "marketing" },
  { href: "/admin/ads", label: "Google Ads", icon: "ads", permission: "ads", group: "marketing" },

  { href: "/admin/team", label: "Team", icon: "team", permission: "users", group: "workspace" },
  // Google, WhatsApp Business, email sending, mailboxes, social accounts, IndexNow and the media CDN in one place.
  { href: "/admin/integrations", label: "Integrations", icon: "integrations", permission: [...INTEGRATIONS_VISIBLE_TO], group: "workspace" },
  { href: "/admin/notifications", label: "Notifications", icon: "notifications", group: "workspace" },
  { href: "/admin/account", label: "Your account", icon: "account", group: "workspace" },
];
