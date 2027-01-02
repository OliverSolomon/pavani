import { buildListingMarkdown, markdownResponse } from "@/lib/llms";
import { pageUrl } from "@/lib/seo";

/**
 * A listing as plain Markdown for AI assistants, served at /properties/<slug>.md (next.config.ts rewrites it here).
 * Cached for an hour; a listing that is not live is a 404, like its page.
 */
export const revalidate = 3600;

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[^/]{1,200}$/.test(slug)) return new Response("Not found\n", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const body = await buildListingMarkdown(slug).catch((error) => {
    console.error("[listing.md] failed:", error);
    return undefined;
  });
  if (body === undefined) return new Response("Try again shortly\n", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "retry-after": "60" } });
  if (!body) return new Response("Not found\n", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return markdownResponse(body, pageUrl(`/properties/${slug}`));
}
