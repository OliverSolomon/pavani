import { SITE_NAME, DEFAULT_DESCRIPTION, THEME_COLOR, BACKGROUND_COLOR } from "@/lib/seo";

export const dynamic = "force-static";

/**
 * The public site's web app manifest, linked only from the (site) layout.
 *
 * It keeps the site's name, icons and crimson theme colour for "Add to Home Screen" shortcuts, but
 * uses display "browser", so browsers never offer the public site as an installable app. The only
 * install target is the staff app (public/admin.webmanifest, scope /admin/), linked only from
 * signed-in pages. This replaces app/manifest.ts: as a file convention it was linked from every
 * route, /admin included, where it would have overridden the staff manifest, and its scope "/"
 * would have swallowed /admin into a second, competing app.
 */
export function GET() {
  const manifest = {
    id: "/",
    name: SITE_NAME,
    short_name: "Pavani",
    description: DEFAULT_DESCRIPTION,
    start_url: "/",
    scope: "/",
    display: "browser",
    background_color: BACKGROUND_COLOR,
    theme_color: THEME_COLOR,
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  return new Response(JSON.stringify(manifest), {
    headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=3600" },
  });
}
