import LegalPage from "@/components/site/LegalPage";
import { FALLBACK_CONTACT_EMAIL, TERMS_OF_USE } from "@/lib/legal";
import { resolveMeta } from "@/lib/seo";
import { sanityFetch } from "@/sanity/lib/live";
import { SITE_SETTINGS_QUERY } from "@/sanity/lib/queries";

export const metadata = resolveMeta({
  title: "Terms of Use",
  description: "The terms for using the Pavani Realty Co website: information only, listings subject to availability, and prices that may change.",
  path: "/terms",
  card: { kind: "page", slug: "terms" },
});

/** The copy lives in lib/legal.ts; the contact email comes from Studio → Contact Settings. */
export default async function TermsPage() {
  let settings;
  try {
    settings = (await sanityFetch({ query: SITE_SETTINGS_QUERY })).data ?? undefined;
  } catch (err) {
    console.error("[terms] Sanity fetch failed:", err);
  }
  const email = settings?.contact?.email || FALLBACK_CONTACT_EMAIL;
  return <LegalPage doc={TERMS_OF_USE} settings={settings} email={email} />;
}
