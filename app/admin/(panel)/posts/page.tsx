import { requireAdmin } from "@/lib/auth/admin";
import { getPool } from "@/lib/db";
import type { PostRow } from "@/app/admin/posts-actions";
import type { Channel } from "@/lib/social/channels";
import { sanityWriter } from "@/lib/sanityAdmin";
import { SHARE_ORIGIN } from "@/lib/seo";
import PostsApp, { type PostSeed } from "./PostsApp";

/** Prefills a social post from a published insight. */
async function insightSeed(id?: string): Promise<PostSeed | null> {
  if (!id || !/^[A-Za-z0-9_-]{1,120}$/.test(id)) return null;
  const insight = await sanityWriter().fetch<{ title?: string; slug?: string; excerpt?: string; tldr?: string; cover?: string } | null>(
    `*[_type == "post" && _id == $id][0]{ title, "slug": slug.current, excerpt, tldr, "cover": coverImage.asset->url }`,
    { id }
  );
  if (!insight?.slug) return null;
  const summary = (insight.excerpt || insight.tldr || "").trim();
  return {
    title: insight.title ?? "Insight",
    body: [insight.title, summary].filter(Boolean).join("\n\n"),
    linkUrl: `${SHARE_ORIGIN}/insights/${encodeURIComponent(insight.slug)}`,
    media: insight.cover ? [insight.cover] : [],
  };
}

/** Prefills a social post from a published listing: where it is, the price (or "price on request"), a summary, the photo and its link. */
async function listingSeed(id?: string): Promise<PostSeed | null> {
  if (!id || !/^[A-Za-z0-9_-]{1,120}$/.test(id)) return null;
  const p = await sanityWriter().fetch<{ title?: string; slug?: string; status?: string; details?: string; summary?: string; district?: string; county?: string; amount?: string; currency?: string; image?: string } | null>(
    `*[_type == "property" && _id == $id][0]{ title, "slug": slug.current, status, details, "summary": shortDescription, "district": district->name, "county": county->name,
      "amount": price.amount, "currency": price.currency,
      "image": coalesce(image.asset->url, image.externalUrl, media[_type == "image"][0].asset->url, media[_type == "externalImage"][0].url) }`,
    { id }
  );
  if (!p?.slug) return null;
  const digits = Number(String(p.amount ?? "").replace(/[^0-9.]/g, ""));
  const price = digits > 0 ? `${p.currency || "KSh"} ${digits.toLocaleString("en-US")}` : "Price on request";
  const place = [p.district, p.county?.replace(/\s+county$/i, "")].filter(Boolean).filter((part, index, all) => all.indexOf(part) === index).join(", ");
  return {
    title: p.title ?? "Listing",
    body: [[p.title, place].filter(Boolean).join(" · "), [p.status, p.details, price].filter(Boolean).join(" · "), p.summary?.trim(), "Private viewings by appointment. Message us to book."].filter(Boolean).join("\n\n"),
    linkUrl: `${SHARE_ORIGIN}/properties/${encodeURIComponent(p.slug)}`,
    media: p.image ? [p.image] : [],
  };
}

export default async function PostsPage({ searchParams }: { searchParams: Promise<{ insight?: string; listing?: string }> }) {
  await requireAdmin("posts");
  const { insight, listing } = await searchParams;
  // "Share on social" quick actions open here filled in, with every connected account ticked, ready to review.
  const seed = (await listingSeed(listing)) ?? (await insightSeed(insight));
  const pool = getPool();
  if (!pool) throw new Error("DATABASE_URL is not configured");
  const [posts, connections] = await Promise.all([
    pool.query<PostRow>(
      `SELECT id, title, body, channels, media, variants, link_url, status, scheduled_for, posted_at, results
       FROM content_posts ORDER BY COALESCE(scheduled_for, updated_at) DESC LIMIT 500`
    ),
    pool.query<{ channel: Channel; account_name: string | null; account_id: string }>(
      "SELECT channel, account_name, account_id FROM social_connections ORDER BY channel"
    ),
  ]);
  const initial = posts.rows.map((post) => ({
    ...post,
    scheduled_for: post.scheduled_for ? new Date(post.scheduled_for).toISOString() : null,
    posted_at: post.posted_at ? new Date(post.posted_at).toISOString() : null,
  }));
  return <PostsApp initialPosts={initial} connections={connections.rows} seed={seed} />;
}
