import { randomUUID } from "node:crypto";
import { adminFromRequest, audit } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";
import { CmsError, getDocument, publishDocument, saveDraft } from "@/lib/cms/server";
import { sanityWriter } from "@/lib/sanityAdmin";

export const maxDuration = 30;

/** Pavani's project status (property.status) is what a listing is "listed as". */
const STATUSES = ["Off-Plan", "On-Going", "Ready"] as const;
const PROPERTY_TYPES = ["penthouse", "apartment", "villa", "townhouse", "commercial", "land", "ranch", "farm"];
const CURRENCIES = ["KSh", "USD", "EUR", "GBP"];
const REF = /^[A-Za-z0-9][A-Za-z0-9_-]{0,120}$/;

const text = (value: unknown, max = 300) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const count = (value: unknown) => {
  const number = Number(value);
  return value === "" || value === null || value === undefined || !Number.isFinite(number) ? null : Math.max(0, Math.min(99, Math.round(number)));
};
/** The same web address rules as the Content editor's Generate button. */
const slugify = (value: string, max = 96) =>
  value.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, max);
const key = () => randomUUID().replace(/-/g, "").slice(0, 12);

async function freeSlug(base: string, id: string) {
  const client = sanityWriter();
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const slug = attempt ? `${base.slice(0, 92)}-${attempt + 1}` : base;
    const taken = await client.fetch<number>(`count(*[_type == "property" && slug.current == $slug && !(_id in [$id, $draft])])`, { slug, id, draft: `drafts.${id}` });
    if (!taken) return slug;
  }
  return `${base.slice(0, 88)}-${id.slice(0, 6)}`;
}

/**
 * Library uploads that belong to a property: the photos (already uploaded) become a new listing, or are added to the
 * gallery of an existing one. The first photo becomes the main image when the listing has none. It stays a draft
 * unless the person chose to publish; when something the website needs is missing, the work is kept as a draft and
 * the answer says what to finish. Drafts appear under Listings → Drafts.
 */
export async function POST(request: Request) {
  const admin = await adminFromRequest(request);
  if (!admin) return Response.json({ error: "Your session has ended. Sign in again." }, { status: 401 });
  if (!can(admin, "library") || !can(admin, "content")) return Response.json({ error: "You need the Library and Content to do this." }, { status: 403 });
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const publish = body.publish === true;
    const photos = (Array.isArray(body.photos) ? body.photos : [])
      .slice(0, 60)
      .map((photo) => photo as { assetId?: unknown; alt?: unknown })
      .filter((photo) => typeof photo.assetId === "string" && /^image-[A-Za-z0-9_-]+$/.test(photo.assetId))
      .map((photo) => ({ _type: "image", _key: key(), asset: { _type: "reference", _ref: photo.assetId as string }, ...(text(photo.alt, 160) ? { alt: text(photo.alt, 160) } : {}) }));
    if (!photos.length) return Response.json({ error: "Add at least one photo." }, { status: 400 });
    const mainImage = { _type: "image", asset: { _type: "reference", _ref: photos[0].asset._ref } };

    const existing = text(body.listingId, 130);
    let id: string;
    let value: Record<string, unknown>;
    let rev: string | null;
    if (existing) {
      const { draft, published } = await getDocument("property", existing);
      const base = draft ?? published;
      if (!base) return Response.json({ error: "That listing no longer exists." }, { status: 404 });
      id = existing;
      rev = base._rev ?? null;
      const fields = Object.fromEntries(Object.entries(base).filter(([name]) => !["_id", "_type", "_rev", "_createdAt", "_updatedAt"].includes(name)));
      const image = fields.image as { asset?: { _ref?: string }; externalUrl?: string } | undefined;
      value = {
        ...fields,
        media: [...((fields.media as unknown[]) ?? []), ...photos],
        ...(image?.asset?._ref || image?.externalUrl ? {} : { image: mainImage }),
      };
    } else {
      const title = text(body.title, 120);
      if (!title) return Response.json({ error: "Give the listing a title." }, { status: 400 });
      const status = STATUSES.find((item) => item === body.status) ?? null;
      const propertyType = PROPERTY_TYPES.includes(String(body.propertyType)) ? String(body.propertyType) : null;
      const districtId = text(body.district, 130);
      const streetId = text(body.street, 130);
      // The county always follows the district, so the two never disagree.
      const place = districtId && REF.test(districtId)
        ? await sanityWriter().fetch<{ county: string | null; street: string | null } | null>(
            `*[_type == "district" && _id == $district && !(_id in path("drafts.**"))][0]{ "county": county._ref, "street": *[_type == "street" && _id == $street && district._ref == ^._id][0]._id }`,
            { district: districtId, street: streetId && REF.test(streetId) ? streetId : "" }
          )
        : null;
      const beds = count(body.beds);
      const baths = count(body.baths);
      const details = [beds !== null ? `${beds} BR` : null, baths !== null ? `${baths} BA` : null].filter(Boolean).join(" | ");
      const amount = text(body.price, 40).replace(/[^0-9.,]/g, "");
      const currency = CURRENCIES.includes(String(body.currency)) ? String(body.currency) : "KSh";
      id = randomUUID();
      rev = null;
      value = {
        title,
        slug: { _type: "slug", current: await freeSlug(slugify(title) || "property", id) },
        ...(place ? { district: { _type: "reference", _ref: districtId } } : {}),
        ...(place?.county ? { county: { _type: "reference", _ref: place.county } } : {}),
        ...(place?.street ? { street: { _type: "reference", _ref: place.street } } : {}),
        ...(status ? { status } : {}),
        ...(propertyType ? { propertyType: [propertyType] } : {}),
        ...(details ? { details } : {}),
        ...(amount ? { price: { amount, currency } } : {}),
        ...(text(body.size, 60) ? { size: text(body.size, 60) } : {}),
        ...(text(body.summary, 400) ? { shortDescription: text(body.summary, 400) } : {}),
        image: mainImage,
        media: photos,
      };
    }

    let published = false;
    let notPublished: string | null = null;
    if (publish) {
      try {
        await publishDocument("property", id, value, rev);
        published = true;
      } catch (error) {
        // Something required is missing: keep the work as a draft and say what to finish.
        if (!(error instanceof CmsError) || error.status !== 400) throw error;
        notPublished = error.message;
      }
    }
    if (!published) await saveDraft("property", id, value, rev);
    await audit(admin.email, published ? "content.published" : "content.draft_saved", `property:${id}`, { source: "library", photos: photos.length });
    return Response.json({ ok: true, id, published, notPublished, slug: (value.slug as { current?: string } | undefined)?.current ?? null });
  } catch (error) {
    if (error instanceof CmsError) return Response.json({ error: error.message }, { status: error.status });
    if ((error as { statusCode?: number })?.statusCode === 409) return Response.json({ error: "Someone changed this listing a moment ago. Try again." }, { status: 409 });
    console.error("Library listing error:", error);
    return Response.json({ error: "The listing could not be saved. Try again." }, { status: 502 });
  }
}
