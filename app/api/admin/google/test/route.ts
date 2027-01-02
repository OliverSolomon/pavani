import { GOOGLE_SCOPES, googleAccessToken } from "@/lib/google/auth";
import { googleAdmin } from "@/lib/google/access";
import { accessibleCustomers, accountInfo } from "@/lib/google/ads";
import { runAnalyticsReport } from "@/lib/google/analytics";
import { addSearchConsoleSite, listSearchConsoleSites, listSitemaps } from "@/lib/google/searchConsole";
import { getGoogleSettings, toStatus } from "@/lib/google/settings";

export const maxDuration = 45;

type Check = { ok: boolean; detail: string };

async function check(run: () => Promise<string>): Promise<Check> {
  try {
    return { ok: true, detail: await run() };
  } catch (error) {
    return { ok: false, detail: (error as Error).message };
  }
}

/** “Test connection”: tries each service and lists what the account can see, to pick from. */
export async function POST(request: Request) {
  const staff = await googleAdmin(request, "view");
  if (!staff) return Response.json({ error: "You do not have access to Google settings." }, { status: 403 });
  const s = await getGoogleSettings();
  const ready = toStatus(s).ready;
  let sites: string[] = [];
  let customers: string[] = [];
  const account = await check(async () => {
    await googleAccessToken(GOOGLE_SCOPES.searchConsole, s);
    return `Service account ${s.serviceAccountEmail}`;
  });
  const [searchConsole, analytics, ads] = await Promise.all([
    check(async () => {
      sites = (await listSearchConsoleSites()).map((x) => x.siteUrl);
      // A property the account owns but has not added yet is missing from the list; add it, then read again.
      if (s.searchConsoleSite && !sites.includes(s.searchConsoleSite)) {
        await addSearchConsoleSite(s.searchConsoleSite).catch(() => undefined);
        sites = (await listSearchConsoleSites()).map((x) => x.siteUrl);
      }
      if (!s.searchConsoleSite) return `Can see ${sites.length} propert${sites.length === 1 ? "y" : "ies"}. Choose one.`;
      const maps = await listSitemaps();
      return `${s.searchConsoleSite}: ${maps.length} sitemap${maps.length === 1 ? "" : "s"} submitted`;
    }),
    ready.analytics ? check(async () => {
      const r = await runAnalyticsReport({ days: 7, metrics: ["sessions"] });
      return `Property ${s.ga4PropertyId}: ${r.rows[0]?.values[0] ?? 0} sessions in 7 days`;
    }) : Promise.resolve({ ok: false, detail: "Add the Analytics property ID." }),
    s.adsDeveloperToken
      ? check(async () => {
          customers = await accessibleCustomers();
          if (!s.adsCustomerId) return `Can reach ${customers.length} Ads account${customers.length === 1 ? "" : "s"}. Choose one.`;
          const info = await accountInfo();
          return `${info?.descriptiveName || s.adsCustomerId} (${info?.currencyCode}, ${info?.timeZone})${info?.testAccount ? ", test account" : ""}`;
        })
      : Promise.resolve({ ok: false, detail: "Add the developer token." }),
  ]);
  return Response.json({ account, searchConsole, analytics, ads, sites, customers });
}
