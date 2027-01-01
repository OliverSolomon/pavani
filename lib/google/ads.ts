import "server-only";
import { GOOGLE_SCOPES, GoogleNotConnected, googleFetch } from "@/lib/google/auth";
import { getGoogleSettings, type GoogleSettings } from "@/lib/google/settings";

/**
 * Google Ads (REST API). Reads campaigns, ad groups, ads, keywords and search terms with their results, and makes the
 * changes the Ads page offers. Money is in the account's currency; the API counts it in micros (1 unit = 1,000,000).
 *
 * Needs, in Workspace → Google: a connected account with the Ads permission, a developer token (Google Cloud Console →
 * Google Ads API, Basic access), the customer ID the ads run in and, when access is through a manager account, its ID.
 */
const SCOPE = GOOGLE_SCOPES.ads;
export const KENYA_GEO = "geoTargetConstants/2404";
export const ENGLISH = "languageConstants/1000";

type Ctx = { s: GoogleSettings; base: string; headers: Record<string, string>; cid: string };

async function ctx(): Promise<Ctx> {
  const s = await getGoogleSettings();
  if (!s.adsDeveloperToken) throw new GoogleNotConnected("Add the Google Ads developer token in Workspace → Google.");
  if (!s.adsCustomerId) throw new GoogleNotConnected("Add the Google Ads customer ID in Workspace → Google.");
  const headers: Record<string, string> = { "developer-token": s.adsDeveloperToken };
  if (s.adsLoginCustomerId) headers["login-customer-id"] = s.adsLoginCustomerId;
  return { s, cid: s.adsCustomerId, headers, base: `https://googleads.googleapis.com/${s.adsApiVersion}/customers/${s.adsCustomerId}` };
}

/** Runs a GAQL query, following pages. */
export async function adsQuery<T = Record<string, unknown>>(query: string): Promise<T[]> {
  const c = await ctx();
  const rows: T[] = [];
  let pageToken: string | undefined;
  do {
    const data = await googleFetch<{ results?: T[]; nextPageToken?: string }>(SCOPE, `${c.base}/googleAds:search`, { method: "POST", headers: c.headers, body: JSON.stringify({ query, ...(pageToken ? { pageToken } : {}) }) }, c.s);
    rows.push(...(data.results ?? []));
    pageToken = data.nextPageToken;
  } while (pageToken && rows.length < 10_000);
  return rows;
}

async function mutate(resource: string, operations: unknown[], validateOnly = false) {
  const c = await ctx();
  return googleFetch<{ results?: { resourceName: string }[] }>(SCOPE, `${c.base}/${resource}:mutate`, { method: "POST", headers: c.headers, body: JSON.stringify({ operations, partialFailure: false, validateOnly }) }, c.s);
}

/* ---------- Reading ---------- */

export type Range = "LAST_7_DAYS" | "LAST_30_DAYS" | "LAST_90_DAYS" | "THIS_MONTH" | "LAST_MONTH";
export const RANGES: Range[] = ["LAST_7_DAYS", "LAST_30_DAYS", "LAST_90_DAYS", "THIS_MONTH", "LAST_MONTH"];
const range = (r?: string): Range => (RANGES.includes(r as Range) ? (r as Range) : "LAST_30_DAYS");
const num = (v: unknown) => Number(v ?? 0) || 0;
const money = (micros: unknown) => num(micros) / 1_000_000;
const METRICS = "metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions, metrics.conversions_value, metrics.ctr, metrics.average_cpc";

type Metrics = { costMicros?: string; clicks?: string; impressions?: string; conversions?: number; conversionsValue?: number; ctr?: number; averageCpc?: string };
export type Stats = { cost: number; clicks: number; impressions: number; conversions: number; ctr: number; cpc: number; costPerConversion: number | null };
const stats = (m: Metrics = {}): Stats => {
  const cost = money(m.costMicros);
  const conversions = num(m.conversions);
  return { cost, clicks: num(m.clicks), impressions: num(m.impressions), conversions, ctr: num(m.ctr), cpc: money(m.averageCpc), costPerConversion: conversions ? cost / conversions : null };
};
const idFrom = (resourceName: string) => resourceName.split("/").pop()!.split("~").pop()!;

export async function accountInfo() {
  const [row] = await adsQuery<{ customer: { id: string; descriptiveName?: string; currencyCode: string; timeZone: string; testAccount?: boolean } }>(
    "SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone, customer.test_account FROM customer LIMIT 1",
  );
  return row?.customer ?? null;
}

