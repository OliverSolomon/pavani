"use client";

import Link from "next/link";
import { useState } from "react";
import { PiArrowLeft, PiArrowsClockwise, PiCheckCircle, PiCopy, PiUploadSimple, PiWarningCircle } from "react-icons/pi";
import type { GoogleStatus } from "@/lib/google/settings";
import { Card, FIELD, LABEL, Notice, PageHead, Pill, PRIMARY, SECONDARY, api } from "@/components/admin/google/ui";

type Check = { ok: boolean; detail: string };
type TestResult = { account: Check; searchConsole: Check; analytics: Check; ads: Check; sites: string[]; customers: string[] };

export default function GoogleApp({ initial, canManage }: { initial: GoogleStatus; canManage: { search: boolean; ads: boolean } }) {
  const [status, setStatus] = useState(initial);
  const [form, setForm] = useState({
    searchConsoleSite: initial.searchConsoleSite ?? "",
    ga4PropertyId: initial.ga4PropertyId ?? "",
    adsDeveloperToken: "",
    adsCustomerId: initial.adsCustomerId ?? "",
    adsLoginCustomerId: initial.adsLoginCustomerId ?? "",
    adsApiVersion: initial.adsApiVersion,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [test, setTest] = useState<TestResult | null>(null);
  const manageAny = canManage.search || canManage.ads;

  const save = async (fields: Record<string, unknown>, label: string) => {
    setBusy(label);
    setNotice(null);
    try {
      const data = await api<{ status: GoogleStatus }>("/api/admin/google", { method: "PUT", json: fields });
      setStatus(data.status);
      setForm((f) => ({ ...f, adsDeveloperToken: "" }));
      setNotice({ tone: "ok", text: "Saved." });
    } catch (error) {
      setNotice({ tone: "error", text: (error as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const runTest = async () => {
    setBusy("test");
    try {
      setTest(await api<TestResult>("/api/admin/google/test", { json: {} }));
    } catch (error) {
      setNotice({ tone: "error", text: (error as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const copyEmail = async () => {
    if (!status.serviceAccountEmail) return;
    try {
      await navigator.clipboard.writeText(status.serviceAccountEmail);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice({ tone: "error", text: "Copy did not work here. Select the email and copy it by hand." });
    }
  };

  const uploadKey = async (file: File | undefined) => {
    if (!file) return;
    await save({ serviceAccountKey: await file.text() }, "key");
  };

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <div className="max-w-3xl pb-16">
      <Link href="/admin/integrations" className="mb-3 inline-flex min-h-10 items-center gap-1.5 text-sm text-[#e8b4b7] hover:underline"><PiArrowLeft size={14} aria-hidden="true" /> Integrations</Link>
      <PageHead
        title="Google"
        lead="One connection for Search Console, Analytics and Google Ads, through a Google Cloud service account. Nothing needs to be set anywhere else."
        actions={
          <button type="button" className={SECONDARY} onClick={() => void runTest()} disabled={busy === "test"}>
            <PiArrowsClockwise size={15} aria-hidden="true" /> {busy === "test" ? "Testing" : "Test connection"}
          </button>
        }
      />
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
      {!manageAny && <Notice>You can see this connection. Changing it needs Manage on Search or Google Ads.</Notice>}

      {test && (
        <Card title="Connection test">
          <ul className="grid gap-2 text-sm">
            {(
              [
                ["Service account", test.account],
                ["Search Console", test.searchConsole],
                ["Analytics", test.analytics],
                ["Google Ads", test.ads],
              ] as const
            ).map(([label, c]) => (
              <li key={label} className="flex items-start gap-2">
                {c.ok ? <PiCheckCircle className="mt-0.5 shrink-0 text-[#9fe0b8]" size={18} aria-label="Working" /> : <PiWarningCircle className="mt-0.5 shrink-0 text-[#f0a08a]" size={18} aria-label="Not working" />}
                <span>
                  <strong className="font-semibold">{label}:</strong> {c.detail}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* 1. The Google account */}
      <Card title="1 · Service account" aside={status.ready.account ? <Pill tone="good">Connected</Pill> : <Pill tone="warn">Not connected</Pill>}>
        <div className="grid gap-4">
          {status.serviceAccountEmail ? (
            <>
              <div className="border border-white/10 bg-[#1c1714] p-3">
                <p className={LABEL}>Service account email</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <code className="min-w-0 flex-1 select-all break-all text-sm font-semibold text-[#faf8f4]">{status.serviceAccountEmail}</code>
                  <button type="button" className={SECONDARY} onClick={() => void copyEmail()}>
                    <PiCopy size={15} aria-hidden="true" /> {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
              <div className="text-sm leading-relaxed text-white/70">
                <p className="font-semibold text-[#faf8f4]">Give this email access, once:</p>
                <ol className="mt-2 grid list-decimal gap-2 pl-5">
                  <li>
                    <strong className="font-semibold">Search Console:</strong> open search.google.com/search-console, choose the pavanirealtyco.com property, then Settings → Users and permissions → Add user. Paste the email above and choose <strong>Full</strong>.
                  </li>
                  <li>
                    <strong className="font-semibold">Analytics:</strong> open analytics.google.com, then Admin → Property access management → the + button → Add users. Paste the email, untick “Notify new users” and choose the <strong>Viewer</strong> role.
                  </li>
                  <li>
                    <strong className="font-semibold">Google Ads</strong> (only if you use Ads here): Admin → Access and security → the + button. Paste the email and choose <strong>Standard</strong>.
                  </li>
                  <li>Come back and press Test connection.</li>
                </ol>
              </div>
            </>
          ) : (
            <p className="text-sm text-white/55">Upload the JSON key of a Google Cloud service account (Google Cloud → IAM → Service accounts → Keys → Add key → JSON). Its email then appears here, with the steps to give it access.</p>
          )}
          {manageAny && (
            <label className={`${SECONDARY} cursor-pointer justify-self-start`}>
              <PiUploadSimple size={15} aria-hidden="true" /> {busy === "key" ? "Uploading" : status.serviceAccountEmail ? "Replace key" : "Upload key file"}
              <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void uploadKey(e.target.files?.[0])} />
            </label>
          )}
        </div>
      </Card>

      {/* 2. Search Console and Analytics */}
      <Card title="2 · Search Console and Analytics" aside={status.ready.searchConsole ? <Pill tone="good">Ready</Pill> : <Pill tone="warn">Not set</Pill>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1">
            <span className={LABEL}>Search Console property</span>
            {test?.sites.length ? (
              <select className={FIELD} value={form.searchConsoleSite} onChange={set("searchConsoleSite")} disabled={!canManage.search}>
                <option value="">Choose…</option>
                {test.sites.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            ) : (
              <input className={FIELD} value={form.searchConsoleSite} onChange={set("searchConsoleSite")} disabled={!canManage.search} placeholder="sc-domain:pavanirealtyco.com" />
            )}
          </label>
          <label className="grid gap-1">
            <span className={LABEL}>Analytics property ID</span>
            <input className={FIELD} inputMode="numeric" value={form.ga4PropertyId} onChange={set("ga4PropertyId")} disabled={!canManage.search} placeholder="Digits, from Analytics → Admin → Property details" />
          </label>
        </div>
        {canManage.search ? (
          <button type="button" className={`${PRIMARY} mt-3`} disabled={busy !== null} onClick={() => void save({ searchConsoleSite: form.searchConsoleSite, ga4PropertyId: form.ga4PropertyId }, "search")}>
            {busy === "search" ? "Saving" : "Save"}
          </button>
        ) : (
          <p className="mt-2 text-xs text-white/45">Changing these needs Manage on Search.</p>
        )}
      </Card>

      {/* 3. Google Ads */}
      <Card title="3 · Google Ads" aside={status.ready.ads ? <Pill tone="good">Ready</Pill> : <Pill tone="warn">Not set</Pill>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1">
            <span className={LABEL}>Developer token {status.adsDeveloperTokenSet && <Pill>Saved</Pill>}</span>
            <input className={FIELD} type="password" value={form.adsDeveloperToken} onChange={set("adsDeveloperToken")} disabled={!canManage.ads} placeholder={status.adsDeveloperTokenSet ? "Leave empty to keep" : "From Google Cloud → Google Ads API"} autoComplete="new-password" />
          </label>
          <label className="grid gap-1">
            <span className={LABEL}>Ads account (customer ID)</span>
            {test?.customers.length ? (
              <select className={FIELD} value={form.adsCustomerId} onChange={set("adsCustomerId")} disabled={!canManage.ads}>
                <option value="">Choose…</option>
                {test.customers.map((c) => (
                  <option key={c} value={c}>
                    {c.replace(/(\d{3})(\d{3})(\d{4})/, "$1-$2-$3")}
                  </option>
                ))}
              </select>
            ) : (
              <input className={FIELD} inputMode="numeric" value={form.adsCustomerId} onChange={set("adsCustomerId")} disabled={!canManage.ads} placeholder="123-456-7890" />
            )}
          </label>
          <label className="grid gap-1">
            <span className={LABEL}>Manager account ID (optional)</span>
            <input className={FIELD} inputMode="numeric" value={form.adsLoginCustomerId} onChange={set("adsLoginCustomerId")} disabled={!canManage.ads} placeholder="Only if access is through an MCC" />
          </label>
          <label className="grid gap-1">
            <span className={LABEL}>API version</span>
            <input className={FIELD} value={form.adsApiVersion} onChange={set("adsApiVersion")} disabled={!canManage.ads} placeholder="v26" />
          </label>
        </div>
        {canManage.ads ? (
          <button
            type="button"
            className={`${PRIMARY} mt-3`}
            disabled={busy !== null}
            onClick={() => void save({ adsCustomerId: form.adsCustomerId, adsLoginCustomerId: form.adsLoginCustomerId, adsApiVersion: form.adsApiVersion, ...(form.adsDeveloperToken ? { adsDeveloperToken: form.adsDeveloperToken } : {}) }, "ads")}
          >
            {busy === "ads" ? "Saving" : "Save"}
          </button>
        ) : (
          <p className="mt-2 text-xs text-white/45">Changing these needs Manage on Google Ads.</p>
        )}
      </Card>

      <Card title="Setting it up for the first time">
        <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-white/70">
          <li>In Google Cloud Console, create a project and enable the Google Search Console API, Google Analytics Data API and Google Ads API.</li>
          <li>
            Create a service account (IAM → Service accounts), add a JSON key, and upload it in step 1. Then give its email access as shown there: Full in Search Console, Viewer in Analytics, and Standard in Google Ads if you use it.
          </li>
          <li>In Google Cloud Console → Google Ads API, apply for Basic access to get the developer token (reviewed within minutes after brand verification). Paste it in step 3.</li>
          <li>Press <em>Test connection</em>, then choose the Search Console property and the Ads account from the lists it finds.</li>
        </ol>
        {status.updatedAt && (
          <p className="mt-3 text-xs text-white/40">
            Last changed {new Date(status.updatedAt).toLocaleString("en-GB")}
            {status.updatedBy ? ` by ${status.updatedBy}` : ""}.
          </p>
        )}
      </Card>
    </div>
  );
}
