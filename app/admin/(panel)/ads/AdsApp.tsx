"use client";

import { useCallback, useEffect, useState } from "react";
import { PiArrowLeft, PiArrowsClockwise, PiMinusCircle, PiPause, PiPlay, PiPlus, PiSparkle, PiTrash, PiX } from "react-icons/pi";
import { confirmDialog } from "@/components/admin/Dialogs";
import type { GoogleStatus } from "@/lib/google/settings";
import { Card, DANGER, FIELD, LABEL, LINK, NotConnected, Notice, PageHead, Pill, PRIMARY, SECONDARY, Spark, Stat, Tabs, api, money, n0, pct } from "@/components/admin/google/ui";

type Result<T> = { data?: T; error?: string; notConnected?: boolean };
type Stats = { cost: number; clicks: number; impressions: number; conversions: number; ctr: number; cpc: number; costPerConversion: number | null };
type Campaign = { id: string; resourceName: string; name: string; status: string; servingStatus: string; channel: string; bidding: string; budgetResource: string | null; budgetDaily: number; stats: Stats };
type Account = { id: string; descriptiveName?: string; currencyCode: string; timeZone: string; testAccount?: boolean } | null;
type Overview = { status: GoogleStatus; permissions: { edit: boolean; manage: boolean }; account: Result<Account>; campaigns: Result<Campaign[]>; daily: Result<(Stats & { date: string })[]> };
type AdGroup = { id: string; resourceName: string; name: string; status: string; cpcBid: number; stats: Stats };
type Ad = { resourceName: string; id: string; adGroup: string; adGroupId: string; status: string; approval: string; finalUrl: string; headlines: string[]; descriptions: string[]; stats: Stats };
type Keyword = { resourceName: string; adGroup: string; adGroupId: string; text: string; matchType: string; status: string; qualityScore: number | null; stats: Stats };
type Term = { term: string; status: string; adGroup: string; adGroupId: string; stats: Stats };
type Negative = { resourceName: string; text: string; matchType: string };
type Detail = { adGroups: Result<AdGroup[]>; ads: Result<Ad[]>; keywords: Result<Keyword[]>; searchTerms: Result<Term[]>; negatives: Result<Negative[]> };
type Draft = { name: string; adGroupName: string; dailyBudget: number; ad: { headlines: string[]; descriptions: string[]; finalUrl: string; path1?: string; path2?: string }; keywords: { text: string; matchType: string }[]; negatives: string[] };

const RANGES = [
  ["LAST_7_DAYS", "7 days"],
  ["LAST_30_DAYS", "30 days"],
  ["THIS_MONTH", "This month"],
  ["LAST_MONTH", "Last month"],
  ["LAST_90_DAYS", "90 days"],
] as const;

const statusTone = (s: string) => (s === "ENABLED" ? "good" : s === "PAUSED" ? "warn" : "neutral");
const statusLabel = (s: string) => (s === "ENABLED" ? "On" : s === "PAUSED" ? "Paused" : s.toLowerCase());

