"use server";

import { revalidatePath } from "next/cache";
import { audit, isOwnerEmail, ownerEmails, requireAdmin, type StaffMember } from "@/lib/auth/admin";
import { ensureLogin, managesLogins, syncLogin } from "@/lib/auth/logins";
import { passwordProblem } from "@/lib/auth/passwords";
import { canAssignRole, isPermission, isStaffRole, roleLabel, withImplied, type StaffRole } from "@/lib/auth/roles";
import { getPool } from "@/lib/db";

/**
 * Team changes. The rules, enforced here whatever the page shows:
 * - Admins and super admins (anyone holding Team) add people, change roles and groups, and set passwords.
 * - Nobody changes, deactivates or removes themselves; their own password is changed on the Account page.
 * - Nobody gives a role above their own, so only a super admin makes super admins.
 * - At least one super admin always remains (ADMIN_EMAILS owners count).
 * - ADMIN_EMAILS owners are the locked way back in: always super admins, never changed here, though their password
 *   can be set here.
 */

type Result = { ok: true; newLogin?: boolean } | { ok: false; error: string };

function db() {
  const pool = getPool();
  if (!pool) throw new Error("The database is not configured.");
  return pool;
}

async function attempt(work: () => Promise<Result>): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error && String(error.digest).startsWith("NEXT_REDIRECT")) throw error;
    console.error("Team change failed:", error);
    return { ok: false, error: error instanceof Error ? error.message : "The change could not be saved." };
  }
}

const cleanEmail = (value: string) => value.trim().toLowerCase().slice(0, 200);

/** Someone whose access this person may change: not a founding owner, not themselves. */
function targetEmail(value: string, actor: string) {
  const email = cleanEmail(value);
  if (isOwnerEmail(email)) throw new Error("Founding owners are set in the hosting settings and are always super admins.");
  if (email === actor) throw new Error("You cannot change your own access. Ask another admin.");
  return email;
}

type Member = { role: StaffRole; active: boolean; group_id: string | null; name: string | null };

async function member(email: string): Promise<Member> {
  const { rows } = await db().query<Member>("SELECT role, active, group_id, name FROM staff_users WHERE email = $1", [email]);
  if (!rows[0] || !isStaffRole(rows[0].role)) throw new Error("That person is not on the team.");
  return rows[0];
}

/** A super admin keeps super admin powers while active and outside a custom group (a group replaces the role's modules). */
const actsAsSuperAdmin = (row: Pick<Member, "role" | "active" | "group_id">) => row.role === "super_admin" && row.active && !row.group_id;

/** Throws if `email` stopping being a super admin would leave nobody who can make super admins. */
async function keepASuperAdmin(email: string) {
  const { rows } = await db().query<{ count: number }>(
    "SELECT count(*)::int AS count FROM staff_users WHERE role = 'super_admin' AND active AND group_id IS NULL AND email <> $1",
    [email]
  );
  if (ownerEmails().length + (rows[0]?.count ?? 0) < 1) throw new Error("At least one super admin must remain, or nobody could make super admins.");
}

function assignable(actor: StaffMember, role: StaffRole) {
  if (!isStaffRole(role)) throw new Error("Choose a role.");
  if (!canAssignRole(actor.role, role)) throw new Error(`Only a super admin can make someone a ${roleLabel(role).toLowerCase()}.`);
}

/** Adds a person with the email, name, role and password the admin entered. */
export async function addStaff(rawEmail: string, rawName: string, role: StaffRole, password: string) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = cleanEmail(rawEmail);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
    assignable(admin, role);
    targetEmail(email, admin.email);
    const problem = passwordProblem(password);
    if (problem) throw new Error(problem);
    const name = rawName.trim().slice(0, 80);
    const taken = await db().query("SELECT 1 FROM staff_users WHERE email = $1", [email]);
    if (taken.rowCount) throw new Error("That person is already on the team.");

    const newLogin = await ensureLogin(email, name, password);
    await syncLogin(email, managesLogins(role), false);
    await db().query("INSERT INTO staff_users (email, name, role, created_by) VALUES ($1, $2, $3, $4)", [email, name || null, role, admin.email]);
    await audit(admin.email, "staff.added", email, { role });
    revalidatePath("/admin/team");
    return { ok: true, newLogin };
  });
}

export async function changeStaffRole(rawEmail: string, role: StaffRole) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = targetEmail(rawEmail, admin.email);
    assignable(admin, role);
    const current = await member(email);
    if (current.role === role) return { ok: true };
    if (actsAsSuperAdmin(current)) await keepASuperAdmin(email);
    await db().query("UPDATE staff_users SET role = $2, updated_at = now() WHERE email = $1", [email, role]);
    if (current.active) await syncLogin(email, managesLogins(role, current.group_id), false);
    await audit(admin.email, "staff.role_changed", email, { from: current.role, role });
    revalidatePath("/admin/team");
    return { ok: true };
  });
}

