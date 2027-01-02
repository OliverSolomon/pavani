import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { client } from "@/sanity/lib/client";
import { DISTRICT_BY_SLUG } from "@/lib/neighborhoods";

/**
 * Share cards: the 1200x630 JPEG a link preview shows for a page, listing,
 * article or neighbourhood. WhatsApp gives up after a few seconds and ignores
 * images over roughly 300 KB, so cards stay under MAX_BYTES and are cached at
 * the CDN for a day, then served stale for a month while a fresh one renders.
 * The Sanity publish webhook (app/api/revalidate) renders a card as soon as
 * its listing or article changes, so the first share is already warm.
 */

const WIDTH = 1200;
const HEIGHT = 630;
const MAX_BYTES = 280_000;
const PHOTO_TIMEOUT_MS = 6_000;
const PHOTO_HOSTS = new Set(["cdn.sanity.io", "images.unsplash.com", "res.cloudinary.com"]);
const SLUG = /^[a-z0-9][a-z0-9-]{0,199}$/i;

const CRIMSON = "#82000D";
const CREAM = "#E8DCBF";
const IVORY = "#FAF8F4";

interface Card {
  eyebrow: string;
  title: string;
  detail?: string;
  photo?: string | null;
}

/* Section pages. `status` picks the photo from listings with that status. */
const PAGES: Record<string, Card & { status?: string; photoFrom?: "listing" | "post" | "district" }> = {
  home: { eyebrow: "Luxury real estate", title: "Luxury properties in Kenya", detail: "Apartments, villas and off-plan homes", photoFrom: "listing" },
  properties: { eyebrow: "Properties", title: "Luxury homes for sale in Nairobi", detail: "Apartments, villas and off-plan homes", photoFrom: "listing" },
  "off-plan": { eyebrow: "Off-plan", title: "Off-plan luxury properties", detail: "Buy early, on a payment plan", status: "off-plan", photoFrom: "listing" },
  "on-going": { eyebrow: "Under construction", title: "Luxury homes being built now", detail: "Track progress to handover", status: "on-going", photoFrom: "listing" },
  ready: { eyebrow: "Ready to move in", title: "Luxury homes ready today", detail: "View, buy and move in", status: "ready", photoFrom: "listing" },
  neighborhoods: { eyebrow: "Neighbourhood guides", title: "Where to live in Nairobi", detail: "Westlands, Kilimani, Karen, Runda and more", photoFrom: "district" },
  insights: { eyebrow: "Insights", title: "The Kenya luxury property journal", detail: "Market outlook, guides and finance", photoFrom: "post" },
  gallery: { eyebrow: "Gallery", title: "Tours and photography", detail: "Inside our luxury listings", photoFrom: "listing" },
  about: { eyebrow: "About Pavani", title: "Kenya's luxury real estate advisors", detail: "Trusted since 2009" },
  contact: { eyebrow: "Talk to us", title: "Speak to a Pavani advisor", detail: "WhatsApp, phone or email" },
  privacy: { eyebrow: "Privacy", title: "How we look after your data", detail: "Kenya Data Protection Act, 2019" },
  terms: { eyebrow: "Terms of use", title: "Using the Pavani website", detail: "Listings subject to availability" },
};

