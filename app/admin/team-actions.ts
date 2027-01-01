"use server";

import { revalidatePath } from "next/cache";
import { audit, isOwnerEmail, requireAdmin } from "@/lib/auth/admin";
import { ensureLogin, setLoginPassword, syncLogin } from "@/lib/auth/logins";
import { passwordProblem } from "@/lib/auth/passwords";
import { isPermission, isStaffRole, withImplied, type StaffRole } from "@/lib/auth/roles";
import { getPool } from "@/lib/db";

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

function targetEmail(value: string, actor: string) {
  const email = value.trim().toLowerCase();
  if (isOwnerEmail(email)) throw new Error("Owner accounts are always super admins.");
  if (email === actor) throw new Error("You cannot change your own access.");
  return email;
}

/** Adds a person with the email, name, role and password the admin entered. */
export async function addStaff(rawEmail: string, rawName: string, role: StaffRole, password: string) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = rawEmail.trim().toLowerCase().slice(0, 200);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
    if (!isStaffRole(role)) throw new Error("Choose a role.");
    targetEmail(email, admin.email);
    const problem = passwordProblem(password);
    if (problem) throw new Error(problem);
    const name = rawName.trim().slice(0, 80);
    const taken = await db().query("SELECT 1 FROM staff_users WHERE email = $1", [email]);
    if (taken.rowCount) throw new Error("That person is already on the team.");

    const newLogin = await ensureLogin(email, name, password);
    await syncLogin(email, role, false);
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
    if (!isStaffRole(role)) throw new Error("Choose a role.");
    const updated = await db().query("UPDATE staff_users SET role = $2, updated_at = now() WHERE email = $1", [email, role]);
    if (!updated.rowCount) throw new Error("That person is not on the team.");
    await syncLogin(email, role, false);
    await audit(admin.email, "staff.role_changed", email, { role });
    revalidatePath("/admin/team");
    return { ok: true };
  });
}

export async function setStaffActive(rawEmail: string, active: boolean) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = targetEmail(rawEmail, admin.email);
    const { rows } = await db().query<{ role: StaffRole }>("UPDATE staff_users SET active = $2, updated_at = now() WHERE email = $1 RETURNING role", [email, active]);
    if (!rows[0]) throw new Error("That person is not on the team.");
    await syncLogin(email, active ? rows[0].role : "sales", !active);
    await audit(admin.email, active ? "staff.reactivated" : "staff.deactivated", email);
    revalidatePath("/admin/team");
    return { ok: true };
  });
}

/** Sets a new password for a team member. Their other sessions end, so only the new one works. */
export async function setStaffPassword(rawEmail: string, password: string) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = targetEmail(rawEmail, admin.email);
    const problem = passwordProblem(password);
    if (problem) throw new Error(problem);
    const member = await db().query("SELECT 1 FROM staff_users WHERE email = $1", [email]);
    if (!member.rowCount) throw new Error("That person is not on the team.");
    await setLoginPassword(email, password);
    await audit(admin.email, "staff.password_set", email);
    return { ok: true };
  });
}

export async function removeStaff(rawEmail: string) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = targetEmail(rawEmail, admin.email);
    const removed = await db().query("DELETE FROM staff_users WHERE email = $1", [email]);
    if (!removed.rowCount) throw new Error("That person is not on the team.");
    await syncLogin(email, "sales", true);
    await audit(admin.email, "staff.removed", email);
    revalidatePath("/admin/team");
    return { ok: true };
  });
}

/** Custom groups: a named set of modules. Team management stays with super admins. */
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
    const { rows } = await db().query<{ name: string }>("DELETE FROM staff_groups WHERE id = $1 RETURNING name", [id]);
    if (!rows[0]) throw new Error("That group no longer exists.");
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
    const updated = await db().query("UPDATE staff_users SET group_id = $2, updated_at = now() WHERE email = $1", [email, groupId || null]);
    if (!updated.rowCount) throw new Error("That person is not on the team.");
    await audit(admin.email, "staff.group_changed", email, { groupId });
    revalidatePath("/admin/team");
    return { ok: true };
  });
}
