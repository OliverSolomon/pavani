/**
 * Workspace modules and roles. Later modules add their permission here, to PERMISSIONS and to the
 * roles that should have it. Pages without a permission (shared, notifications, account) are open
 * to all staff.
 *
 * Most modules are on or off. Search and Google Ads have levels, because Ads can spend money:
 * holding "search" is View, "search:edit" adds Edit and "search:manage" adds Manage. A higher level
 * always includes the lower ones, so can(staff, "search") means "at least View".
 */
export const LEVELLED = ["search", "ads"] as const;
export type LevelledModule = (typeof LEVELLED)[number];
export type Level = "view" | "edit" | "manage";
export type Permission =
  | "leads"
  | "whatsapp"
  | "mail"
  | "posts"
  | "content"
  | "design"
  | "library"
  | "users"
  | LevelledModule
  | `${LevelledModule}:edit`
  | `${LevelledModule}:manage`;
export type StaffRole = "super_admin" | "admin" | "sales" | "marketing" | "guest";

/** The permissions that give a level on a levelled module: Manage includes Edit, which includes View. */
export function grant(item: LevelledModule, level: Level): Permission[] {
  if (level === "manage") return [item, `${item}:edit`, `${item}:manage`];
  if (level === "edit") return [item, `${item}:edit`];
  return [item];
}

export const ROLES: { id: StaffRole; label: string; summary: string; permissions: Permission[] }[] = [
  {
    id: "super_admin",
    label: "Super admin",
    summary: "Everything, including the team, passwords and making other super admins.",
    permissions: ["leads", "whatsapp", "mail", "posts", "content", "design", "library", "users", ...grant("search", "manage"), ...grant("ads", "manage")],
  },
  {
    id: "admin",
    label: "Admin",
    summary: "Every module and the team: adds people, changes their role or group and sets passwords. Only a super admin can make someone a super admin.",
    permissions: ["leads", "whatsapp", "mail", "posts", "content", "design", "library", "users", ...grant("search", "manage"), ...grant("ads", "manage")],
  },
  {
    id: "sales",
    label: "Sales",
    summary: "Leads, WhatsApp and mail.",
    permissions: ["leads", "whatsapp", "mail"],
  },
  {
    id: "marketing",
    label: "Marketing",
    summary: "Posts, content, design and the library; SEO & Indexing and Google Ads at Edit (new ads start paused, no spend changes).",
    permissions: ["posts", "content", "design", "library", ...grant("search", "edit"), ...grant("ads", "edit")],
  },
  {
    id: "guest",
    label: "Guest",
    summary: "Only the items shared with them.",
    permissions: [],
  },
];

export const isStaffRole = (value: unknown): value is StaffRole => ROLES.some((role) => role.id === value);
export const roleLabel = (role: StaffRole) => ROLES.find((item) => item.id === role)?.label ?? role;

export const PERMISSIONS: { id: Permission; label: string; summary: string; levels?: Record<Level, string> }[] = [
  { id: "leads", label: "Leads", summary: "The lead inbox, lead details and notes." },
  { id: "whatsapp", label: "WhatsApp", summary: "WhatsApp conversations and click tracking." },
  { id: "mail", label: "Mail", summary: "The shared mailboxes." },
  { id: "posts", label: "Posts", summary: "Social posts and scheduling." },
  { id: "content", label: "Content", summary: "Website pages, listings and articles." },
  {
    id: "search",
    label: "SEO & Indexing",
    summary: "Google Search Console and Analytics reports, indexing and the daily crawl check.",
    levels: {
      view: "See search performance, indexing and the crawl check.",
      edit: "Also resubmit sitemaps, check pages in Google, send pages to IndexNow and run the crawl check.",
      manage: "Also connect Search Console and Analytics, and change the Google account used.",
    },
  },
  {
    id: "ads",
    label: "Google Ads",
    summary: "Campaigns, ads, keywords, budgets and their results.",
    levels: {
      view: "See campaigns and their results.",
      edit: "Also add keywords and exclusions, and create ads and campaigns (always paused).",
      manage: "Also turn campaigns and ads on, change budgets and bids, remove, launch, and connect the Ads account.",
    },
  },
  { id: "design", label: "Design", summary: "The design studio." },
  { id: "library", label: "Library", summary: "Photos and videos." },
  { id: "users", label: "Team", summary: "Adding staff, roles, groups and passwords." },
];

