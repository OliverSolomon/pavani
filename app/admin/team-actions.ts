"use server";

import { revalidatePath } from "next/cache";
import { audit, isOwnerEmail, ownerEmails, requireAdmin, type StaffMember } from "@/lib/auth/admin";
import { createLoginWithoutPassword, createPasswordToken, emailDeclined, emailPasswordLink, linksInLastHour, LINKS_PER_HOUR, purposeFor, type PasswordLink } from "@/lib/auth/invites";
import { ensureLogin, managesLogins, syncLogin } from "@/lib/auth/logins";
import { passwordProblem } from "@/lib/auth/passwords";
import { canAssignRole, isPermission, isStaffRole, roleLabel, withImplied, type StaffRole } from "@/lib/auth/roles";
import { getPool } from "@/lib/db";

/**
 * Team changes. The rules, enforced here whatever the page shows:
 * - Admins and super admins (anyone holding Team) add people, change roles and groups, and set passwords or send
 *   set-password links.
 * - Nobody changes, deactivates or removes themselves; their own password is changed on the Account page.
 * - Nobody gives a role above their own, so only a super admin makes super admins.
 * - At least one super admin always remains (ADMIN_EMAILS owners count).
 * - ADMIN_EMAILS owners are the locked way back in: always super admins, never changed here, though their password
 *   can be set here.
 */

type Result = { ok: true; newLogin?: boolean; link?: PasswordLink } | { ok: false; error: string };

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

export interface AddStaffInput {
  email: string;
  name: string;
  role: StaffRole;
  groupId?: string | null;
  /** "link" (the default): they get a single-use link to choose their own password. "password": the admin sets it. */
  mode: "link" | "password";
  password?: string;
  /** Set when approving a request from /admin/request-access: it is marked approved and its to-do closed. */
  requestId?: string | null;
}

/** Makes a set-password link, emails it if email is set up, and returns it so it can be copied or shared. */
async function issueLink(email: string, name: string | null, inviter: StaffMember, purpose: "invite" | "reset"): Promise<PasswordLink> {
  const { url, expiresAt } = await createPasswordToken(email, purpose, inviter.email);
  const sent = await emailPasswordLink({ to: email, name, inviter: inviter.name || inviter.email, url, expiresAt, purpose });
  return { url, expiresAt, purpose, email: sent };
}

/** Closes an access request (and its to-do) once someone has decided on it. */
async function decideRequest(id: string, status: "approved" | "declined", actor: string) {
  const { rows } = await db().query<{ todo_id: string | null; email: string; name: string }>(
    "UPDATE access_requests SET status = $2, decided_by = $3, decided_at = now() WHERE id = $1::uuid AND status = 'pending' RETURNING todo_id, email, name",
    [id, status, actor]
  );
  const row = rows[0];
  if (!row) return null;
  if (row.todo_id) {
    await db().query("UPDATE todos SET status = 'done', completed_by = $2, completed_at = now(), updated_at = now() WHERE id = $1::uuid AND status <> 'done'", [row.todo_id, actor]);
  }
  await audit(actor, `access_request.${status}`, row.email);
  return row;
}

/**
 * Adds a person with the email, name, role (and optional group) the admin entered. By default they get a link to set
 * their own password; the admin can instead set one.
 */
export async function addStaff(input: AddStaffInput) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = cleanEmail(input.email);
    const { role, mode } = input;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
    assignable(admin, role);
    targetEmail(email, admin.email);
    if (mode !== "link" && mode !== "password") throw new Error("Choose how they get their password.");
    const password = input.password ?? "";
    if (mode === "password") {
      const problem = passwordProblem(password);
      if (problem) throw new Error(problem);
    }
    const name = input.name.trim().slice(0, 80);
    const groupId = input.groupId || null;
    if (groupId) {
      const group = await db().query("SELECT 1 FROM staff_groups WHERE id = $1::uuid", [groupId]);
      if (!group.rowCount) throw new Error("That group no longer exists.");
    }
    const taken = await db().query("SELECT 1 FROM staff_users WHERE email = $1", [email]);
    if (taken.rowCount) throw new Error("That person is already on the team.");
    const manages = managesLogins(role, groupId);

    let newLogin: boolean | undefined;
    let link: PasswordLink | undefined;
    if (mode === "password") {
      newLogin = await ensureLogin(email, name, password);
      await syncLogin(email, manages, false);
      await db().query("INSERT INTO staff_users (email, name, role, group_id, created_by) VALUES ($1, $2, $3, $4, $5)", [email, name || null, role, groupId, admin.email]);
    } else {
      await db().query("INSERT INTO staff_users (email, name, role, group_id, created_by) VALUES ($1, $2, $3, $4, $5)", [email, name || null, role, groupId, admin.email]);
      try {
        await createLoginWithoutPassword(email, name);
        if (manages) await syncLogin(email, true, false);
      } catch (error) {
        await db().query("DELETE FROM staff_users WHERE email = $1", [email]);
        throw error;
      }
      link = await issueLink(email, name || null, admin, "invite");
    }
    await audit(admin.email, "staff.added", email, { role, groupId, mode, emailed: link?.email });
    if (input.requestId) await decideRequest(input.requestId, "approved", admin.email);
    revalidatePath("/admin/team");
    return { ok: true, newLogin, link };
  });
}

/**
 * "Send a new link": a fresh single-use link to set a password. It works as an invite for someone who has not set
 * one yet and as a password reset for everyone else; older links stop working. At most LINKS_PER_HOUR per person.
 */
export async function sendPasswordLink(rawEmail: string) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = cleanEmail(rawEmail);
    if (email === admin.email) throw new Error("Change your own password on your Account page.");
    const owner = isOwnerEmail(email);
    const row = owner ? null : await member(email);
    if (row && !row.active) throw new Error("Turn their sign-in back on first.");
    if ((await linksInLastHour(email)) >= LINKS_PER_HOUR) throw new Error(`${LINKS_PER_HOUR} links were sent to this person in the last hour. Try again later.`);
    if (row) await createLoginWithoutPassword(email, row.name ?? "");
    const link = await issueLink(email, row?.name ?? null, admin, await purposeFor(email));
    await audit(admin.email, "staff.link_sent", email, { purpose: link.purpose, emailed: link.email });
    revalidatePath("/admin/team");
    return { ok: true, link };
  });
}

/** Declines a request for access. Optionally tells them, in a short polite email. */
export async function declineAccessRequest(id: string, tellThem: boolean) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const row = await decideRequest(id, "declined", admin.email);
    if (!row) throw new Error("That request was already handled.");
    if (tellThem) await emailDeclined(row.email, row.name);
    revalidatePath("/admin/team");
    return { ok: true };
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
