import "server-only";
import { ownerEmails } from "@/lib/auth/admin";
import { can, isPermission, isStaffRole, type Permission, type StaffRole } from "@/lib/auth/roles";
import { getPool } from "@/lib/db";

export interface Person {
  email: string;
  name: string;
  title: string | null;
  avatarUrl: string | null;
  role: StaffRole;
  permissions: Permission[] | null;
  owner: boolean;
}

/** Everyone who can sign in, with their profile. Used for pickers, avatars and fan-out. */
export async function listPeople(): Promise<Person[]> {
  const pool = getPool();
  if (!pool) return [];
  const owners = ownerEmails();
  const { rows } = await pool.query<{
    email: string;
    name: string | null;
    role: string;
    permissions: string[] | null;
    display_name: string | null;
    title: string | null;
    avatar_url: string | null;
  }>(
    `WITH everyone AS (
       SELECT s.email, s.name, s.role, g.permissions
         FROM staff_users s LEFT JOIN staff_groups g ON g.id = s.group_id
        WHERE s.active
       UNION ALL
       SELECT email, NULL, 'super_admin', NULL FROM unnest($1::text[]) AS email
     )
     SELECT DISTINCT ON (e.email) e.email, e.name, e.role, e.permissions, p.display_name, p.title, p.avatar_url
       FROM everyone e LEFT JOIN staff_profiles p ON p.email = e.email
      ORDER BY e.email, (e.role = 'super_admin') DESC`,
    [owners]
  );
  return rows
    .filter((row) => isStaffRole(row.role))
    .map((row) => ({
      email: row.email,
      name: row.display_name || row.name || row.email.split("@")[0],
      title: row.title,
      avatarUrl: row.avatar_url,
      role: row.role as StaffRole,
      permissions: row.permissions ? row.permissions.filter(isPermission) : null,
      owner: owners.includes(row.email),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function peopleWith(permission: Permission) {
  return (await listPeople()).filter((person) => can(person, permission));
}

export const initials = (name: string) =>
  name
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("") || "?";
