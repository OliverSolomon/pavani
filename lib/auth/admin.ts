import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getPool } from "@/lib/db";
import { getAuth } from "@/lib/auth/server";
import { can, homeFor, isPermission, isStaffRole, type Permission, type StaffRole } from "@/lib/auth/roles";

export interface StaffMember {
  email: string;
  name: string;
  role: StaffRole;
  /** Set when the person is in a custom group: these replace the role's permissions. */
  permissions: Permission[] | null;
  groupName: string | null;
}

interface Access {
  role: StaffRole;
  permissions: Permission[] | null;
  groupName: string | null;
}

/** Owners listed in ADMIN_EMAILS. They are always super admins and cannot be changed in the app. */
export function ownerEmails() {
  return (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

export const isOwnerEmail = (email: string) => ownerEmails().includes(email.toLowerCase());

async function accessFor(email: string): Promise<Access | null> {
  if (isOwnerEmail(email)) return { role: "super_admin", permissions: null, groupName: null };
  try {
    const result = await getPool()?.query<{ role: string; permissions: string[] | null; group_name: string | null }>(
      `SELECT s.role, g.permissions, g.name AS group_name
         FROM staff_users s LEFT JOIN staff_groups g ON g.id = s.group_id
        WHERE s.email = $1 AND s.active`,
      [email]
    );
    const row = result?.rows[0];
    if (!row || !isStaffRole(row.role)) return null;
    return { role: row.role, permissions: row.permissions ? row.permissions.filter(isPermission) : null, groupName: row.group_name };
  } catch (error) {
    // Access fails closed: if the role cannot be read, only owners get in. It is reported as
    // unavailable rather than "no access", so a database hiccup never signs a member of staff out.
    console.error("Staff role lookup failed:", error);
    throw new AccessUnavailableError();
  }
}

/** The role could not be read (usually the database waking up). Pages show "Try again"; nothing is granted. */
export class AccessUnavailableError extends Error {
  constructor() {
    super("Your access could not be checked just now. Please try again.");
    this.name = "AccessUnavailableError";
  }
}

/** The signed-in staff member for this request, or null. Roles are read fresh so removal takes effect at once. */
export const currentStaff = cache(async (): Promise<StaffMember | null> => {
  const auth = getAuth();
  if (!auth) return null;
  const { data: session } = await auth.getSession();
  const email = session?.user?.email?.toLowerCase();
  if (!email) return null;
  const access = await accessFor(email);
  return access ? { email, name: session?.user?.name || email, ...access } : null;
});

/** Every admin page and action calls this. Being signed in alone is not enough. */
export async function requireAdmin(permission?: Permission | Permission[]) {
  const auth = getAuth();
  if (!auth) redirect("/admin/login");
  const { data: session } = await auth.getSession();
  if (!session?.user?.email) redirect("/admin/login");
  const staff = await currentStaff();
  if (!staff) redirect("/admin/login?denied=1");
  if (permission && !can(staff, permission)) redirect(homeFor(staff));
  return staff;
}

/** For admin API routes: null instead of a redirect, and writes must come from this site. */
export async function adminFromRequest(request: Request, permission?: Permission | Permission[]) {
  if (request.method !== "GET") {
    const origin = request.headers.get("origin");
    const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
    if (!origin || !host || new URL(origin).host !== host) return null;
  }
  const staff = await currentStaff().catch((error) => {
    if (error instanceof AccessUnavailableError) return null;
    throw error;
  });
  if (!staff || (permission && !can(staff, permission))) return null;
  return staff;
}

export async function audit(actor: string, action: string, target?: string | null, details: object = {}) {
  try {
    await getPool()?.query(
      "INSERT INTO admin_audit (actor_email, action, target, details) VALUES ($1, $2, $3, $4)",
      [actor, action, target ?? null, JSON.stringify(details)]
    );
  } catch (error) {
    console.error("Audit write failed:", error);
  }
}
