import { isOwnerEmail, ownerEmails, requireAdmin } from "@/lib/auth/admin";
import { isPermission, isStaffRole, type Permission } from "@/lib/auth/roles";
import { getPool } from "@/lib/db";
import TeamApp, { type StaffGroup, type TeamMember } from "./TeamApp";

export default async function TeamPage() {
  const admin = await requireAdmin("users");
  const pool = getPool();
  const [result, groupRows, profiles] = await Promise.all([
    pool?.query<{ email: string; name: string | null; role: string; active: boolean; group_id: string | null }>(
      "SELECT email, name, role, active, group_id FROM staff_users ORDER BY lower(coalesce(name, email))"
    ),
    pool?.query<{ id: string; name: string; description: string; permissions: string[]; members: number }>(
      "SELECT g.id, g.name, g.description, g.permissions, (SELECT count(*)::int FROM staff_users s WHERE s.group_id = g.id) AS members FROM staff_groups g ORDER BY g.name"
    ),
    pool?.query<{ email: string; display_name: string | null; avatar_url: string | null }>("SELECT email, display_name, avatar_url FROM staff_profiles"),
  ]);
  const profile = new Map((profiles?.rows ?? []).map((row) => [row.email, row]));
  const owners: TeamMember[] = ownerEmails().map((email) => ({ email, name: profile.get(email)?.display_name ?? null, role: "super_admin", active: true, owner: true, avatarUrl: profile.get(email)?.avatar_url }));
  const staff: TeamMember[] = (result?.rows ?? [])
    .filter((row) => !isOwnerEmail(row.email) && isStaffRole(row.role))
    .map((row) => ({ email: row.email, name: profile.get(row.email)?.display_name ?? row.name, role: row.role as TeamMember["role"], active: row.active, owner: false, groupId: row.group_id, avatarUrl: profile.get(row.email)?.avatar_url }));
  const groups: StaffGroup[] = (groupRows?.rows ?? []).map((row) => ({ ...row, permissions: row.permissions.filter(isPermission) as Permission[] }));
  return <TeamApp members={[...owners, ...staff]} me={admin.email} groups={groups} />;
}
