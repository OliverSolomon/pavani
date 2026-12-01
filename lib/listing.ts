import "server-only";
import { client } from "@/sanity/lib/client";

export interface ListingInfo {
  title: string | null;
  /** The project status from Studio (for example Off-Plan or Ready), kept as the lead's interest. */
  listingType: string | null;
}

/** Looks a property up by slug. A CMS fault must never lose the lead. */
export async function listingInfo(slug: string | null | undefined): Promise<ListingInfo | null> {
  if (!slug) return null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      return await client.fetch<ListingInfo | null>(
        `*[_type == "property" && slug.current == $slug][0]{ title, "listingType": status }`,
        { slug },
        { signal: AbortSignal.timeout(3500) }
      );
    } catch (error) {
      if (attempt === 2) console.error("Listing lookup failed:", error);
    }
  }
  return null;
}

/** The property slug in a message that quotes a listing link, for example from a WhatsApp prefill. */
export function slugFromText(text: string | null | undefined) {
  const match = text?.match(/\/properties\/([^\s?#]+)/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]).replace(/[.,)]+$/, "");
  } catch {
    return null;
  }
}
