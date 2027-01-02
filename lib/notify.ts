import "server-only";
import webpush from "web-push";
import { getPool } from "@/lib/db";
import { peopleWith } from "@/lib/people";
import { escapeHtml, mailFrom, mailer } from "@/lib/mail/sender";
import { SITE_URL } from "@/lib/seo";
import type { Permission } from "@/lib/auth/roles";

export const NOTIFICATION_KINDS = {
  "lead.new": { label: "New leads", summary: "Someone sends an enquiry from the website.", permission: "leads" },
  "whatsapp.click": { label: "WhatsApp taps", summary: "A visitor taps WhatsApp on the website.", permission: "whatsapp" },
  "whatsapp.message": { label: "WhatsApp messages", summary: "A new WhatsApp message arrives.", permission: "whatsapp" },
  "lead.assigned": { label: "Assigned to you", summary: "A lead or WhatsApp contact is given to you.", permission: null },
  "todo.assigned": { label: "To-dos for you", summary: "A to-do or sub-task is given to you.", permission: null },
  "todo.added": { label: "New team to-dos", summary: "Someone adds a to-do on a property you follow.", permission: null },
  "todo.due": { label: "Due soon", summary: "A to-do you own or work on is due within a day.", permission: null },
  "todo.done": { label: "Finished to-dos", summary: "A to-do you created is completed.", permission: null },
  "media.added": { label: "New media", summary: "Another person adds photos or files to the Library.", permission: "library" },
  "shared.item": { label: "Shared with you", summary: "Someone shares a link, file or group with you.", permission: null },
  "form.response": { label: "Form responses", summary: "Someone answers a questionnaire or review form.", permission: null },
  "seo.alert": { label: "Search crawl problems", summary: "The daily check finds something stopping search engines reading the website.", permission: "content" },
  "seo.unsent": { label: "Pages not sent to search engines", summary: "A listing or insight is live but search engines have not been told about it yet.", permission: "search" },
  "access.request": { label: "Access requests", summary: "Someone asks for a workspace login on the request page.", permission: "users" },
} as const satisfies Record<string, { label: string; summary: string; permission: Permission | null }>;

export type NotificationKind = keyof typeof NOTIFICATION_KINDS;

export interface NotifyInput {
  kind: NotificationKind;
  title: string;
  body?: string | null;
  link?: string | null;
  actor?: string | null;
  meta?: Record<string, unknown>;
}

export type Channel = "app" | "push" | "email";

/**
 * enabled: false turns everything off except the in-app list.
 * channels: per kind, which of in-app, push and email to use. Missing kinds use DEFAULT_CHANNELS.
 */
export interface NotificationPrefs {
  enabled?: boolean;
  asked?: boolean;
  channels?: Partial<Record<NotificationKind, Partial<Record<Channel, boolean>>>>;
}

/** Email only where it matters: things given to you, things due, new leads, and the site dropping out of search. */
export const DEFAULT_CHANNELS: Record<NotificationKind, Record<Channel, boolean>> = {
  "lead.new": { app: true, push: true, email: true },
  "whatsapp.click": { app: true, push: false, email: false },
  "whatsapp.message": { app: true, push: true, email: false },
  "lead.assigned": { app: true, push: true, email: true },
  "todo.assigned": { app: true, push: true, email: true },
  "todo.added": { app: true, push: false, email: false },
  "todo.due": { app: true, push: true, email: true },
  "todo.done": { app: true, push: false, email: false },
  "media.added": { app: true, push: false, email: false },
  "shared.item": { app: true, push: true, email: false },
  "form.response": { app: true, push: true, email: false },
  "seo.alert": { app: true, push: true, email: true },
  "seo.unsent": { app: true, push: true, email: false },
  "access.request": { app: true, push: true, email: true },
};

export function channelOn(prefs: NotificationPrefs | undefined, kind: NotificationKind, channel: Channel) {
  if (prefs?.enabled === false && channel !== "app") return false;
  return prefs?.channels?.[kind]?.[channel] ?? DEFAULT_CHANNELS[kind][channel];
}

let vapidReady: boolean | null = null;
function pushReady() {
  if (vapidReady !== null) return vapidReady;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return (vapidReady = false);
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:pavanirealtyco@gmail.com", publicKey, privateKey);
  return (vapidReady = true);
}

async function prefsFor(emails: string[]) {
  const { rows } = await getPool()!.query<{ email: string; notify_prefs: NotificationPrefs }>(
    "SELECT email, notify_prefs FROM staff_profiles WHERE email = ANY($1)",
    [emails]
  );
  return new Map(rows.map((row) => [row.email, row.notify_prefs ?? {}]));
}

/**
 * Phone push to every device each person turned on (push_subscriptions, migration 0005).
 * Off until NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are set. The worker
 * (public/admin-sw.js) shows it, sets the app badge and opens `url` when tapped.
 */
