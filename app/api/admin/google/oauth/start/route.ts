import { NextResponse } from "next/server";
import { createGoogleState, googleAuthorizeUrl } from "@/lib/google/auth";
import { googleAdmin } from "@/lib/google/access";
import { getGoogleSettings } from "@/lib/google/settings";

/** “Sign in with Google” / “Switch account”: sends someone with Manage on Search or Google Ads to Google's account chooser. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const staff = await googleAdmin(request, "manage");
  if (!staff) return NextResponse.redirect(new URL("/admin/google?googleError=access", url));
  const s = await getGoogleSettings();
  if (!s.oauthClientId || !s.oauthClientSecret) return NextResponse.redirect(new URL("/admin/google?googleError=client", url));
  const { state, nonce } = createGoogleState(staff.email);
  const response = NextResponse.redirect(googleAuthorizeUrl(s, url.origin, state, url.searchParams.get("hint") || undefined));
  response.cookies.set("pavani_google_oauth", nonce, { httpOnly: true, secure: url.protocol === "https:", sameSite: "lax", path: "/api/admin/google/oauth", maxAge: 600 });
  return response;
}