/** The Ads accounts the connected Google account can reach, for choosing one in Workspace → Google. */
export async function accessibleCustomers() {
  const s = await getGoogleSettings();
  if (!s.adsDeveloperToken) throw new GoogleNotConnected("Add the Google Ads developer token first.");
  const data = await googleFetch<{ resourceNames?: string[] }>(SCOPE, `https://googleads.googleapis.com/${s.adsApiVersion}/customers:listAccessibleCustomers`, { headers: { "developer-token": s.adsDeveloperToken } }, s);
  return (data.resourceNames ?? []).map(idFrom);
}

export type Campaign = { id: string; resourceName: string; name: string; status: string; servingStatus: string; channel: string; bidding: string; budgetResource: string | null; budgetDaily: number; stats: Stats };

export async function listCampaigns(r?: string): Promise<Campaign[]> {
  const rows = await adsQuery<{
    campaign: { resourceName: string; id: string; name: string; status: string; servingStatus: string; advertisingChannelType: string; biddingStrategyType: string };
    campaignBudget?: { resourceName: string; amountMicros?: string };
    metrics?: Metrics;
  }>(
    `SELECT campaign.id, campaign.name, campaign.status, campaign.serving_status, campaign.advertising_channel_type, campaign.bidding_strategy_type,
       campaign_budget.resource_name, campaign_budget.amount_micros, ${METRICS}
     FROM campaign WHERE campaign.status != 'REMOVED' AND segments.date DURING ${range(r)} ORDER BY metrics.cost_micros DESC`,
  );
  // Campaigns with no traffic in the range have no metric rows; fetch them too so nothing disappears from the list.
  const quiet = await adsQuery<{ campaign: { resourceName: string; id: string; name: string; status: string; servingStatus: string; advertisingChannelType: string; biddingStrategyType: string }; campaignBudget?: { resourceName: string; amountMicros?: string } }>(
    "SELECT campaign.id, campaign.name, campaign.status, campaign.serving_status, campaign.advertising_channel_type, campaign.bidding_strategy_type, campaign_budget.resource_name, campaign_budget.amount_micros FROM campaign WHERE campaign.status != 'REMOVED'",
  );
  const seen = new Set(rows.map((x) => x.campaign.id));
  return [...rows, ...quiet.filter((x) => !seen.has(x.campaign.id))].map((x) => ({
    id: x.campaign.id,
    resourceName: x.campaign.resourceName,
    name: x.campaign.name,
    status: x.campaign.status,
    servingStatus: x.campaign.servingStatus,
    channel: x.campaign.advertisingChannelType,
    bidding: x.campaign.biddingStrategyType,
    budgetResource: x.campaignBudget?.resourceName ?? null,
    budgetDaily: money(x.campaignBudget?.amountMicros),
    stats: stats((x as { metrics?: Metrics }).metrics),
  }));
}

export async function listAdGroups(campaignId: string, r?: string) {
  const rows = await adsQuery<{ adGroup: { resourceName: string; id: string; name: string; status: string; cpcBidMicros?: string }; metrics?: Metrics }>(
    `SELECT ad_group.id, ad_group.name, ad_group.status, ad_group.cpc_bid_micros, ${METRICS} FROM ad_group
     WHERE campaign.id = ${Number(campaignId)} AND ad_group.status != 'REMOVED' AND segments.date DURING ${range(r)}`,
  );
  return rows.map((x) => ({ id: x.adGroup.id, resourceName: x.adGroup.resourceName, name: x.adGroup.name, status: x.adGroup.status, cpcBid: money(x.adGroup.cpcBidMicros), stats: stats(x.metrics) }));
}

