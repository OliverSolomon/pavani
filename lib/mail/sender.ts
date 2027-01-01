import "server-only";
import { MailtrapClient } from "mailtrap";
import { integrationValue, loadIntegrationSecrets } from "@/lib/integrations/secrets";

let client: { token: string; client: MailtrapClient } | null = null;

/**
 * Null without a Mailtrap token, which is how local runs and tests stay silent. The token is set in
 * Workspace → Integrations (MAILTRAP_API_KEY in the hosting settings is the fallback), and a new one takes effect
 * without a redeploy. Loads the integration keys, so mailFrom() and enquiryInbox() are current afterwards.
 */
export async function mailer() {
  await loadIntegrationSecrets();
  const token = integrationValue("MAILTRAP_API_KEY");
  if (!token) return null;
  if (client?.token !== token) client = { token, client: new MailtrapClient({ token }) };
  return client.client;
}

/**
 * The sending address. Mailtrap only delivers from a verified domain; until Pavani's domain is
 * verified, the demo sender used by the newsletter keeps working (it reaches the account owner only).
 * Call after mailer() or loadIntegrationSecrets().
 */
export const mailFrom = () => integrationValue("MAIL_FROM") || "hello@demomailtrap.com";

/** Where website enquiries go. ENQUIRY_INBOX is comma separated; the newsletter address is the fallback. Call after loadIntegrationSecrets(). */
export function enquiryInbox(): { email: string }[] {
  const list = (integrationValue("ENQUIRY_INBOX") || integrationValue("NEWSLETTER_NOTIFY_EMAIL") || "pavanirealtyco@gmail.com")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item));
  return (list.length ? list : ["pavanirealtyco@gmail.com"]).map((email) => ({ email }));
}

export const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
