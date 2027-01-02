import { adminFromRequest } from "@/lib/auth/admin";
import { GoogleApiError, GoogleNotConnected } from "@/lib/google/auth";
import { aiReferrals } from "@/lib/google/aiReferrals";

export const dynamic = "force-dynamic";

/** GET: visits from AI assistants over the last 28 days, with Google and Bing search for comparison (GA4). */
export async function GET(request: Request) {
  const staff = await adminFromRequest(request, "search");
  if (!staff) return Response.json({ error: "You do not have access to SEO & Indexing." }, { status: 403 });
  try {
    return Response.json(await aiReferrals(28));
  } catch (error) {
    if (error instanceof GoogleNotConnected) return Response.json({ error: error.message, notConnected: true });
    if (error instanceof GoogleApiError) return Response.json({ error: error.message });
    console.error("AI referrals report failed:", error);
    return Response.json({ error: "Google Analytics could not be reached just now. Try again in a minute." }, { status: 502 });
  }
}
