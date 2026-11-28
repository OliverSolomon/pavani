/**
 * Workspace modules and roles. Later modules add their permission here, to PERMISSIONS and to the
 * roles that should have it. Pages without a permission (shared, notifications, account) are open
 * to all staff.
 */
export type Permission = "leads" | "whatsapp" | "mail" | "posts" | "content" | "design" | "library" | "users";
export type StaffRole = "super_admin" | "admin" | "sales" | "marketing" | "guest";

export const ROLES: { id: StaffRole; label: string; summary: string; permissions: Permission[] }[] = [
  {
    id: "super_admin",
    label: "Super admin",
    summary: "Everything, including adding staff and changing roles.",
    permissions: ["leads", "whatsapp", "mail", "posts", "content", "design", "library", "users"],
  },
  {
    id: "admin",
    label: "Admin",
    summary: "Every module, but cannot manage staff.",
    permissions: ["leads", "whatsapp", "mail", "posts", "content", "design", "library"],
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
    summary: "Posts, content, design and the library.",
    permissions: ["posts", "content", "design", "library"],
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

export const PERMISSIONS: { id: Permission; label: string; summary: string }[] = [
  { id: "leads", label: "Leads", summary: "The lead inbox, lead details and notes." },
  { id: "whatsapp", label: "WhatsApp", summary: "WhatsApp conversations and click tracking." },
  { id: "mail", label: "Mail", summary: "The shared mailboxes." },
  { id: "posts", label: "Posts", summary: "Social posts and scheduling." },
  { id: "content", label: "Content", summary: "Website pages, listings and articles." },
  { id: "design", label: "Design", summary: "The design studio." },
  { id: "library", label: "Library", summary: "Photos and videos." },
  { id: "users", label: "Team", summary: "Adding staff, roles and groups." },
];

export const isPermission = (value: unknown): value is Permission => PERMISSIONS.some((item) => item.id === value);

/** Who is asking: a bare role, or a signed-in person whose group may override the role. */
export type Subject = StaffRole | { role: StaffRole; permissions?: Permission[] | null };

export function permissionsFor(subject: Subject): Permission[] {
  if (typeof subject !== "string" && subject.permissions) return subject.permissions;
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
];

/** Where a person lands, and where they are sent from a page their role does not include. */
export function homeFor(subject: Subject) {
  return HOME.find(([permission]) => can(subject, permission))?.[1] ?? "/admin/shared";
}
