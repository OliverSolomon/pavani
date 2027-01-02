import { adminFromRequest, audit } from "@/lib/auth/admin";
import { can, type Permission } from "@/lib/auth/roles";
import { adDraftFromListing, adDraftFromPost } from "@/lib/google/adFromListing";
import {
  accountInfo,
  addKeywords,
  addNegatives,
  checkAdCopy,
  createAd,
  createSearchCampaign,
  dailyTotals,
  listAdGroups,
  listAds,
  listCampaigns,
  listKeywords,
  listNegatives,
  listSearchTerms,
  removeAd,
  removeKeyword,
  removeNegative,
  setAdGroupStatus,
  setAdStatus,
  setCampaignStatus,
  setCpcBid,
  setDailyBudget,
  setKeywordStatus,
  type AdCopy,
  type Status,
} from "@/lib/google/ads";
import { GoogleApiError, GoogleNotConnected } from "@/lib/google/auth";
import { adListing, adListings, adPost, adPosts, listingArea } from "@/lib/google/listings";
import { getGoogleSettings, toStatus } from "@/lib/google/settings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function safe<T>(run: () => Promise<T>): Promise<{ data?: T; error?: string; notConnected?: boolean; details?: unknown }> {
  try {
    return { data: await run() };
  } catch (error) {
    if (error instanceof GoogleNotConnected) return { error: error.message, notConnected: true };
    if (error instanceof GoogleApiError) return { error: error.message, details: error.details };
    if (error instanceof Error) return { error: error.message };
    return { error: "Something went wrong talking to Google Ads." };
  }
}

/** Google Ads in the workspace: results, and every change the page offers. Reading needs View on Google Ads. */
export async function GET(request: Request) {
  const staff = await adminFromRequest(request, "ads");
  if (!staff) return Response.json({ error: "You do not have access to Google Ads." }, { status: 403 });
  const url = new URL(request.url);
  const view = url.searchParams.get("view") ?? "overview";
  const range = url.searchParams.get("range") ?? "LAST_30_DAYS";
  const status = toStatus(await getGoogleSettings());
  const permissions = { edit: can(staff, "ads:edit"), manage: can(staff, "ads:manage") };

  if (view === "overview") {
    const [account, campaigns, daily] = await Promise.all([safe(accountInfo), safe(() => listCampaigns(range)), safe(() => dailyTotals(range))]);
    return Response.json({ status, permissions, account, campaigns, daily });
  }
  if (view === "campaign") {
    const id = url.searchParams.get("id") ?? "";
    if (!/^\d+$/.test(id)) return Response.json({ error: "Which campaign?" }, { status: 400 });
    const [adGroups, ads, keywords, searchTerms, negatives] = await Promise.all([
      safe(() => listAdGroups(id, range)),
      safe(() => listAds(id, range)),
      safe(() => listKeywords(id, range)),
      safe(() => listSearchTerms(id, range)),
      safe(() => listNegatives(id)),
    ]);
    return Response.json({ permissions, adGroups, ads, keywords, searchTerms, negatives });
  }
  if (view === "listings") {
    const result = await safe(adListings);
    if (result.error) return Response.json({ error: "The listings could not be read from the CMS." }, { status: 502 });
    const listings = (result.data ?? []).map((p) => ({ id: p.id, slug: p.slug, title: p.title, area: listingArea(p), status: p.status, priced: p.priceAmount !== null }));
    const posts = await safe(adPosts);
    return Response.json({ listings, posts: posts.data ?? [] });
  }
  if (view === "draft" && url.searchParams.get("post")) {
    const post = await safe(() => adPost(url.searchParams.get("post") ?? ""));
    if (post.error) return Response.json({ error: "The insight could not be read from the CMS." }, { status: 502 });
    if (!post.data) return Response.json({ error: "That insight was not found." }, { status: 404 });
    return Response.json({ draft: adDraftFromPost(post.data) });
  }
  if (view === "draft") {
    const listing = await safe(() => adListing(url.searchParams.get("listing") ?? ""));
    if (listing.error) return Response.json({ error: "The listing could not be read from the CMS." }, { status: 502 });
    if (!listing.data) return Response.json({ error: "That listing was not found." }, { status: 404 });
    return Response.json({ draft: adDraftFromListing(listing.data) });
  }
  return Response.json({ error: "Unknown view." }, { status: 400 });
}

type Body = {
  action?: string;
  resourceName?: string;
  status?: string;
  amount?: number;
  adGroupId?: string;
  campaignId?: string;
  keywords?: { text: string; matchType?: string }[];
  ad?: AdCopy;
  campaign?: Parameters<typeof createSearchCampaign>[0];
  listing?: string;
};