const slugify = (value?: string | null) =>
  (value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function money(amount: unknown, currency = "KES") {
  const raw = String(amount ?? "").trim();
  if (!raw) return null;
  const value = Number(raw.replace(/[^0-9.]/g, ""));
  if (!value || !Number.isFinite(value)) return raw;
  return `${currency.toUpperCase()} ${new Intl.NumberFormat("en-KE", { maximumFractionDigits: 0 }).format(value)}`;
}

const LISTING_PHOTOS = `*[_type == "property" && defined(slug.current)] | order(_createdAt desc)[0...40]{
  status,
  "photo": coalesce(image.asset->url, image.externalUrl, media[_type == "image"][0].asset->url, media[_type == "externalImage"][0].url)
}`;

async function pagePhoto(page: (typeof PAGES)[string]) {
  if (page.photoFrom === "listing") {
    const rows: { status?: string; photo?: string }[] = (await client.fetch(LISTING_PHOTOS)) ?? [];
    return rows.find((row) => row.photo && (!page.status || slugify(row.status) === page.status))?.photo ?? null;
  }
  if (page.photoFrom === "post") {
    const post = await client.fetch<{ photo?: string } | null>(
      `*[_type == "post" && defined(coalesce(coverImage.asset, coverImage.externalUrl))] | order(publishedAt desc)[0]{ "photo": coalesce(coverImage.asset->url, coverImage.externalUrl) }`
    );
    return post?.photo ?? null;
  }
  if (page.photoFrom === "district") {
    const district = await client.fetch<{ photo?: string } | null>(
      `*[_type == "district" && defined(coalesce(mainImage.asset, photos[0].asset))][0]{ "photo": coalesce(mainImage.asset->url, photos[0].asset->url) }`
    );
    return district?.photo ?? null;
  }
  return null;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- GROQ projections below. */
async function loadCard(kind: string, slug: string): Promise<Card | null> {
  if (!SLUG.test(slug)) return null;

  if (kind === "page") {
    const page = PAGES[slug];
    if (!page) return null;
    return { ...page, photo: await pagePhoto(page) };
  }

  if (kind === "property") {
    const p: any = await client.fetch(
      `*[_type == "property" && slug.current == $slug][0]{
        title, price, status, "district": district->name, "county": county->name, "street": street->name,
        "photo": coalesce(image.asset->url, image.externalUrl, media[_type == "image"][0].asset->url, media[_type == "externalImage"][0].url)
      }`,
      { slug }
    );
    if (!p) return null;
    const amount = typeof p.price === "object" ? p.price?.amount : p.price;
    const currency = (typeof p.price === "object" ? p.price?.currency : undefined) || "KES";
    const place = [p.district, p.county].filter(Boolean).join(", ") || "Nairobi";
    return {
      eyebrow: p.status ? `${p.status} · ${place}` : place,
      title: p.title || "Pavani listing",
      detail: money(amount, currency) ?? "Price on request",
      photo: p.photo,
    };
  }

  if (kind === "insight") {
    const post: any = await client.fetch(
      `*[_type == "post" && slug.current == $slug][0]{ title, category, "photo": coalesce(coverImage.asset->url, coverImage.externalUrl) }`,
      { slug }
    );
    if (!post) return null;
    return {
      eyebrow: post.category || "Insights",
      title: post.title || "Pavani insights",
      detail: "Pavani insights",
      photo: post.photo,
    };
  }

  if (kind === "neighborhood") {
    const guide = DISTRICT_BY_SLUG[slug];
    const district: any = await client.fetch(
      `*[_type == "district" && slug.current == $slug][0]{ name, "county": county->name, "photo": coalesce(mainImage.asset->url, photos[0].asset->url) }`,
      { slug }
    );
    const name = district?.name || guide?.name;
    if (!name) return null;
    return {
      eyebrow: "Neighbourhood guide",
      title: guide?.tagline ? `${name}: ${guide.tagline}` : `Living in ${name}`,
      detail: guide?.priceBand ? `Prime homes ${guide.priceBand}` : district?.county || "Nairobi",
      photo: district?.photo,
    };
  }

  return null;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Fetched up front, resized and cropped, so a slow or odd photo falls back to the plain brand card. */
async function photoData(source?: string | null) {
  if (!source) return null;
  try {
    const url = new URL(source);
    if (url.protocol !== "https:" || !PHOTO_HOSTS.has(url.hostname)) return null;
    if (url.hostname === "cdn.sanity.io") {
      url.search = `?w=${WIDTH}&h=${HEIGHT}&fit=crop&crop=entropy&fm=jpg&q=80`;
    } else if (url.hostname === "images.unsplash.com") {
      url.search = `?auto=format&fit=crop&w=${WIDTH}&h=${HEIGHT}&q=80&fm=jpg`;
    }
    const response = await fetch(url, { signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`photo answered ${response.status}`);
    const input = Buffer.from(await response.arrayBuffer());
    if (input.byteLength > 12_000_000) return null;
    const output = await sharp(input)
      .rotate()
      .resize(WIDTH, HEIGHT, { fit: "cover", position: "attention" })
      .jpeg({ quality: 80 })
      .toBuffer();
    return `data:image/jpeg;base64,${output.toString("base64")}`;
  } catch (error) {
    console.warn("[og] photo skipped:", source, error instanceof Error ? error.message : error);
    return null;
  }
}

function shorten(text: string, max: number) {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

const font = (name: string) => readFile(join(process.cwd(), "assets", "fonts", name));
const logo = () =>
  readFile(join(process.cwd(), "public", "logo-light.svg")).then(
    (svg) => `data:image/svg+xml;base64,${svg.toString("base64")}`
  );

export async function GET(_request: Request, { params }: { params: Promise<{ kind: string; slug: string }> }) {
  const { kind, slug: rawSlug } = await params;
  let slug = rawSlug;
  try {
    slug = decodeURIComponent(rawSlug);
  } catch {
    return new Response("Not found", { status: 404 });
  }

  try {
    const card = await loadCard(kind, slug);
    if (!card) return new Response("Not found", { status: 404, headers: { "cache-control": "public, s-maxage=300" } });

    const [photo, mark, serif, sans, sansBold] = await Promise.all([
      photoData(card.photo),
      logo(),
      font("cormorant-garamond-latin-600-normal.woff"),
      font("montserrat-latin-500-normal.woff"),
      font("montserrat-latin-700-normal.woff"),
    ]);
    const title = shorten(card.title, 96);
    const titleSize = title.length > 70 ? 50 : title.length > 46 ? 58 : title.length > 26 ? 68 : 80;

    const image = new ImageResponse(
      (
        <div style={{ position: "relative", display: "flex", width: WIDTH, height: HEIGHT, background: CRIMSON, color: IVORY, fontFamily: "Montserrat" }}>
          {photo && (
            // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- rendered into a static image.
            <img src={photo} width={WIDTH} height={HEIGHT} style={{ position: "absolute", top: 0, left: 0, objectFit: "cover" }} />
          )}
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: WIDTH,
              height: HEIGHT,
              display: "flex",
              backgroundImage: photo
                ? "linear-gradient(to top, rgba(40,4,8,0.97) 0%, rgba(58,4,10,0.9) 34%, rgba(70,6,12,0.55) 54%, rgba(20,8,8,0.05) 78%, rgba(20,8,8,0.25) 100%)"
                : "linear-gradient(140deg, #8E0010 0%, #82000D 55%, #5E0009 100%)",
            }}
          />
          <div style={{ position: "relative", display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", padding: "40px 56px 44px" }}>
            {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- rendered into a static image. */}
            <img src={mark} width={340} height={191} style={{ margin: "-62px 0 0 -82px" }} />
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontWeight: 700, fontSize: 20, letterSpacing: 4, color: CREAM, textTransform: "uppercase" }}>
                {shorten(card.eyebrow, 48)}
              </div>
              <div style={{ display: "flex", marginTop: 12, maxWidth: 1060, fontFamily: "Cormorant Garamond", fontWeight: 600, fontSize: titleSize, lineHeight: 1.05 }}>
                {title}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 22, paddingTop: 18, borderTop: "1px solid rgba(232,220,191,0.35)" }}>
                <div style={{ display: "flex", fontWeight: 700, fontSize: 28 }}>{shorten(card.detail || "", 44)}</div>
                <div style={{ display: "flex", fontSize: 20, color: "rgba(250,248,244,0.8)" }}>pavanirealtyco.com</div>
              </div>
            </div>
          </div>
        </div>
      ),
      {
        width: WIDTH,
        height: HEIGHT,
        fonts: [
          { name: "Cormorant Garamond", data: serif, weight: 600, style: "normal" },
          { name: "Montserrat", data: sans, weight: 500, style: "normal" },
          { name: "Montserrat", data: sansBold, weight: 700, style: "normal" },
        ],
      }
    );

    const png = Buffer.from(await image.arrayBuffer());
    let jpeg = await sharp(png).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
    for (const quality of [76, 68, 60]) {
      if (jpeg.byteLength <= MAX_BYTES) break;
      jpeg = await sharp(png).jpeg({ quality, mozjpeg: true }).toBuffer();
    }

    return new Response(new Uint8Array(jpeg), {
      headers: {
        "content-type": "image/jpeg",
        "content-length": String(jpeg.byteLength),
        // Served from the CDN for a day, then stale for a month while a fresh card renders behind it.
        // A card whose photo failed to load is only kept briefly, so the next request tries again.
        "cache-control":
          card.photo && !photo
            ? "public, max-age=60, s-maxage=300"
            : "public, max-age=3600, s-maxage=86400, stale-while-revalidate=2592000",
      },
    });
  } catch (error) {
    console.error("[og] share card failed:", error);
    // A brief cache so a Sanity outage does not turn into a storm of renders.
    return new Response("Could not create the image", { status: 500, headers: { "cache-control": "public, s-maxage=60" } });
  }
}
