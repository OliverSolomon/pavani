import "server-only";
import { MailtrapClient } from "mailtrap";

let client: MailtrapClient | null = null;

/** Null without MAILTRAP_API_KEY, which is how local runs and tests stay silent. */
export function mailer() {
  const token = process.env.MAILTRAP_API_KEY;
  if (!token) return null;
  client ??= new MailtrapClient({ token });
  return client;
}

/**
 * The sending address. Mailtrap only delivers from a verified domain; until Pavani's domain is
 * verified, the demo sender used by the newsletter keeps working (it reaches the account owner only).
 */
export const MAIL_FROM = process.env.MAIL_FROM || "hello@demomailtrap.com";

/** Where website enquiries go. ENQUIRY_INBOX is comma separated; the newsletter address is the fallback. */
export function enquiryInbox(): { email: string }[] {
  const list = (process.env.ENQUIRY_INBOX || process.env.NEWSLETTER_NOTIFY_EMAIL || "pavanirealtyco@gmail.com")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item));
  return (list.length ? list : ["pavanirealtyco@gmail.com"]).map((email) => ({ email }));
}

export const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