async function push(emails: string[], input: NotifyInput, ids: Map<string, string>) {
  if (!emails.length || !pushReady()) return;
  const pool = getPool()!;
  const result = await pool
    .query<{ endpoint: string; email: string; p256dh: string; auth: string }>(
      "SELECT endpoint, email, p256dh, auth FROM push_subscriptions WHERE email = ANY($1)",
      [emails]
    )
    .catch((error) => {
      console.error("Push subscriptions could not be read:", error);
      return null;
    });
  const rows = result?.rows ?? [];
  if (!rows.length) return;
  // Unread count per person, for the home-screen badge.
  const unread = await pool
    .query<{ recipient: string; count: number }>(
      "SELECT recipient, count(*)::int AS count FROM notifications WHERE recipient = ANY($1) AND read_at IS NULL GROUP BY recipient",
      [emails]
    )
    .then((answer) => new Map(answer.rows.map((row) => [row.recipient, row.count])))
    .catch(() => new Map<string, number>());
  await Promise.allSettled(
    rows.map(async (sub) => {
      const payload = JSON.stringify({
        title: input.title,
        body: input.body ?? "",
        url: input.link || "/admin/notifications",
        tag: `${input.kind}:${(input.meta?.id as string) ?? ids.get(sub.email) ?? ""}`,
        id: ids.get(sub.email),
        badge: unread.get(sub.email) ?? 0,
      });
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 60 * 60 * 24, timeout: 8000 });
        await pool.query("UPDATE push_subscriptions SET last_used_at = now() WHERE endpoint = $1", [sub.endpoint]);
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        // The browser dropped this subscription; forget it.
        if (status === 404 || status === 410) await pool.query("DELETE FROM push_subscriptions WHERE endpoint = $1", [sub.endpoint]);
        else console.error("Push failed:", status ?? error);
      }
    })
  );
}


/** Short, plain notification emails. Without a Mailtrap token (local and tests) nothing is sent. */
async function email(emails: string[], input: NotifyInput) {
  const client = await mailer();
  if (!emails.length || !client) return;
  const link = new URL(input.link || "/admin/notifications", SITE_URL).href;
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#1c1714">
    <p style="font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#82000d;margin:0 0 12px">Pavani Workspace</p>
    <h1 style="font-size:20px;margin:0 0 8px">${escapeHtml(input.title)}</h1>
    ${input.body ? `<p style="font-size:14px;line-height:1.6;color:#4a3f38;margin:0 0 20px">${escapeHtml(input.body)}</p>` : ""}
    <a href="${link}" style="display:inline-block;background:#82000d;color:#fff;text-decoration:none;padding:12px 20px;font-size:12px;letter-spacing:.12em;text-transform:uppercase">Open in Pavani</a>
    <p style="font-size:12px;color:#7a7068;margin-top:24px">You get this because of your notification settings. Change them on your Account page.</p>
  </div>`;
  await Promise.allSettled(
    emails.map((to) =>
      client.send({
        from: { email: mailFrom(), name: "Pavani Workspace" },
        to: [{ email: to }],
        subject: input.title.slice(0, 150),
        html,
        text: `${input.title}

${input.body ?? ""}

${link}`,
        category: `notification:${input.kind}`,
      })
    )
  );
}

/** Notify these people. The actor never notifies themself, and each person's channel choices apply. Never throws. */
export async function notify(recipients: string[], input: NotifyInput) {
  const pool = getPool();
  if (!pool) return;
  try {
    const unique = [...new Set(recipients.map((email) => email.toLowerCase()))].filter((email) => email && email !== input.actor?.toLowerCase());
    if (!unique.length) return;
    const prefs = await prefsFor(unique);
    const targets = unique.filter((email) => channelOn(prefs.get(email), input.kind, "app") || channelOn(prefs.get(email), input.kind, "push") || channelOn(prefs.get(email), input.kind, "email"));
    if (!targets.length) return;
    const { rows } = await pool.query<{ id: string; recipient: string }>(
      `INSERT INTO notifications (recipient, kind, title, body, link, actor, meta)
       SELECT r, $2, $3, $4, $5, $6, $7 FROM unnest($1::text[]) AS r
       RETURNING id::text, recipient`,
      [targets, input.kind, input.title.slice(0, 200), input.body?.slice(0, 500) ?? null, input.link ?? null, input.actor ?? null, JSON.stringify(input.meta ?? {})]
    );
    const ids = new Map(rows.map((row) => [row.recipient, row.id]));
    await Promise.all([
      push(targets.filter((address) => channelOn(prefs.get(address), input.kind, "push")), input, ids),
      email(targets.filter((address) => channelOn(prefs.get(address), input.kind, "email")), input),
    ]);
  } catch (error) {
    console.error("Notification failed:", error);
  }
}

/** Notify everyone whose access includes this module, for example new leads to everyone with "leads". */
export async function notifyPermission(permission: Permission, input: NotifyInput) {
  try {
    const people = await peopleWith(permission);
    await notify(people.map((person) => person.email), input);
  } catch (error) {
    console.error("Notification fan-out failed:", error);
  }
}

export async function unreadCount(email: string) {
  try {
    const result = await getPool()?.query<{ count: number }>("SELECT count(*)::int AS count FROM notifications WHERE recipient = $1 AND read_at IS NULL", [email]);
    return result?.rows[0]?.count ?? 0;
  } catch {
    return 0;
  }
}
