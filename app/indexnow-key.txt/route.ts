import { indexNowKey } from "@/lib/indexnow";

/**
 * The IndexNow key file. Bing and the other IndexNow engines fetch it to confirm a submission really came from this
 * site (see lib/indexnow.ts). The key is public by design; it only proves ownership of the domain.
 */
export function GET() {
  const key = indexNowKey();
  if (!key) return new Response("Not found", { status: 404 });
  return new Response(key, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
