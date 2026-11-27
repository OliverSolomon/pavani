import { SITE_SETTINGS_QUERY, CONTACT_PAGE_QUERY } from "@/sanity/lib/queries";
import { sanityFetch } from "@/sanity/lib/live";
import ContactClient from "./ContactClient";
import { resolveMeta } from "@/lib/seo";

export async function generateMetadata() {
  let seo: any = null;
  try {
    const { data } = await sanityFetch({ query: CONTACT_PAGE_QUERY });
    seo = data?.seo ?? null;
  } catch {}
  return resolveMeta({
    seo,
    title: "Contact Us",
    description: "Speak with Pavani Realty Co's luxury property advisors. Book a private viewing or enquire about exclusive homes for sale across Nairobi and Kenya.",
    path: "/contact",
    card: { kind: "page", slug: "contact" },
  });
}

export default async function ContactPage() {
  try {
    const [{ data: siteSettings }, { data: content }] = await Promise.all([
      sanityFetch({ query: SITE_SETTINGS_QUERY }),
      sanityFetch({ query: CONTACT_PAGE_QUERY }),
    ]);
    return <ContactClient settings={siteSettings} content={content ?? null} />;
  } catch (err) {
    console.error("[Contact] Sanity fetch failed:", err);
    return <ContactClient settings={undefined} content={null} />;
  }
}
