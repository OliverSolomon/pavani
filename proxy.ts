import { NextResponse, type NextRequest } from "next/server";
import { getAuth } from "@/lib/auth/server";

const PUBLIC = ["/admin/login", "/admin/offline", "/admin/set-password", "/admin/request-access"];

/**
 * Spam pages from before this site (about 1.5 million /shopping/<number>.htm and /shop/... addresses) are still in
 * Google's crawl queue and were using up the crawl budget meant for the real pages. 410 Gone tells Google they are
 * removed for good, which clears them faster than 404. They stay crawlable (not blocked in robots.txt) so Google sees it.
 */
const GONE = /^\/(shopping|shop)(\/|$)/;

export default async function proxy(request: NextRequest) {
  if (GONE.test(request.nextUrl.pathname)) {
    return new NextResponse("Gone", { status: 410, headers: { "content-type": "text/plain", "x-robots-tag": "noindex", "cache-control": "public, max-age=86400" } });
  }
  // The login, set-password and request-access pages, and the offline page the app caches, load without a session.
  if (PUBLIC.includes(request.nextUrl.pathname)) return NextResponse.next();
  const auth = getAuth();
  if (!auth) return NextResponse.redirect(new URL("/admin/login", request.url));
  return auth.middleware({ loginUrl: "/admin/login", publicRoutes: PUBLIC })(request);
}

export const config = {
  matcher: ["/admin/:path*", "/shopping/:path*", "/shop/:path*"],
};