export async function listAds(campaignId: string, r?: string) {
  const rows = await adsQuery<{
    adGroup: { id: string; name: string };
    adGroupAd: { resourceName: string; status: string; policySummary?: { approvalStatus?: string }; ad: { id: string; finalUrls?: string[]; responsiveSearchAd?: { headlines?: { text: string }[]; descriptions?: { text: string }[] } } };
    metrics?: Metrics;
  }>(
    `SELECT ad_group.id, ad_group.name, ad_group_ad.status, ad_group_ad.policy_summary.approval_status, ad_group_ad.ad.id, ad_group_ad.ad.final_urls,
       ad_group_ad.ad.responsive_search_ad.headlines, ad_group_ad.ad.responsive_search_ad.descriptions, ${METRICS}
     FROM ad_group_ad WHERE campaign.id = ${Number(campaignId)} AND ad_group_ad.status != 'REMOVED' AND segments.date DURING ${range(r)}`,
  );
  return rows.map((x) => ({
    resourceName: x.adGroupAd.resourceName,
    id: x.adGroupAd.ad.id,
    adGroup: x.adGroup.name,
    adGroupId: x.adGroup.id,
    status: x.adGroupAd.status,
    approval: x.adGroupAd.policySummary?.approvalStatus ?? "UNKNOWN",
    finalUrl: x.adGroupAd.ad.finalUrls?.[0] ?? "",
    headlines: (x.adGroupAd.ad.responsiveSearchAd?.headlines ?? []).map((h) => h.text),
    descriptions: (x.adGroupAd.ad.responsiveSearchAd?.descriptions ?? []).map((d) => d.text),
    stats: stats(x.metrics),
  }));
}

export async function listKeywords(campaignId: string, r?: string) {
  const rows = await adsQuery<{
    adGroup: { id: string; name: string };
    adGroupCriterion: { resourceName: string; criterionId: string; status: string; keyword: { text: string; matchType: string }; qualityInfo?: { qualityScore?: number } };
    metrics?: Metrics;
  }>(
    `SELECT ad_group.id, ad_group.name, ad_group_criterion.criterion_id, ad_group_criterion.status, ad_group_criterion.keyword.text,
       ad_group_criterion.keyword.match_type, ad_group_criterion.quality_info.quality_score, ${METRICS}
     FROM keyword_view WHERE campaign.id = ${Number(campaignId)} AND ad_group_criterion.status != 'REMOVED' AND segments.date DURING ${range(r)}`,
  );
  return rows.map((x) => ({
    resourceName: x.adGroupCriterion.resourceName,
    adGroup: x.adGroup.name,
    adGroupId: x.adGroup.id,
    text: x.adGroupCriterion.keyword.text,
    matchType: x.adGroupCriterion.keyword.matchType,
    status: x.adGroupCriterion.status,
    qualityScore: x.adGroupCriterion.qualityInfo?.qualityScore ?? null,
    stats: stats(x.metrics),
  }));
}

export async function listSearchTerms(campaignId: string, r?: string) {
  const rows = await adsQuery<{ searchTermView: { searchTerm: string; status: string }; adGroup: { id: string; name: string }; metrics?: Metrics }>(
    `SELECT search_term_view.search_term, search_term_view.status, ad_group.id, ad_group.name, ${METRICS}
     FROM search_term_view WHERE campaign.id = ${Number(campaignId)} AND segments.date DURING ${range(r)} ORDER BY metrics.impressions DESC LIMIT 200`,
  );
  return rows.map((x) => ({ term: x.searchTermView.searchTerm, status: x.searchTermView.status, adGroup: x.adGroup.name, adGroupId: x.adGroup.id, stats: stats(x.metrics) }));
}

export async function listNegatives(campaignId: string) {
  const rows = await adsQuery<{ campaignCriterion: { resourceName: string; keyword?: { text: string; matchType: string } } }>(
    `SELECT campaign_criterion.resource_name, campaign_criterion.keyword.text, campaign_criterion.keyword.match_type FROM campaign_criterion
     WHERE campaign.id = ${Number(campaignId)} AND campaign_criterion.negative = TRUE AND campaign_criterion.type = KEYWORD`,
  );
  return rows.map((x) => ({ resourceName: x.campaignCriterion.resourceName, text: x.campaignCriterion.keyword?.text ?? "", matchType: x.campaignCriterion.keyword?.matchType ?? "" }));
}

/** Daily totals across the account, for the trend chart and the spend alerts. */
export async function dailyTotals(r?: string) {
  const rows = await adsQuery<{ segments: { date: string }; metrics?: Metrics }>(`SELECT segments.date, ${METRICS} FROM customer WHERE segments.date DURING ${range(r)} ORDER BY segments.date`);
  return rows.map((x) => ({ date: x.segments.date, ...stats(x.metrics) }));
}

/* ---------- Changing ---------- */

export type Status = "ENABLED" | "PAUSED";
const statusOf = (s: string): Status => (s === "ENABLED" ? "ENABLED" : "PAUSED");