const PERMISSION_IDS = new Set<string>([...PERMISSIONS.map((item) => item.id), ...LEVELLED.flatMap((item) => grant(item, "manage"))]);
export const isPermission = (value: unknown): value is Permission => typeof value === "string" && PERMISSION_IDS.has(value);

/** Fills in the levels a higher one implies, so a stored "ads:manage" also grants "ads:edit" and "ads". */
export function withImplied(permissions: readonly Permission[]): Permission[] {
  const out = new Set<Permission>(permissions);
  for (const item of LEVELLED) {
    if (out.has(`${item}:manage`)) out.add(`${item}:edit`);
    if (out.has(`${item}:edit`)) out.add(item);
  }
  return [...out];
}

/** The highest level someone holds on a levelled module, or null for none. */
export function levelOf(subject: Subject, item: LevelledModule): Level | null {
  const granted = permissionsFor(subject);
  if (granted.includes(`${item}:manage`)) return "manage";
  if (granted.includes(`${item}:edit`)) return "edit";
  return granted.includes(item) ? "view" : null;
}

export const LEVEL_LABELS: Record<Level, string> = { view: "View", edit: "Edit", manage: "Manage" };

/** Readable names for a set of permissions, one per module: "Leads", "SEO & Indexing · Manage". */
export function permissionLabels(permissions: readonly Permission[]): string[] {
  const granted = withImplied(permissions);
  return PERMISSIONS.filter((item) => granted.includes(item.id)).map((item) => {
    const level = item.levels ? levelOf({ role: "guest", permissions: granted }, item.id as LevelledModule) : null;
    return level ? `${item.label} · ${LEVEL_LABELS[level]}` : item.label;
  });
}

/** Who is asking: a bare role, or a signed-in person whose group may override the role. */
export type Subject = StaffRole | { role: StaffRole; permissions?: Permission[] | null };

export function permissionsFor(subject: Subject): Permission[] {
  if (typeof subject !== "string" && subject.permissions) return withImplied(subject.permissions);
  const role = typeof subject === "string" ? subject : subject.role;
  return ROLES.find((item) => item.id === role)?.permissions ?? [];
}

export function can(subject: Subject, needed: Permission | Permission[]) {
  const granted = permissionsFor(subject);
  return (Array.isArray(needed) ? needed : [needed]).some((permission) => granted.includes(permission));
}

const HOME: [Permission, string][] = [
  ["leads", "/admin"],
  ["whatsapp", "/admin/whatsapp"],
  ["content", "/admin/content"],
  ["posts", "/admin/posts"],
  ["mail", "/admin/mail"],
  ["search", "/admin/search"],
  ["ads", "/admin/ads"],
];

/** Super admins outrank admins, who outrank everyone else. Nobody gives a role above their own. */
const ROLE_RANK: Record<StaffRole, number> = { super_admin: 3, admin: 2, sales: 1, marketing: 1, guest: 0 };
export const canAssignRole = (actor: StaffRole, role: StaffRole) => ROLE_RANK[role] <= ROLE_RANK[actor];

/**
 * Keys on Workspace → Integrations. Email sending is for admins and super admins (anyone holding Team); WhatsApp
 * Business, which sends on the business's behalf, also needs WhatsApp. Groups never include Team, so a restricted
 * group never gets either.
 */
export function canEditIntegration(subject: Subject, group: "whatsapp" | "email") {
  if (!can(subject, "users")) return false;
  return group === "email" || can(subject, "whatsapp");
}

/** Where a person lands, and where they are sent from a page their role does not include. */
export function homeFor(subject: Subject) {
  return HOME.find(([permission]) => can(subject, permission))?.[1] ?? "/admin/shared";
}