/**
 * What each action needs. Edit covers changes that cannot start or raise spending: adding keywords and exclusions,
 * pausing a keyword, and creating ads and campaigns paused. Turning anything on, budgets, bids, removing anything and
 * launching live need Manage.
 */
function needFor(body: Body): Permission {
  switch (body.action) {
    case "addKeywords":
    case "addNegatives":
    case "checkAd":
      return "ads:edit";
    case "setKeywordStatus":
      return body.status === "ENABLED" ? "ads:manage" : "ads:edit";
    case "createAd":
      return body.status === "ENABLED" ? "ads:manage" : "ads:edit";
    case "createCampaign":
      return body.campaign?.status === "ENABLED" ? "ads:manage" : "ads:edit";
    default:
      return "ads:manage";
  }
}

const isResource = (value: unknown, kind: string): value is string => typeof value === "string" && new RegExp(`^customers/\\d+/${kind}/[\\d~]+$`).test(value);

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Body;
  const need = needFor(body);
  const staff = await adminFromRequest(request, need);
  if (!staff) return Response.json({ error: need === "ads:manage" ? "This needs Manage on Google Ads: it can start or change spending." : "This needs Edit on Google Ads." }, { status: 403 });

  // Audited: what changed and on which resource, never the copy or keywords themselves.
  const run = async (label: string, target: string | null, work: () => Promise<unknown>) => {
    const result = await safe(work);
    if (!result.error) {
      await audit(staff.email, `ads.${label}`, target, {
        status: body.status ?? body.campaign?.status,
        amount: body.amount ?? body.campaign?.dailyBudget,
        keywords: body.keywords?.length ?? body.campaign?.keywords?.length,
      });
    }
    return Response.json(result, { status: result.error ? 400 : 200 });
  };
  const status = (body.status === "ENABLED" ? "ENABLED" : "PAUSED") as Status;

  switch (body.action) {
    case "setCampaignStatus":
      if (!isResource(body.resourceName, "campaigns")) break;
      return run("campaign.status", body.resourceName, () => setCampaignStatus(body.resourceName!, status));
    case "setAdGroupStatus":
      if (!isResource(body.resourceName, "adGroups")) break;
      return run("adgroup.status", body.resourceName, () => setAdGroupStatus(body.resourceName!, status));
    case "setAdStatus":
      if (!isResource(body.resourceName, "adGroupAds")) break;
      return run("ad.status", body.resourceName, () => setAdStatus(body.resourceName!, status));
    case "removeAd":
      if (!isResource(body.resourceName, "adGroupAds")) break;
      return run("ad.remove", body.resourceName, () => removeAd(body.resourceName!));
    case "setKeywordStatus":
      if (!isResource(body.resourceName, "adGroupCriteria")) break;
      return run("keyword.status", body.resourceName, () => setKeywordStatus(body.resourceName!, status));
    case "removeKeyword":
      if (!isResource(body.resourceName, "adGroupCriteria")) break;
      return run("keyword.remove", body.resourceName, () => removeKeyword(body.resourceName!));
    case "removeNegative":
      if (!isResource(body.resourceName, "campaignCriteria")) break;
      return run("negative.remove", body.resourceName, () => removeNegative(body.resourceName!));
    case "setBudget":
      if (!isResource(body.resourceName, "campaignBudgets") || !(Number(body.amount) > 0)) break;
      return run("budget", body.resourceName, () => setDailyBudget(body.resourceName!, Number(body.amount)));
    case "setCpcBid":
      if (!isResource(body.resourceName, "adGroups") || !(Number(body.amount) > 0)) break;
      return run("bid", body.resourceName, () => setCpcBid(body.resourceName!, Number(body.amount)));
    case "addKeywords":
      if (!/^\d+$/.test(body.adGroupId ?? "") || !body.keywords?.length) break;
      return run("keywords.add", body.adGroupId!, () => addKeywords(body.adGroupId!, body.keywords!));
    case "addNegatives":
      if (!/^\d+$/.test(body.campaignId ?? "") || !body.keywords?.length) break;
      return run("negatives.add", body.campaignId!, () => addNegatives(body.campaignId!, body.keywords!));
    case "checkAd":
      if (!body.ad) break;
      return Response.json({ data: checkAdCopy(body.ad) });
    case "createAd":
      if (!/^\d+$/.test(body.adGroupId ?? "") || !body.ad) break;
      return run("ad.create", body.adGroupId!, () => createAd(body.adGroupId!, body.ad!, status));
    case "createCampaign":
      if (!body.campaign) break;
      return run("campaign.create", body.campaign.name, () => createSearchCampaign({ ...body.campaign!, status: body.campaign!.status === "ENABLED" ? "ENABLED" : "PAUSED" }));
  }
  return Response.json({ error: "That change is missing something or is not recognised." }, { status: 400 });
}
