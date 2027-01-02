import LegalPage from "@/components/site/LegalPage";
import { FALLBACK_CONTACT_EMAIL, PRIVACY_POLICY } from "@/lib/legal";
import { resolveMeta } from "@/lib/seo";
import { sanityFetch } from "@/sanity/lib/live";
import { SITE_SETTINGS_QUERY } from "@/sanity/lib/queries";

export const metadata = resolveMeta({
  title: "Privacy Policy",
  description: "How Pavani Realty Co collects, uses and protects your personal data, your rights under Kenya's Data Protection Act 2019, and how we use cookies and Google Analytics.",
  path: "/privacy",
  card: { kind: "page", slug: "privacy" },
});

/** The copy lives in lib/legal.ts; the contact email comes from Studio → Contact Settings. */
export default async function PrivacyPage() {
  let settings;
  try {
    settings = (await sanityFetch({ query: SITE_SETTINGS_QUERY })).data ?? undefined;
  } catch (err) {
    console.error("[privacy] Sanity fetch failed:", err);
  }
  const email = settings?.contact?.email || FALLBACK_CONTACT_EMAIL;
  return <LegalPage doc={PRIVACY_POLICY} settings={settings} email={email} />;
}