export async function setStaffActive(rawEmail: string, active: boolean) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = targetEmail(rawEmail, admin.email);
    const current = await member(email);
    if (!active && actsAsSuperAdmin(current)) await keepASuperAdmin(email);
    await db().query("UPDATE staff_users SET active = $2, updated_at = now() WHERE email = $1", [email, active]);
    await syncLogin(email, active && managesLogins(current.role, current.group_id), !active);
    await audit(admin.email, active ? "staff.reactivated" : "staff.deactivated", email);
    revalidatePath("/admin/team");
    return { ok: true };
  });
}

/**
 * Sets a new password for anyone on the team, admins, super admins and founding owners included. Their sessions
 * end, so only the new one works. Someone without a login yet gets one.
 */
export async function setStaffPassword(rawEmail: string, password: string) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = cleanEmail(rawEmail);
    if (email === admin.email) throw new Error("Change your own password on your Account page.");
    const problem = passwordProblem(password);
    if (problem) throw new Error(problem);
    const owner = isOwnerEmail(email);
    const row = owner ? null : await member(email);
    const created = await ensureLogin(email, row?.name ?? "", password);
    if (created) await syncLogin(email, owner || (row!.active && managesLogins(row!.role, row!.group_id)), false);
    await audit(admin.email, "staff.password_set", email, owner ? { owner: true } : {});
    return { ok: true, newLogin: created };
  });
}

export async function removeStaff(rawEmail: string) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = targetEmail(rawEmail, admin.email);
    const current = await member(email);
    if (actsAsSuperAdmin(current)) await keepASuperAdmin(email);
    await db().query("DELETE FROM staff_users WHERE email = $1", [email]);
    await syncLogin(email, false, true);
    await audit(admin.email, "staff.removed", email);
    revalidatePath("/admin/team");
    return { ok: true };
  });
}

/** Custom groups: a named set of modules. Team management is never part of a group. */
export async function saveGroup(input: { id?: string; name: string; description: string; permissions: string[] }) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const name = input.name.trim().slice(0, 60);
    if (!name) throw new Error("Name the group.");
    const permissions = withImplied(input.permissions.filter(isPermission).filter((permission) => permission !== "users"));
    const description = input.description.trim().slice(0, 300);
    try {
      if (input.id) {
        const updated = await db().query("UPDATE staff_groups SET name = $2, description = $3, permissions = $4, updated_at = now() WHERE id = $1", [input.id, name, description, permissions]);
        if (!updated.rowCount) throw new Error("That group no longer exists.");
      } else {
        await db().query("INSERT INTO staff_groups (name, description, permissions, created_by) VALUES ($1, $2, $3, $4)", [name, description, permissions, admin.email]);
      }
    } catch (error) {
      if ((error as { code?: string }).code === "23505") throw new Error("A group with that name already exists.");
      throw error;
    }
    await audit(admin.email, input.id ? "group.updated" : "group.created", name, { permissions });
    revalidatePath("/admin/team");
    return { ok: true };
  });
}

export async function deleteGroup(id: string) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    // Members go back to their roles, which may give admins their Team access back.
    const { rows: members } = await db().query<{ email: string; role: StaffRole; active: boolean }>("SELECT email, role, active FROM staff_users WHERE group_id = $1", [id]);
    const { rows } = await db().query<{ name: string }>("DELETE FROM staff_groups WHERE id = $1 RETURNING name", [id]);
    if (!rows[0]) throw new Error("That group no longer exists.");
    await Promise.allSettled(members.filter((row) => row.active && managesLogins(row.role)).map((row) => syncLogin(row.email, true, false)));
    await audit(admin.email, "group.deleted", rows[0].name);
    revalidatePath("/admin/team");
    return { ok: true };
  });
}

/** Put a person in a group (its modules replace their role's) or back on their role with null. */
export async function setStaffGroup(rawEmail: string, groupId: string | null) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = targetEmail(rawEmail, admin.email);
    const current = await member(email);
    const next = groupId || null;
    if (next && actsAsSuperAdmin(current)) await keepASuperAdmin(email);
    const updated = await db().query("UPDATE staff_users SET group_id = $2, updated_at = now() WHERE email = $1", [email, next]);
    if (!updated.rowCount) throw new Error("That person is not on the team.");
    if (current.active && managesLogins(current.role) && Boolean(next) !== Boolean(current.group_id)) await syncLogin(email, managesLogins(current.role, next), false);
    await audit(admin.email, "staff.group_changed", email, { groupId: next });
    revalidatePath("/admin/team");
    return { ok: true };
  });
}
