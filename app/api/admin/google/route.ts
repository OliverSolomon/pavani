import { audit } from "@/lib/auth/admin";
import { forgetGoogleTokens } from "@/lib/google/auth";
import { canManage, googleAdmin } from "@/lib/google/access";
import { getGoogleSettings, saveGoogleSettings, toStatus, type GoogleUpdate } from "@/lib/google/settings";

/** Workspace → Google: read the connection (never its secrets) and change it. */
export async function GET(request: Request) {
  const staff = await googleAdmin(request, "view");
  if (!staff) return Response.json({ error: "You do not have access to Google settings." }, { status: 403 });
  const status = toStatus(await getGoogleSettings());
  return Response.json({ status, canManage: { search: canManage(staff, "search"), ads: canManage(staff, "ads") } });
}

const SEARCH_FIELDS = ["searchConsoleSite", "ga4PropertyId"] as const;
const ADS_FIELDS = ["adsDeveloperToken", "adsCustomerId", "adsLoginCustomerId", "adsApiVersion"] as const;
const ACCOUNT_FIELDS = ["serviceAccountKey"] as const;

export async function PUT(request: Request) {
  const staff = await googleAdmin(request, "manage");
  if (!staff) return Response.json({ error: "Changing the Google connection needs Manage on Search or Google Ads." }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const update: GoogleUpdate = {};
  const refused: string[] = [];
  const take = (fields: readonly string[], allowed: boolean) => {
    for (const field of fields) {
      if (!(field in body)) continue;
      if (!allowed) refused.push(field);
      else (update as Record<string, unknown>)[field] = body[field] === "" ? null : body[field];
    }
  };
  take(ACCOUNT_FIELDS, true);
  take(SEARCH_FIELDS, canManage(staff, "search"));
  take(ADS_FIELDS, canManage(staff, "ads"));
  if (refused.length) return Response.json({ error: `You can't change ${refused.join(", ")} without Manage on that service.` }, { status: 403 });
  try {
    await saveGoogleSettings(update, staff.email);
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
  forgetGoogleTokens();
  // Record which settings changed, never their values.
  await audit(staff.email, "google.settings", null, { fields: Object.keys(update) });
  return Response.json({ status: toStatus(await getGoogleSettings()) });
}
