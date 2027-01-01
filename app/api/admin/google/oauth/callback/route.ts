import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { audit } from "@/lib/auth/admin";
import { exchangeGoogleCode, forgetGoogleTokens, readGoogleState, revokeGoogleToken } from "@/lib/google/auth";
import { googleAdmin } from "@/lib/google/access";
import { getGoogleSettings, saveOAuthAccount } from "@/lib/google/settings";

export const maxDuration = 30;

/** Google sends the person who signed in back here. The new account replaces the old one, whose permission is then withdrawn. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const done = (query: string) => {
    const response = NextResponse.redirect(new URL(`/admin/google?${query}`, url));
    response.cookies.delete({ name: "pavani_google_oauth", path: "/api/admin/google/oauth" });
    return response;
  };
  const staff = await googleAdmin(request, "manage");
  if (!staff) return NextResponse.redirect(new URL("/admin/login", url));
  const nonce = (await cookies()).get("pavani_google_oauth")?.value;
  let valid = false;
  try {
    valid = readGoogleState(url.searchParams.get("state") ?? "", staff.email, nonce);
  } catch {
    valid = false;
  }
  if (!valid) return done("googleError=state");
  const code = url.searchParams.get("code");
  if (!code) return done(`googleError=${url.searchParams.get("error") === "access_denied" ? "denied" : "code"}`);
  try {
    const s = await getGoogleSettings();
    const result = await exchangeGoogleCode(s, url.origin, code);
    const previous = s.oauthRefreshToken;
    await saveOAuthAccount({ refreshToken: result.refreshToken, email: result.email, scopes: result.scopes, actor: staff.email });
    if (previous && previous !== result.refreshToken && s.oauthAccountEmail !== result.email) await revokeGoogleToken(previous);
    forgetGoogleTokens();
    await audit(staff.email, "google.connect", result.email, { previous: s.oauthAccountEmail, scopes: result.scopes.split(" ").length });
    return done(`googleConnected=${encodeURIComponent(result.email)}`);
  } catch (error) {
    console.error("Google sign-in failed:", error);
    return done(`googleError=${encodeURIComponent((error as Error).message.slice(0, 160))}`);
  }
}