export const setCampaignStatus = (resourceName: string, status: string) => mutate("campaigns", [{ update: { resourceName, status: statusOf(status) }, updateMask: "status" }]);
export const setAdGroupStatus = (resourceName: string, status: string) => mutate("adGroups", [{ update: { resourceName, status: statusOf(status) }, updateMask: "status" }]);
export const setAdStatus = (resourceName: string, status: string) => mutate("adGroupAds", [{ update: { resourceName, status: statusOf(status) }, updateMask: "status" }]);
export const setKeywordStatus = (resourceName: string, status: string) => mutate("adGroupCriteria", [{ update: { resourceName, status: statusOf(status) }, updateMask: "status" }]);
export const removeKeyword = (resourceName: string) => mutate("adGroupCriteria", [{ remove: resourceName }]);
export const removeNegative = (resourceName: string) => mutate("campaignCriteria", [{ remove: resourceName }]);
export const removeAd = (resourceName: string) => mutate("adGroupAds", [{ remove: resourceName }]);

export async function setDailyBudget(budgetResource: string, amount: number) {
  if (!(amount > 0)) throw new Error("The daily budget must be more than zero.");
  return mutate("campaignBudgets", [{ update: { resourceName: budgetResource, amountMicros: String(Math.round(amount * 1_000_000)) }, updateMask: "amount_micros" }]);
}

export async function setCpcBid(adGroupResource: string, amount: number) {
  return mutate("adGroups", [{ update: { resourceName: adGroupResource, cpcBidMicros: String(Math.round(amount * 1_000_000)) }, updateMask: "cpc_bid_micros" }]);
}

export type MatchType = "EXACT" | "PHRASE" | "BROAD";
const match = (m: string): MatchType => (m === "EXACT" || m === "BROAD" ? m : "PHRASE");

export async function addKeywords(adGroupId: string, keywords: { text: string; matchType?: string }[]) {
  const c = await ctx();
  const ops = keywords
    .map((k) => ({ text: k.text.trim().toLowerCase().slice(0, 80), matchType: match(k.matchType ?? "PHRASE") }))
    .filter((k) => k.text)
    .map((k) => ({ create: { adGroup: `customers/${c.cid}/adGroups/${Number(adGroupId)}`, status: "ENABLED", keyword: k } }));
  if (!ops.length) throw new Error("Add at least one keyword.");
  return mutate("adGroupCriteria", ops);
}

export async function addNegatives(campaignId: string, keywords: { text: string; matchType?: string }[]) {
  const c = await ctx();
  const ops = keywords
    .map((k) => ({ text: k.text.trim().toLowerCase().slice(0, 80), matchType: match(k.matchType ?? "PHRASE") }))
    .filter((k) => k.text)
    .map((k) => ({ create: { campaign: `customers/${c.cid}/campaigns/${Number(campaignId)}`, negative: true, keyword: k } }));
  if (!ops.length) throw new Error("Add at least one negative keyword.");
  return mutate("campaignCriteria", ops);
}

export type AdCopy = { headlines: string[]; descriptions: string[]; finalUrl: string; path1?: string; path2?: string };

