import { NextResponse } from "next/server";
import { currentStaff } from "@/lib/auth/admin";
import { getPool } from "@/lib/db";
import { linkPreview } from "@/lib/linkPreview";

export const dynamic = "force-dynamic";

const webLink = (value: string | null) => {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
};

/**
 * Fallback for a share that reaches the server instead of the service worker (the first
 * share after installing, before the worker controls the app). Links and text are saved
 * here; files need the worker, so the page says to share them again.
 * The worker's normal path: /admin/shared?incoming=<id> with files in Cache Storage.
 */
export async function POST(request: Request) {
  // A real share comes from the installed app on this site; refuse other sites' forms.
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (origin && origin !== "null" && host && new URL(origin).host !== host) {
    return NextResponse.redirect(new URL("/admin/shared", request.url), 303);
  }
  const staff = await currentStaff().catch(() => null);
  if (!staff) return NextResponse.redirect(new URL("/admin/login", request.url), 303);
  const form = await request.formData().catch(() => null);
  const title = String(form?.get("title") ?? "").trim().slice(0, 300) || null;
  const text = String(form?.get("text") ?? "").trim().slice(0, 10_000) || null;
  // Android often puts the link inside the text.
  const url = webLink(String(form?.get("url") ?? "")) ?? webLink(text?.match(/https?:\/\/[^\s<>"']+/i)?.[0]?.replace(/[).,;!?]+$/, "") ?? null);
  const hadFiles = (form?.getAll("files") ?? []).some((item) => typeof item === "object" && "size" in item && item.size > 0);

  const pool = getPool();
  let saved = false;
  if (pool && (url || text)) {
    try {
      const card = url ? await linkPreview(url).catch(() => null) : null;
      const preview = card ? { title: card.title, description: card.description, image: card.image, siteName: card.siteName, icon: card.icon } : {};
      await pool.query("INSERT INTO inbox_items (owner, kind, title, text, url, preview) VALUES ($1, $2, $3, $4, $5, $6)", [
        staff.email,
        url ? "link" : "text",
        title ?? card?.title?.slice(0, 300) ?? null,
        url && text === url ? null : text,
        url,
        JSON.stringify(preview),
      ]);
      saved = true;
    } catch (error) {
      console.error("Share target save failed:", error);
    }
  }
  const next = hadFiles || (!saved && (url || text)) ? "/admin/shared?incoming=failed" : saved ? "/admin/shared?incoming=saved" : "/admin/shared";
  return NextResponse.redirect(new URL(next, request.url), 303);
}
