import { isOwnerEmail, ownerEmails, requireAdmin } from "@/lib/auth/admin";
import { latestLinks } from "@/lib/auth/invites";
import { catchUpAdminLogins } from "@/lib/auth/logins";
import { isPermission, isStaffRole, type Permission } from "@/lib/auth/roles";
import { getPool } from "@/lib/db";
import TeamApp, { type AccessRequest, type StaffGroup, type TeamMember } from "./TeamApp";

export const metadata = { title: "Team" };

const RANK: Record<string, number> = { super_admin: 0, admin: 1, marketing: 2, sales: 3, guest: 4 };

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ request?: string }> }) {
  const admin = await requireAdmin("users");
  const { request: openRequest } = await searchParams;
  const pool = getPool();
  const [result, groupRows, profiles, invited, requestRows] = await Promise.all([
    pool?.query<{ email: string; name: string | null; role: string; active: boolean; group_id: string | null }>(
      "SELECT email, name, role, active, group_id FROM staff_users ORDER BY lower(coalesce(name, email))"
    ),
    pool?.query<{ id: string; name: string; description: string; permissions: string[]; members: number }>(
      "SELECT g.id, g.name, g.description, g.permissions, (SELECT count(*)::int FROM staff_users s WHERE s.group_id = g.id) AS members FROM staff_groups g ORDER BY g.name"
    ),
    pool?.query<{ email: string; display_name: string | null; avatar_url: string | null }>("SELECT email, display_name, avatar_url FROM staff_profiles"),
    // People invited to co-edit an item who cannot sign in yet.
    pool?.query<{ email: string; titles: string[] }>("SELECT email, array_agg(title ORDER BY created_at) AS titles FROM shared_items GROUP BY email ORDER BY min(created_at)"),
    // Requests from /admin/request-access waiting for a decision. Before migration 0015 there are none.
    pool
      ?.query<{ id: string; email: string; name: string; message: string; created_at: Date }>("SELECT id::text, email, name, message, created_at FROM access_requests WHERE status = 'pending' ORDER BY created_at")
      .catch(() => null),
  ]);
  const rows = (result?.rows ?? []).filter((row) => !isOwnerEmail(row.email) && isStaffRole(row.role));
  // Admins could not manage the team before; a super admin's visit gives their logins the access they now need.
  if (admin.role === "super_admin" && !admin.permissions) {
    await catchUpAdminLogins(rows.filter((row) => row.active && !row.group_id && row.role === "admin").map((row) => row.email));
  }
  const profile = new Map((profiles?.rows ?? []).map((row) => [row.email, row]));
  const owners: TeamMember[] = ownerEmails().map((email) => ({ email, name: profile.get(email)?.display_name ?? null, role: "super_admin", active: true, owner: true, avatarUrl: profile.get(email)?.avatar_url }));
  const staff: TeamMember[] = rows
    .map((row) => ({ email: row.email, name: profile.get(row.email)?.display_name ?? row.name, role: row.role as TeamMember["role"], active: row.active, owner: false, groupId: row.group_id, avatarUrl: profile.get(row.email)?.avatar_url }))
    // Active people first, then by role (super admins at the top), then by name.
    .sort((a, b) => Number(b.active) - Number(a.active) || RANK[a.role] - RANK[b.role]);
  const links = await latestLinks([...owners, ...staff].map((member) => member.email)).catch(() => new Map());
  for (const member of [...owners, ...staff]) member.link = links.get(member.email) ?? null;
  const requests: AccessRequest[] = (requestRows?.rows ?? []).map((row) => ({ id: row.id, email: row.email, name: row.name, message: row.message, createdAt: new Date(row.created_at).toISOString() }));
  const known = new Set([...owners, ...staff].map((member) => member.email));
  const pending = (invited?.rows ?? []).filter((row) => !known.has(row.email)).map((row) => ({ email: row.email, titles: row.titles.slice(0, 3) }));
  const groups: StaffGroup[] = (groupRows?.rows ?? []).map((row) => ({ ...row, permissions: row.permissions.filter(isPermission) as Permission[] }));
  return <TeamApp members={[...owners, ...staff]} me={admin.email} myRole={admin.role} pending={pending} groups={groups} requests={requests} openRequest={openRequest ?? null} />;
}