export default function AdsApp({ canManageConnection, promote }: { canManageConnection: boolean; promote?: string | null }) {
  const [range, setRange] = useState("LAST_30_DAYS");
  const [data, setData] = useState<Overview | null>(null);
  const [open, setOpen] = useState<Campaign | null>(null);
  // A quick action elsewhere ("Promote with Google Ads") opens the builder on that listing or insight.
  const [wizard, setWizard] = useState<null | { adGroupId?: string; campaignName?: string; preset?: string }>(promote ? { preset: promote } : null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<Overview>(`/api/admin/ads?view=overview&range=${range}`));
    } catch (error) {
      setNotice({ tone: "error", text: (error as Error).message });
    }
  }, [range]);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const currency = data?.account.data?.currencyCode ?? "KES";
  const perms = data?.permissions ?? { edit: false, manage: false };

  /** Every change goes through here, with a plain confirmation for anything that starts or changes spending. */
  const change = async (label: string, body: Record<string, unknown>, confirmText?: string) => {
    if (confirmText && !(await confirmDialog({ title: confirmText, confirmLabel: "Yes, go ahead" }))) return false;
    setBusy(label);
    setNotice(null);
    try {
      const res = await api<Result<unknown>>("/api/admin/ads", { json: body });
      if (res.error) {
        setNotice({ tone: "error", text: res.error });
        return false;
      }
      setNotice({ tone: "ok", text: "Done. Google Ads may take a minute to show the change everywhere." });
      return true;
    } catch (error) {
      setNotice({ tone: "error", text: (error as Error).message });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const totals = (data?.daily.data ?? []).reduce((a, d) => ({ cost: a.cost + d.cost, clicks: a.clicks + d.clicks, conversions: a.conversions + d.conversions, impressions: a.impressions + d.impressions }), { cost: 0, clicks: 0, conversions: 0, impressions: 0 });

  return (
    <div className="max-w-6xl pb-16">
      <PageHead
        title="Google Ads"
        lead={
          data?.account.data ? (
            <>
              {data.account.data.descriptiveName || "Ads account"} · {data.account.data.id.replace(/(\d{3})(\d{3})(\d{4})/, "$1-$2-$3")} · {currency}
              {data.account.data.testAccount ? " · test account" : ""}
            </>
          ) : (
            "Campaigns, ads, keywords and budgets, with what they bring in."
          )
        }
        actions={
          <>
            <select className={`${FIELD} w-auto`} value={range} onChange={(e) => setRange(e.target.value)} aria-label="Period">
              {RANGES.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <button type="button" className={SECONDARY} onClick={() => void load()}>
              <PiArrowsClockwise size={15} aria-hidden="true" /> Refresh
            </button>
            {perms.edit && (
              <button type="button" className={PRIMARY} onClick={() => setWizard({})}>
                <PiSparkle size={15} aria-hidden="true" /> Promote a listing or insight
              </button>
            )}
          </>
        }
      />
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
      {!perms.manage && data && <Notice>{perms.edit ? "You can add keywords and exclusions, pause keywords, and create ads and campaigns (they start paused). Turning things on, budgets, bids and removing need Manage on Google Ads." : "You can see results. Changes need Edit or Manage on Google Ads."}</Notice>}

      {!data ? (
        <p className="mt-6 text-sm text-white/45">Loading…</p>
      ) : data.campaigns.notConnected || data.account.notConnected ? (
        <NotConnected message={data.campaigns.error || data.account.error || "Google Ads is not connected."} canFix={canManageConnection} />
      ) : data.campaigns.error ? (
        <Notice tone="error">{data.campaigns.error}</Notice>
      ) : open ? (
        <CampaignDetail campaign={open} range={range} currency={currency} perms={perms} busy={busy} change={change} onBack={() => { setOpen(null); void load(); }} onNewAd={(adGroupId) => setWizard({ adGroupId, campaignName: open.name })} />
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Spend" value={money(totals.cost, currency)} />
            <Stat label="Clicks" value={n0(totals.clicks)} hint={totals.impressions ? `${pct(totals.clicks / totals.impressions)} of ${n0(totals.impressions)} shown` : undefined} />
            <Stat label="Leads (conversions)" value={n0(totals.conversions)} />
            <Stat label="Cost per lead" value={totals.conversions ? money(totals.cost / totals.conversions, currency) : "–"} />
          </div>
          <Card title="Spend per day">
            <Spark label="Spend per day" points={(data.daily.data ?? []).map((d) => ({ x: d.date, y: d.cost }))} />
          </Card>
          <Card title="Campaigns">
            {(data.campaigns.data ?? []).length === 0 ? (
              <p className="text-sm text-white/50">No campaigns yet. {perms.edit ? "Create one from a listing." : ""}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-[0.12em] text-white/40">
                      <th className="py-2">Campaign</th>
                      <th className="py-2">Status</th>
                      <th className="py-2 text-right">Daily budget</th>
                      <th className="py-2 text-right">Spend</th>
                      <th className="py-2 text-right">Clicks</th>
                      <th className="py-2 text-right">Leads</th>
                      <th className="py-2 text-right">Per lead</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.07]">
                    {(data.campaigns.data ?? []).map((c) => (
                      <tr key={c.id}>
                        <td className="py-2 pr-2">
                          <button type="button" className="text-left hover:underline" onClick={() => setOpen(c)}>
                            {c.name}
                          </button>
                          <p className="text-[10px] uppercase tracking-[0.1em] text-white/40">{c.channel.toLowerCase()} · {c.bidding.replace(/_/g, " ").toLowerCase()}</p>
                        </td>
                        <td className="py-2">
                          <div className="flex items-center gap-2">
                            <Pill tone={statusTone(c.status)}>{statusLabel(c.status)}</Pill>
                            {perms.manage && (
                              <button
                                type="button"
                                className="text-white/55 hover:text-white"
                                disabled={busy !== null}
                                aria-label={c.status === "ENABLED" ? `Pause ${c.name}` : `Turn on ${c.name}`}
                                onClick={() => void change(`c${c.id}`, { action: "setCampaignStatus", resourceName: c.resourceName, status: c.status === "ENABLED" ? "PAUSED" : "ENABLED" }, c.status === "ENABLED" ? undefined : `Turn on “${c.name}”? It will start spending up to ${money(c.budgetDaily, currency)} a day.`).then((ok) => { if (ok) void load(); })}
                              >
                                {c.status === "ENABLED" ? <PiPause size={16} /> : <PiPlay size={16} />}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-2 text-right">
                          {perms.manage && c.budgetResource ? <BudgetEditor value={c.budgetDaily} currency={currency} onSave={(amount) => change(`b${c.id}`, { action: "setBudget", resourceName: c.budgetResource, amount }, `Change the daily budget of “${c.name}” to ${money(amount, currency)}?`).then((ok) => { if (ok) void load(); return ok; })} /> : money(c.budgetDaily, currency)}
                        </td>
                        <td className="py-2 text-right tabular-nums">{money(c.stats.cost, currency)}</td>
                        <td className="py-2 text-right tabular-nums">{n0(c.stats.clicks)}</td>
                        <td className="py-2 text-right tabular-nums">{n0(c.stats.conversions)}</td>
                        <td className="py-2 text-right tabular-nums">{c.stats.costPerConversion ? money(c.stats.costPerConversion, currency) : "–"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {wizard && (
        <ListingWizard
          adGroupId={wizard.adGroupId}
          campaignName={wizard.campaignName}
          preset={wizard.preset}
          canLaunch={perms.manage}
          currency={currency}
          onClose={() => setWizard(null)}
          onCreate={async (body) => {
            const ok = await change("create", body, body.action === "createCampaign" && (body.campaign as { status?: string }).status === "ENABLED" ? "Launch this campaign now? It starts spending straight away." : undefined);
            if (ok) {
              setWizard(null);
              void load();
            }
          }}
        />
      )}
    </div>
  );
}

function BudgetEditor({ value, currency, onSave }: { value: number; currency: string; onSave: (amount: number) => Promise<boolean> }) {
  const [edit, setEdit] = useState(false);
  const [amount, setAmount] = useState(String(value));
  if (!edit)
    return (
      <button type="button" className="tabular-nums hover:underline" onClick={() => { setAmount(String(value)); setEdit(true); }} aria-label="Change daily budget">
        {money(value, currency)}
      </button>
    );
  return (
    <span className="inline-flex items-center gap-1">
      <input className={`${FIELD} w-28 text-right`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Daily budget" autoFocus />
      <button type="button" className={SECONDARY} onClick={() => void onSave(Number(amount)).then((ok) => ok && setEdit(false))}>
        Save
      </button>
      <button type="button" aria-label="Cancel" onClick={() => setEdit(false)}>
        <PiX size={16} />
      </button>
    </span>
  );
}

type Change = (label: string, body: Record<string, unknown>, confirmText?: string) => Promise<boolean>;

function CampaignDetail({ campaign, range, currency, perms, busy, change, onBack, onNewAd }: { campaign: Campaign; range: string; currency: string; perms: { edit: boolean; manage: boolean }; busy: string | null; change: Change; onBack: () => void; onNewAd: (adGroupId: string) => void }) {
  const [tab, setTab] = useState<"ads" | "keywords" | "terms" | "negatives" | "groups">("ads");
  const [d, setD] = useState<Detail | null>(null);
  const [newKeywords, setNewKeywords] = useState({ adGroupId: "", text: "", matchType: "PHRASE" });
  const [newNegatives, setNewNegatives] = useState("");
  const load = useCallback(async () => setD(await api<Detail>(`/api/admin/ads?view=campaign&id=${campaign.id}&range=${range}`)), [campaign.id, range]);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);
  const groups = d?.adGroups.data ?? [];
  const refresh = (ok: boolean) => ok && void load();
  const lines = (s: string) => s.split(/\n|,/).map((x) => x.trim()).filter(Boolean);

  return (
    <>
      <button type="button" className={`${SECONDARY} mt-4`} onClick={onBack}>
        <PiArrowLeft size={15} aria-hidden="true" /> All campaigns
      </button>
      <Card title={campaign.name} aside={<Pill tone={statusTone(campaign.status)}>{statusLabel(campaign.status)}</Pill>}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Spend" value={money(campaign.stats.cost, currency)} />
          <Stat label="Clicks" value={n0(campaign.stats.clicks)} hint={`Avg ${money(campaign.stats.cpc, currency)} a click`} />
          <Stat label="Leads" value={n0(campaign.stats.conversions)} />
          <Stat label="Daily budget" value={money(campaign.budgetDaily, currency)} />
        </div>
      </Card>
      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          { id: "ads", label: "Ads" },
          { id: "keywords", label: "Keywords" },
          { id: "terms", label: "Search terms" },
          { id: "negatives", label: "Excluded" },
          { id: "groups", label: "Ad groups" },
        ]}
      />
      {!d ? (
        <p className="mt-6 text-sm text-white/45">Loading…</p>
      ) : (
        <>
          {tab === "ads" && (
            <Card title="Ads" aside={perms.edit && groups[0] ? <button type="button" className={SECONDARY} onClick={() => onNewAd(groups[0].id)}><PiPlus size={14} aria-hidden="true" /> New ad from a listing</button> : null}>
              {d.ads.error && <Notice tone="error">{d.ads.error}</Notice>}
              <ul className="divide-y divide-white/[0.07]">
                {(d.ads.data ?? []).map((ad) => (
                  <li key={ad.resourceName} className="grid gap-2 py-3 sm:grid-cols-[1fr_auto]">
                    <div className="min-w-0">
                      <p className="text-[#cea8aa]">{ad.headlines.slice(0, 3).join(" | ")}</p>
                      <p className="truncate text-xs text-[#9fe0b8]/80">{ad.finalUrl}</p>
                      <p className="text-xs text-white/60">{ad.descriptions[0]}</p>
                      <p className="mt-1 flex flex-wrap gap-2 text-[11px] text-white/45">
                        <Pill tone={statusTone(ad.status)}>{statusLabel(ad.status)}</Pill>
                        <Pill tone={ad.approval === "APPROVED" ? "good" : ad.approval === "DISAPPROVED" ? "bad" : "warn"}>{ad.approval.toLowerCase().replace(/_/g, " ")}</Pill>
                        {ad.adGroup} · {n0(ad.stats.clicks)} clicks · {n0(ad.stats.conversions)} leads · {money(ad.stats.cost, currency)}
                      </p>
                    </div>
                    {perms.manage && (
                      <div className="flex gap-2">
                        <button type="button" className={SECONDARY} disabled={busy !== null} onClick={() => void change("ad", { action: "setAdStatus", resourceName: ad.resourceName, status: ad.status === "ENABLED" ? "PAUSED" : "ENABLED" }).then(refresh)}>
                          {ad.status === "ENABLED" ? "Pause" : "Turn on"}
                        </button>
                        <button type="button" className={DANGER} aria-label="Remove ad" disabled={busy !== null} onClick={() => void change("adrm", { action: "removeAd", resourceName: ad.resourceName }, "Remove this ad? This cannot be undone.").then(refresh)}>
                          <PiTrash size={14} />
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {tab === "keywords" && (
            <Card title="Keywords">
              {perms.edit && groups.length > 0 && (
                <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
                  <label className="grid gap-1">
                    <span className={LABEL}>Add keywords (one per line)</span>
                    <textarea className={`${FIELD} min-h-20 py-2`} value={newKeywords.text} onChange={(e) => setNewKeywords((k) => ({ ...k, text: e.target.value }))} placeholder={"3 bedroom apartment westlands\nvillas for sale in karen"} />
                  </label>
                  <select className={FIELD} aria-label="Ad group" value={newKeywords.adGroupId || groups[0].id} onChange={(e) => setNewKeywords((k) => ({ ...k, adGroupId: e.target.value }))}>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                  <select className={FIELD} aria-label="Match type" value={newKeywords.matchType} onChange={(e) => setNewKeywords((k) => ({ ...k, matchType: e.target.value }))}>
                    <option value="PHRASE">Phrase</option>
                    <option value="EXACT">Exact</option>
                    <option value="BROAD">Broad</option>
                  </select>
                  <button type="button" className={PRIMARY} disabled={busy !== null || !newKeywords.text.trim()} onClick={() => void change("kw", { action: "addKeywords", adGroupId: newKeywords.adGroupId || groups[0].id, keywords: lines(newKeywords.text).map((text) => ({ text, matchType: newKeywords.matchType })) }).then((ok) => { if (ok) { setNewKeywords((k) => ({ ...k, text: "" })); void load(); } })}>
                    Add
                  </button>
                </div>
              )}
              {d.keywords.error && <Notice tone="error">{d.keywords.error}</Notice>}
              <Rows
                head={["Keyword", "Match", "Quality", "Clicks", "Leads", "Spend", ""]}
                rows={(d.keywords.data ?? []).map((k) => [
                  <span key="t" className={k.status === "PAUSED" ? "text-white/40" : ""}>{k.text}</span>,
                  k.matchType.toLowerCase(),
                  k.qualityScore ?? "–",
                  n0(k.stats.clicks),
                  n0(k.stats.conversions),
                  money(k.stats.cost, currency),
                  perms.edit ? (
                    <span key="a" className="flex justify-end gap-2">
                      {(k.status === "ENABLED" || perms.manage) && (
                        <button type="button" className={LINK} disabled={busy !== null} onClick={() => void change("kws", { action: "setKeywordStatus", resourceName: k.resourceName, status: k.status === "ENABLED" ? "PAUSED" : "ENABLED" }).then(refresh)}>{k.status === "ENABLED" ? "Pause" : "Resume"}</button>
                      )}
                      {perms.manage && (
                        <button type="button" className="text-[#f0a08a] disabled:opacity-40" disabled={busy !== null} aria-label={`Remove ${k.text}`} onClick={() => void change("kwr", { action: "removeKeyword", resourceName: k.resourceName }, `Remove the keyword “${k.text}”?`).then(refresh)}><PiTrash size={14} /></button>
                      )}
                    </span>
                  ) : null,
                ])}
              />
            </Card>
          )}

          {tab === "terms" && (
            <Card title="What people actually searched">
              <p className="mb-3 text-xs text-white/50">Add good searches as keywords; exclude ones that waste money (for example “rent”, “jobs”, or the wrong neighbourhood).</p>
              {d.searchTerms.error && <Notice tone="error">{d.searchTerms.error}</Notice>}
              <Rows
                head={["Search", "Clicks", "Leads", "Spend", ""]}
                rows={(d.searchTerms.data ?? []).map((t) => [
                  t.term,
                  n0(t.stats.clicks),
                  n0(t.stats.conversions),
                  money(t.stats.cost, currency),
                  perms.edit ? (
                    <span key="a" className="flex justify-end gap-3">
                      <button type="button" className={`inline-flex items-center gap-1 ${LINK}`} disabled={busy !== null} onClick={() => void change("tk", { action: "addKeywords", adGroupId: t.adGroupId, keywords: [{ text: t.term, matchType: "EXACT" }] }).then(refresh)}><PiPlus size={12} aria-hidden="true" /> Keyword</button>
                      <button type="button" className={`inline-flex items-center gap-1 ${LINK}`} disabled={busy !== null} onClick={() => void change("tn", { action: "addNegatives", campaignId: campaign.id, keywords: [{ text: t.term, matchType: "EXACT" }] }).then(refresh)}><PiMinusCircle size={12} aria-hidden="true" /> Exclude</button>
                    </span>
                  ) : null,
                ])}
              />
            </Card>
          )}

          {tab === "negatives" && (
            <Card title="Excluded searches">
              {perms.edit && (
                <div className="mb-4 flex flex-wrap items-end gap-2">
                  <label className="grid flex-1 gap-1">
                    <span className={LABEL}>Exclude (one per line)</span>
                    <textarea className={`${FIELD} min-h-16 py-2`} value={newNegatives} onChange={(e) => setNewNegatives(e.target.value)} placeholder={"rent\njobs\nbedsitter"} />
                  </label>
                  <button type="button" className={PRIMARY} disabled={busy !== null || !newNegatives.trim()} onClick={() => void change("neg", { action: "addNegatives", campaignId: campaign.id, keywords: lines(newNegatives).map((text) => ({ text })) }).then((ok) => { if (ok) { setNewNegatives(""); void load(); } })}>
                    Exclude
                  </button>
                </div>
              )}
              <ul className="flex flex-wrap gap-2">
                {(d.negatives.data ?? []).map((n) => (
                  <li key={n.resourceName} className="inline-flex items-center gap-2 border border-white/15 px-2 py-1 text-sm">
                    {n.text} <span className="text-[10px] text-white/40">{n.matchType.toLowerCase()}</span>
                    {perms.manage && (
                      <button type="button" aria-label={`Stop excluding ${n.text}`} disabled={busy !== null} onClick={() => void change("negr", { action: "removeNegative", resourceName: n.resourceName }).then(refresh)}>
                        <PiX size={12} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {tab === "groups" && (
            <Card title="Ad groups">
              <Rows
                head={["Ad group", "Status", "Max cost a click", "Clicks", "Leads", "Spend", ""]}
                rows={groups.map((g) => [
                  g.name,
                  <Pill key="s" tone={statusTone(g.status)}>{statusLabel(g.status)}</Pill>,
                  perms.manage ? <BudgetEditor key="b" value={g.cpcBid} currency={currency} onSave={(amount) => change("bid", { action: "setCpcBid", resourceName: g.resourceName, amount }, `Set the maximum cost a click for “${g.name}” to ${money(amount, currency)}?`).then((ok) => { if (ok) void load(); return ok; })} /> : g.cpcBid ? money(g.cpcBid, currency) : "Automatic",
                  n0(g.stats.clicks),
                  n0(g.stats.conversions),
                  money(g.stats.cost, currency),
                  perms.manage ? (
                    <button key="a" type="button" className={LINK} disabled={busy !== null} onClick={() => void change("g", { action: "setAdGroupStatus", resourceName: g.resourceName, status: g.status === "ENABLED" ? "PAUSED" : "ENABLED" }).then(refresh)}>
                      {g.status === "ENABLED" ? "Pause" : "Turn on"}
                    </button>
                  ) : null,
                ])}
              />
            </Card>
          )}
        </>
      )}
    </>
  );
}

function Rows({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  if (!rows.length) return <p className="text-sm text-white/45">Nothing here for this period.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="text-left text-[10px] uppercase tracking-[0.12em] text-white/40">
            {head.map((h, i) => (
              <th key={i} className={`py-2 ${i ? "text-right" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.07]">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, k) => (
                <td key={k} className={`py-2 ${k ? "text-right tabular-nums" : "max-w-[280px] truncate"}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Builds a campaign (or, inside an ad group, one ad) from a listing: a full draft to edit, checked against Google's limits. */
function ListingWizard({ adGroupId, campaignName, preset, canLaunch, currency, onClose, onCreate }: { adGroupId?: string; campaignName?: string; preset?: string; canLaunch: boolean; currency: string; onClose: () => void; onCreate: (body: Record<string, unknown>) => Promise<void> }) {
  const [listings, setListings] = useState<{ id: string; slug: string; title: string; area: string; status: string | null; priced: boolean }[] | null>(null);
  const [posts, setPosts] = useState<{ id: string; slug: string; title: string }[]>([]);
  // "listing:<slug>" or "post:<slug>".
  const [slug, setSlug] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [launch, setLaunch] = useState(false);
  const [bidding, setBidding] = useState("MAXIMIZE_CONVERSIONS");
  const [error, setError] = useState("");

  useEffect(() => {
    void api<{ listings: NonNullable<typeof listings>; posts?: typeof posts }>("/api/admin/ads?view=listings").then(
      (d) => {
        setListings(d.listings);
        setPosts(d.posts ?? []);
        // preset is "property:<id>" or "post:<id>" from a quick action.
        const [kind, id] = (preset ?? "").split(":");
        const hit = kind === "property" ? d.listings.find((l) => l.id === id) : kind === "post" ? (d.posts ?? []).find((p) => p.id === id) : null;
        if (hit) setSlug(`${kind === "post" ? "post" : "listing"}:${hit.slug}`);
      },
      (e) => {
        setListings([]);
        setError((e as Error).message);
      },
    );
  }, [preset]);
  useEffect(() => {
    if (!slug) return;
    const timer = setTimeout(() => {
      setError("");
      setDraft(null);
      void api<{ draft: Draft }>(`/api/admin/ads?view=draft&${slug.startsWith("post:") ? "post" : "listing"}=${encodeURIComponent(slug.slice(slug.indexOf(":") + 1))}`).then((d) => setDraft(d.draft), (e) => setError((e as Error).message));
    }, 0);
    return () => clearTimeout(timer);
  }, [slug]);

  const setHeadline = (i: number, v: string) => setDraft((d) => d && { ...d, ad: { ...d.ad, headlines: d.ad.headlines.map((h, k) => (k === i ? v : h)) } });
  const setDescription = (i: number, v: string) => setDraft((d) => d && { ...d, ad: { ...d.ad, descriptions: d.ad.descriptions.map((h, k) => (k === i ? v : h)) } });
  const problems = draft
    ? [
        ...draft.ad.headlines.filter((h) => h.length > 30).map((h) => `Headline “${h}” is over 30 characters.`),
        ...draft.ad.descriptions.filter((h) => h.length > 90).map(() => "A description is over 90 characters."),
        ...(draft.ad.headlines.filter(Boolean).length < 3 ? ["At least 3 headlines."] : []),
        ...(draft.ad.descriptions.filter(Boolean).length < 2 ? ["At least 2 descriptions."] : []),
      ]
    : [];

  const submit = () => {
    if (!draft) return;
    const ad = { ...draft.ad, headlines: draft.ad.headlines.filter(Boolean), descriptions: draft.ad.descriptions.filter(Boolean) };
    if (adGroupId) void onCreate({ action: "createAd", adGroupId, ad, status: launch ? "ENABLED" : "PAUSED" });
    else
      void onCreate({
        action: "createCampaign",
        campaign: { name: draft.name, dailyBudget: Number(draft.dailyBudget), status: launch ? "ENABLED" : "PAUSED", bidding, adGroupName: draft.adGroupName, keywords: draft.keywords, negatives: draft.negatives, ad },
      });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-end bg-black/60" role="dialog" aria-modal="true" aria-label={adGroupId ? "New ad" : "Promote a listing or insight"}>
      <div className="h-full w-full max-w-2xl overflow-y-auto border-l border-white/10 bg-[#1c1714] p-5 pt-[calc(1.25rem+env(safe-area-inset-top))] sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-2xl">{adGroupId ? "New ad" : "Promote a listing or insight"}</h2>
            {campaignName && <p className="text-sm text-white/50">In {campaignName}</p>}
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="p-2">
            <PiX size={20} />
          </button>
        </div>
        <label className="mt-4 grid gap-1">
          <span className={LABEL}>What to promote</span>
          <select className={FIELD} value={slug} onChange={(e) => setSlug(e.target.value)} disabled={!listings}>
            <option value="">{listings ? "Choose a listing or insight…" : "Loading…"}</option>
            <optgroup label="Listings">
              {(listings ?? []).map((l) => (
                <option key={l.slug} value={`listing:${l.slug}`}>
                  {[l.title, l.area, l.status, l.priced ? null : "price on request"].filter(Boolean).join(" · ")}
                </option>
              ))}
            </optgroup>
            {posts.length > 0 && (
              <optgroup label="Insights">
                {posts.map((p) => (
                  <option key={p.slug} value={`post:${p.slug}`}>
                    {p.title}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        {error && <Notice tone="error">{error}</Notice>}
        {draft && (
          <div className="mt-4 grid gap-4">
            {!adGroupId && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 sm:col-span-2">
                  <span className={LABEL}>Campaign name</span>
                  <input className={FIELD} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                </label>
                <label className="grid gap-1">
                  <span className={LABEL}>Daily budget ({currency})</span>
                  <input className={FIELD} inputMode="decimal" value={draft.dailyBudget} onChange={(e) => setDraft({ ...draft, dailyBudget: Number(e.target.value) || 0 })} />
                </label>
                <label className="grid gap-1">
                  <span className={LABEL}>Bidding</span>
                  <select className={FIELD} value={bidding} onChange={(e) => setBidding(e.target.value)}>
                    <option value="MAXIMIZE_CONVERSIONS">Most leads for the budget</option>
                    <option value="MAXIMIZE_CLICKS">Most clicks for the budget</option>
                    <option value="MANUAL_CPC">Manual cost per click</option>
                  </select>
                </label>
              </div>
            )}
            <fieldset className="grid gap-2">
              <legend className={LABEL}>Headlines (up to 15, 30 characters each)</legend>
              {[...draft.ad.headlines, ...Array(Math.max(0, 15 - draft.ad.headlines.length)).fill("")].slice(0, 15).map((h: string, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input className={FIELD} value={h} maxLength={40} onChange={(e) => (i < draft.ad.headlines.length ? setHeadline(i, e.target.value) : setDraft({ ...draft, ad: { ...draft.ad, headlines: [...draft.ad.headlines, e.target.value] } }))} aria-label={`Headline ${i + 1}`} />
                  <span className={`w-10 text-right text-xs tabular-nums ${h.length > 30 ? "text-[#f0a08a]" : "text-white/40"}`}>{h.length}/30</span>
                </div>
              ))}
            </fieldset>
            <fieldset className="grid gap-2">
              <legend className={LABEL}>Descriptions (up to 4, 90 characters each)</legend>
              {[...draft.ad.descriptions, ...Array(Math.max(0, 4 - draft.ad.descriptions.length)).fill("")].slice(0, 4).map((h: string, i) => (
                <div key={i} className="flex items-center gap-2">
                  <textarea className={`${FIELD} min-h-14 py-2`} value={h} onChange={(e) => (i < draft.ad.descriptions.length ? setDescription(i, e.target.value) : setDraft({ ...draft, ad: { ...draft.ad, descriptions: [...draft.ad.descriptions, e.target.value] } }))} aria-label={`Description ${i + 1}`} />
                  <span className={`w-10 text-right text-xs tabular-nums ${h.length > 90 ? "text-[#f0a08a]" : "text-white/40"}`}>{h.length}/90</span>
                </div>
              ))}
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-[1fr_8rem_8rem]">
              <label className="grid gap-1">
                <span className={LABEL}>Landing page</span>
                <input className={FIELD} value={draft.ad.finalUrl} onChange={(e) => setDraft({ ...draft, ad: { ...draft.ad, finalUrl: e.target.value } })} />
              </label>
              <label className="grid gap-1">
                <span className={LABEL}>Path 1</span>
                <input className={FIELD} maxLength={15} value={draft.ad.path1 ?? ""} onChange={(e) => setDraft({ ...draft, ad: { ...draft.ad, path1: e.target.value } })} />
              </label>
              <label className="grid gap-1">
                <span className={LABEL}>Path 2</span>
                <input className={FIELD} maxLength={15} value={draft.ad.path2 ?? ""} onChange={(e) => setDraft({ ...draft, ad: { ...draft.ad, path2: e.target.value } })} />
              </label>
            </div>
            {!adGroupId && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1">
                  <span className={LABEL}>Keywords (phrase match, one per line)</span>
                  <textarea className={`${FIELD} min-h-32 py-2`} value={draft.keywords.map((k) => k.text).join("\n")} onChange={(e) => setDraft({ ...draft, keywords: e.target.value.split("\n").map((text) => ({ text, matchType: "PHRASE" })) })} />
                </label>
                <label className="grid gap-1">
                  <span className={LABEL}>Exclude searches with</span>
                  <textarea className={`${FIELD} min-h-32 py-2`} value={draft.negatives.join("\n")} onChange={(e) => setDraft({ ...draft, negatives: e.target.value.split("\n") })} />
                </label>
              </div>
            )}
            <p className="text-xs text-white/50">Targets people in or interested in Kenya, in English, on Google Search only. The landing page carries tracking tags so leads show up in Leads and Analytics.</p>
            {problems.length > 0 && <Notice tone="warn">{problems.join(" ")}</Notice>}
            <label className={`flex items-center gap-2 text-sm ${canLaunch ? "" : "opacity-50"}`}>
              <input type="checkbox" checked={launch} disabled={!canLaunch} onChange={(e) => setLaunch(e.target.checked)} />
              {adGroupId ? "Turn the ad on straight away" : "Launch straight away (otherwise it is created paused, ready to review)"}
              {!canLaunch && " · needs Manage"}
            </label>
            <div className="flex gap-2">
              <button type="button" className={PRIMARY} disabled={problems.length > 0} onClick={submit}>
                {launch ? (adGroupId ? "Create and turn on" : "Create and launch") : "Create paused"}
              </button>
              <button type="button" className={SECONDARY} onClick={onClose}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
