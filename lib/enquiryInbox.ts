import "server-only";
import { client } from "@/sanity/lib/client";
import { loadIntegrationSecrets } from "@/lib/integrations/secrets";
import { enquiryInbox } from "@/lib/mail/sender";

/**
 * Where website enquiries are emailed. Editors set this in Studio → Settings → Contact Details →
 * "Enquiry Emails Go To". If that list is empty or unreadable, ENQUIRY_INBOX and then
 * pavanirealtyco@gmail.com are used, so an enquiry is never dropped because of a settings problem.
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CACHE_MS = 60_000;
let cached: { at: number; inbox: { email: string }[] } | null = null;

export async function getEnquiryInbox(): Promise<{ email: string }[]> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.inbox;
  let list: string[] = [];
  try {
    const raw = await client.withConfig({ useCdn: false }).fetch<unknown>(`*[_type == "contactSettings"][0].enquiryRecipients`);
    if (Array.isArray(raw)) {
      list = [...new Set(raw.map((item) => String(item ?? "").trim().toLowerCase()).filter((email) => EMAIL_RE.test(email)))];
    }
  } catch (error) {
    console.error("Could not read the enquiry inbox from Sanity, using the default.", error);
  }
  if (!list.length) await loadIntegrationSecrets();
  const inbox = list.length ? list.map((email) => ({ email })) : enquiryInbox();
  cached = { at: Date.now(), inbox };
  return inbox;
}
