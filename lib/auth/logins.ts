import "server-only";
import type { StaffRole } from "@/lib/auth/roles";
import { getAuth } from "@/lib/auth/server";

type AuthReply<T = unknown> = Promise<{ data?: T | null; error?: { message?: string } | null }>;

/** The parts of the login service's staff API used here. Its published types leave them untyped. */
interface LoginAdmin {
  listUsers(input: { query: { searchField: "email"; searchOperator: "contains"; searchValue: string; limit: number } }): AuthReply<{ users: { id: string; email: string }[] }>;
  createUser(input: { email: string; password: string; name: string; role: "user" | "admin" }): AuthReply;
  setRole(input: { userId: string; role: "user" | "admin" }): AuthReply;
  revokeUserSessions(input: { userId: string }): AuthReply;
  setUserPassword(input: { userId: string; newPassword: string }): AuthReply;
}

function authAdmin() {
  const auth = getAuth();
  if (!auth) throw new Error("Staff login is not configured.");
  return auth.admin as unknown as LoginAdmin;
}

export async function loginId(email: string) {
  const { data, error } = await authAdmin().listUsers({
    query: { searchField: "email", searchOperator: "contains", searchValue: email, limit: 10 },
  });
  if (error) throw new Error("The login account could not be read.");
  return (data?.users ?? []).find((user) => user.email.toLowerCase() === email)?.id;
}

/**
 * Only people who manage the team (super admins and admins outside a custom group) may use the login service's staff
 * tools, so its role follows that. Groups never include Team.
 */
export const managesLogins = (role: StaffRole, groupId?: string | null) => (role === "super_admin" || role === "admin") && !groupId;

export async function syncLogin(email: string, manages: boolean, endSessions: boolean) {
  const userId = await loginId(email);
  if (!userId) return;
  const { error } = await authAdmin().setRole({ userId, role: manages ? "admin" : "user" });
  if (error) throw new Error("The login account could not be updated.");
  if (endSessions) await authAdmin().revokeUserSessions({ userId });
}

const synced = new Set<string>();

/**
 * Admins could not manage the team before, so their logins may still be plain users. A super admin opening Team
 * brings them up to date once per server instance. Never throws.
 */
export async function catchUpAdminLogins(emails: string[]) {
  await Promise.allSettled(
    emails.filter((email) => !synced.has(email)).map(async (email) => {
      await syncLogin(email, true, false);
      synced.add(email);
    })
  );
}

/**
 * Gives this person a login with the password the admin chose. If they already have one
 * (for example they were removed and are being added back), its password is replaced.
 * Returns true when a new login was created. The password is never stored by the app.
 */
export async function ensureLogin(email: string, name: string, password: string) {
  if (await loginId(email)) {
    await setLoginPassword(email, password);
    return false;
  }
  const { error } = await authAdmin().createUser({ email, password, name: name || email, role: "user" });
  if (error) throw new Error("The login account could not be created.");
  return true;
}

/** Replaces a person's password and signs them out everywhere, so only the new one works. */
export async function setLoginPassword(email: string, password: string) {
  const userId = await loginId(email);
  if (!userId) throw new Error("This person has no login yet.");
  const { error } = await authAdmin().setUserPassword({ userId, newPassword: password });
  if (error) throw new Error("The password could not be changed.");
  await authAdmin().revokeUserSessions({ userId });
}