export function checkAdCopy(copy: AdCopy) {
  const headlines = copy.headlines.map((h) => h.trim()).filter(Boolean);
  const descriptions = copy.descriptions.map((d) => d.trim()).filter(Boolean);
  const problems: string[] = [];
  if (headlines.length < 3) problems.push("A responsive search ad needs at least 3 headlines.");
  if (headlines.length > 15) problems.push("Up to 15 headlines.");
  if (descriptions.length < 2) problems.push("It needs at least 2 descriptions.");
  if (descriptions.length > 4) problems.push("Up to 4 descriptions.");
  headlines.forEach((h) => h.length > 30 && problems.push(`Headline “${h}” is ${h.length} characters; the limit is 30.`));
  descriptions.forEach((d) => d.length > 90 && problems.push(`Description “${d.slice(0, 40)}…” is ${d.length} characters; the limit is 90.`));
  if (new Set(headlines.map((h) => h.toLowerCase())).size !== headlines.length) problems.push("Headlines must all be different.");
  if (!/^https:\/\//.test(copy.finalUrl)) problems.push("The landing page must be an https:// link.");
  if ((copy.path1?.length ?? 0) > 15 || (copy.path2?.length ?? 0) > 15) problems.push("Display paths are up to 15 characters each.");
  return { headlines, descriptions, problems };
}

const rsa = (copy: AdCopy) => {
  const { headlines, descriptions, problems } = checkAdCopy(copy);
  if (problems.length) throw new Error(problems.join(" "));
  return {
    finalUrls: [copy.finalUrl],
    responsiveSearchAd: {
      headlines: headlines.map((text) => ({ text })),
      descriptions: descriptions.map((text) => ({ text })),
      ...(copy.path1 ? { path1: copy.path1 } : {}),
      ...(copy.path2 ? { path2: copy.path2 } : {}),
    },
  };
};

/** A new responsive search ad in an existing ad group. */
export async function createAd(adGroupId: string, copy: AdCopy, status: Status = "PAUSED") {
  const c = await ctx();
  return mutate("adGroupAds", [{ create: { adGroup: `customers/${c.cid}/adGroups/${Number(adGroupId)}`, status, ad: rsa(copy) } }]);
}

/**
 * A complete Search campaign in one atomic request: budget, campaign (Kenya, English, Google Search only), one ad group,
 * its keywords and a responsive search ad. It starts paused unless `status` is ENABLED.
 */
export async function createSearchCampaign(input: {
  name: string;
  dailyBudget: number;
  status?: Status;
  bidding?: "MAXIMIZE_CONVERSIONS" | "MAXIMIZE_CLICKS" | "MANUAL_CPC";
  cpcBid?: number;
  adGroupName: string;
  keywords: { text: string; matchType?: string }[];
  negatives?: string[];
  ad: AdCopy;
  locations?: string[];
}) {
  const c = await ctx();
  if (!input.name.trim()) throw new Error("Name the campaign.");
  if (!(input.dailyBudget > 0)) throw new Error("Set a daily budget.");
  const rn = (type: string, id: number) => `customers/${c.cid}/${type}/${id}`;
  const budget = rn("campaignBudgets", -1);
  const campaign = rn("campaigns", -2);
  const adGroup = rn("adGroups", -3);
  const bidding =
    input.bidding === "MANUAL_CPC" ? { manualCpc: { enhancedCpcEnabled: false } } : input.bidding === "MAXIMIZE_CLICKS" ? { targetSpend: {} } : { maximizeConversions: {} };
  const keywords = input.keywords.map((k) => ({ text: k.text.trim().toLowerCase().slice(0, 80), matchType: match(k.matchType ?? "PHRASE") })).filter((k) => k.text);
  if (!keywords.length) throw new Error("Add at least one keyword.");
  const mutateOperations = [
    { campaignBudgetOperation: { create: { resourceName: budget, name: `${input.name} budget ${Date.now()}`, amountMicros: String(Math.round(input.dailyBudget * 1_000_000)), deliveryMethod: "STANDARD", explicitlyShared: false } } },
    {
      campaignOperation: {
        create: {
          resourceName: campaign,
          name: input.name.trim(),
          status: input.status ?? "PAUSED",
          advertisingChannelType: "SEARCH",
          campaignBudget: budget,
          networkSettings: { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false, targetPartnerSearchNetwork: false },
          geoTargetTypeSetting: { positiveGeoTargetType: "PRESENCE_OR_INTEREST", negativeGeoTargetType: "PRESENCE" },
          containsEuPoliticalAdvertising: "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING",
          ...bidding,
        },
      },
    },
    ...(input.locations?.length ? input.locations : [KENYA_GEO]).map((geo) => ({ campaignCriterionOperation: { create: { campaign, location: { geoTargetConstant: geo } } } })),
    { campaignCriterionOperation: { create: { campaign, language: { languageConstant: ENGLISH } } } },
    ...(input.negatives ?? []).filter(Boolean).map((text) => ({ campaignCriterionOperation: { create: { campaign, negative: true, keyword: { text: text.toLowerCase(), matchType: "PHRASE" } } } })),
    {
      adGroupOperation: {
        create: {
          resourceName: adGroup,
          campaign,
          name: input.adGroupName.trim() || input.name.trim(),
          status: "ENABLED",
          type: "SEARCH_STANDARD",
          ...(input.bidding === "MANUAL_CPC" && input.cpcBid ? { cpcBidMicros: String(Math.round(input.cpcBid * 1_000_000)) } : {}),
        },
      },
    },
    ...keywords.map((keyword) => ({ adGroupCriterionOperation: { create: { adGroup, status: "ENABLED", keyword } } })),
    { adGroupAdOperation: { create: { adGroup, status: "ENABLED", ad: rsa(input.ad) } } },
  ];
  return googleFetch<{ mutateOperationResponses?: unknown[] }>(SCOPE, `${c.base}/googleAds:mutate`, { method: "POST", headers: c.headers, body: JSON.stringify({ mutateOperations }) }, c.s);
}
