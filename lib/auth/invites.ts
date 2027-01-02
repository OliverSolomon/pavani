import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { getPool } from "@/lib/db";
import { escapeHtml, mailFrom, mailer } from "@/lib/mail/sender";

/**
 * Set-password links. Adding someone (or "Send a new link" on the Team page) creates a single-use token; only its
 * SHA-256 is stored (password_tokens, migration 0015). The person opens /admin/set-password?token=… from any device,
 * chooses a password, and the token is spent. Logins are created and passwords set through two owner-run database
 * functions, because the website's database role has no access to the login tables.
 */
export const LINK_HOURS = 72;
/** "Send a new link" at most this many times per person per hour. */
export const LINKS_PER_HOUR = 5;
/** The public address, so a link made from a preview or a phone still opens the live site. */
export const SET_PASSWORD_BASE = "https://www.pavanirealtyco.com/admin/set-password";

export type LinkPurpose = "invite" | "reset";
export type EmailOutcome = "sent" | "not_configured" | "failed";
export interface PasswordLink {
  url: string;
  expiresAt: string;
  purpose: LinkPurpose;
  email: EmailOutcome;
}

function db() {
  const pool = getPool();
  if (!pool) throw new Error("The database is not configured.");
  return pool;
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const linkFor = (token: string) => `${SET_PASSWORD_BASE}?token=${encodeURIComponent(token)}`;

/**
 * Gives someone already added to staff_users a password login if they have none. The password is long, random and
 * thrown away: they choose their own through the link. An existing login is never changed.
 */
export async function createLoginWithoutPassword(email: string, name: string) {
  const unusable = await hashPassword(randomBytes(48).toString("base64url"));
  await db().query("SELECT staff_login_create($1, $2, $3)", [email, name, unusable]);
}

/** How many links were made for this person in the last hour. */
export async function linksInLastHour(email: string) {
  const { rows } = await db().query<{ count: number }>("SELECT count(*)::int AS count FROM password_tokens WHERE email = $1 AND created_at > now() - interval '1 hour'", [email]);
  return rows[0]?.count ?? 0;
}

/**
 * A fresh link. Older unused links for the same person stop working (they read as expired). `token` is only passed by tests that need a
 * known value; normally 32 random bytes are used.
 */
export async function createPasswordToken(email: string, purpose: LinkPurpose, createdBy: string, token = randomBytes(32).toString("base64url")) {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    // Older links are expired, not deleted, so they still count towards LINKS_PER_HOUR.
    await client.query("UPDATE password_tokens SET expires_at = now() WHERE email = $1 AND used_at IS NULL AND expires_at > now()", [email]);
    const { rows } = await client.query<{ expires_at: Date }>(
      `INSERT INTO password_tokens (token_hash, email, purpose, expires_at, created_by)
       VALUES ($1, $2, $3, now() + make_interval(hours => $4), $5) RETURNING expires_at`,
      [hashToken(token), email, purpose, LINK_HOURS, createdBy]
    );
    await client.query("COMMIT");
    return { token, url: linkFor(token), expiresAt: new Date(rows[0].expires_at).toISOString() };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export type TokenState = { state: "valid"; email: string; purpose: LinkPurpose; expiresAt: string } | { state: "expired" | "used" | "invalid" };

export async function readPasswordToken(token: string): Promise<TokenState> {
  if (!token || token.length > 200) return { state: "invalid" };
  const { rows } = await db().query<{ email: string; purpose: LinkPurpose; expires_at: Date; used_at: Date | null }>(
    "SELECT email, purpose, expires_at, used_at FROM password_tokens WHERE token_hash = $1",
    [hashToken(token)]
  );
  const row = rows[0];
  if (!row) return { state: "invalid" };
  if (row.used_at) return { state: "used" };
  if (new Date(row.expires_at).getTime() <= Date.now()) return { state: "expired" };
  return { state: "valid", email: row.email, purpose: row.purpose, expiresAt: new Date(row.expires_at).toISOString() };
}

/** Sets the password and spends the link. Returns the email, or null when the link is no longer valid. */
export async function redeemPasswordToken(token: string, password: string) {
  const hash = await hashPassword(password);
  const { rows } = await db().query<{ email: string | null }>("SELECT staff_password_redeem($1, $2) AS email", [hashToken(token), hash]);
  return rows[0]?.email ?? null;
}

/** The newest link per person, for "Invite sent · expires …" on the Team page. */
export async function latestLinks(emails: string[]) {
  if (!emails.length) return new Map<string, { purpose: LinkPurpose; expiresAt: string; usedAt: string | null }>();
  const { rows } = await db().query<{ email: string; purpose: LinkPurpose; expires_at: Date; used_at: Date | null }>(
    `SELECT DISTINCT ON (email) email, purpose, expires_at, used_at FROM password_tokens
      WHERE email = ANY($1) ORDER BY email, created_at DESC`,
    [emails]
  );
  return new Map(rows.map((row) => [row.email, { purpose: row.purpose, expiresAt: new Date(row.expires_at).toISOString(), usedAt: row.used_at ? new Date(row.used_at).toISOString() : null }]));
}

/** "invite" until the person has set a password through a link once; after that, new links are resets. */
export async function purposeFor(email: string): Promise<LinkPurpose> {
  const { rows } = await db().query<{ invited: boolean; used: boolean }>(
    "SELECT bool_or(purpose = 'invite') AS invited, bool_or(used_at IS NOT NULL) AS used FROM password_tokens WHERE email = $1",
    [email]
  );
  return rows[0]?.invited && !rows[0]?.used ? "invite" : "reset";
}

const expiryText = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Nairobi", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + " (Nairobi time)";

/** The branded email with the link. Never throws; says whether it went. */
export async function emailPasswordLink(input: { to: string; name: string | null; inviter: string; url: string; expiresAt: string; purpose: LinkPurpose }): Promise<EmailOutcome> {
  try {
    const client = await mailer();
    if (!client) return "not_configured";
    const invite = input.purpose === "invite";
    const subject = invite ? "You're invited to the Pavani Workspace" : "Set a new password for the Pavani Workspace";
    const hello = input.name ? `Hello ${input.name},` : "Hello,";
    const lead = invite
      ? `${input.inviter} added you to the Pavani Realty Co staff workspace. Choose your password to sign in.`
      : `${input.inviter} sent you a link to set a new password for the Pavani Realty Co staff workspace.`;
    const expires = `The link works once and expires on ${expiryText(input.expiresAt)}.`;
    const ignore = "If you did not expect this email, you can ignore it. Nothing changes until the link is used.";
    const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#1c1714">
    <p style="font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#82000d;margin:0 0 12px">Pavani Workspace</p>
    <h1 style="font-size:20px;margin:0 0 12px">${escapeHtml(invite ? "Set your password" : "Set a new password")}</h1>
    <p style="font-size:14px;line-height:1.6;color:#4a3f38;margin:0 0 8px">${escapeHtml(hello)}</p>
    <p style="font-size:14px;line-height:1.6;color:#4a3f38;margin:0 0 20px">${escapeHtml(lead)}</p>
    <a href="${escapeHtml(input.url)}" style="display:inline-block;background:#82000d;color:#fff;text-decoration:none;padding:12px 20px;font-size:12px;letter-spacing:.12em;text-transform:uppercase">Set my password</a>
    <p style="font-size:13px;line-height:1.6;color:#4a3f38;margin:20px 0 0">${escapeHtml(expires)}</p>
    <p style="font-size:12px;line-height:1.6;color:#7a7068;margin:16px 0 0">${escapeHtml(ignore)}</p>
    <p style="font-size:12px;line-height:1.6;color:#7a7068;margin:16px 0 0;word-break:break-all">If the button does not work, open this address: ${escapeHtml(input.url)}</p>
  </div>`;
    const text = `${hello}\n\n${lead}\n\nSet your password: ${input.url}\n\n${expires}\n\n${ignore}\n`;
    const result = await client.send({
      from: { email: mailFrom(), name: "Pavani Workspace" },
      to: [{ email: input.to }],
      subject,
      html,
      text,
      category: `staff:${input.purpose}`,
    });
    return result.success ? "sent" : "failed";
  } catch (error) {
    console.error("Set-password email failed:", error);
    return "failed";
  }
}

/** A short polite note when an access request is declined. Never throws. */
export async function emailDeclined(to: string, name: string): Promise<EmailOutcome> {
  try {
    const client = await mailer();
    if (!client) return "not_configured";
    const body = `Hello ${name},\n\nThank you for asking for access to the Pavani Realty Co staff workspace. We are not able to give you access at the moment. If you think this is a mistake, please contact the person you work with at Pavani.\n\nPavani Realty Co`;
    const result = await client.send({
      from: { email: mailFrom(), name: "Pavani Workspace" },
      to: [{ email: to }],
      subject: "Your request for Pavani Workspace access",
      text: body,
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#1c1714;font-size:14px;line-height:1.6">${body
        .split("\n\n")
        .map((part) => `<p style="margin:0 0 12px">${escapeHtml(part)}</p>`)
        .join("")}</div>`,
      category: "staff:access-declined",
    });
    return result.success ? "sent" : "failed";
  } catch (error) {
    console.error("Decline email failed:", error);
    return "failed";
  }
}
