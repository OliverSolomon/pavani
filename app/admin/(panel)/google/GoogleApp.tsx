"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PiArrowLeft, PiArrowsClockwise, PiCheckCircle, PiGoogleLogo, PiPlugs, PiUploadSimple, PiWarningCircle } from "react-icons/pi";
import { confirmDialog } from "@/components/admin/Dialogs";
import type { GoogleStatus } from "@/lib/google/settings";
import { Card, DANGER, FIELD, LABEL, Notice, PageHead, Pill, PRIMARY, SECONDARY, api } from "@/components/admin/google/ui";

type Check = { ok: boolean; detail: string };
type TestResult = { account: Check; searchConsole: Check; analytics: Check; ads: Check; sites: string[]; customers: string[] };

const ERRORS: Record<string, string> = {
  access: "You need Manage on Search or Google Ads to connect Google.",
  client: "Add the Google sign-in app's client ID and secret first (step 1).",
  state: "The sign-in took too long or came from another browser. Try again.",
  denied: "Google sign-in was cancelled.",
  code: "Google did not complete the sign-in. Try again.",
};

export default function GoogleApp({ initial, canManage, redirectUri, message }: { initial: GoogleStatus; canManage: { search: boolean; ads: boolean }; redirectUri: string; message: { connected?: string; error?: string } }) {
  const [status, setStatus] = useState(initial);
  const [form, setForm] = useState({
    oauthClientId: initial.oauthClientId ?? "",
    oauthClientSecret: "",
    searchConsoleSite: initial.searchConsoleSite ?? "",
    ga4PropertyId: initial.ga4PropertyId ?? "",
    adsDeveloperToken: "",
    adsCustomerId: initial.adsCustomerId ?? "",
    adsLoginCustomerId: initial.adsLoginCustomerId ?? "",
    adsApiVersion: initial.adsApiVersion,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(
    message.connected ? { tone: "ok", text: `Connected as ${message.connected}.` } : message.error ? { tone: "error", text: ERRORS[message.error] ?? message.error } : null,
  );
  const [test, setTest] = useState<TestResult | null>(null);
  const manageAny = canManage.search || canManage.ads;

  useEffect(() => {
    if (message.connected || message.error) window.history.replaceState(null, "", "/admin/google");
  }, [message]);

  const save = async (fields: Record<string, unknown>, label: string) => {
    setBusy(label);
    setNotice(null);
    try {
      const data = await api<{ status: GoogleStatus }>("/api/admin/google", { method: "PUT", json: fields });
      setStatus(data.status);
      setForm((f) => ({ ...f, oauthClientSecret: "", adsDeveloperToken: "" }));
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

  const disconnect = async () => {
    const ok = await confirmDialog({ title: `Disconnect ${status.oauthAccountEmail}?`, body: "Google is told to forget this workspace's access. Search and Google Ads stop updating until another account is connected.", confirmLabel: "Disconnect", danger: true });
    if (!ok) return;
    setBusy("disconnect");
    try {
      const data = await api<{ status: GoogleStatus }>("/api/admin/google", { method: "DELETE" });
      setStatus(data.status);
      setNotice({ tone: "ok", text: "Disconnected. Sign in with another Google account to continue." });
    } catch (error) {
      setNotice({ tone: "error", text: (error as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const uploadKey = async (file: File | undefined) => {
    if (!file) return;
    await save({ serviceAccountKey: await file.text(), authMode: "service_account" }, "key");
  };

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <div className="max-w-3xl pb-16">
      <Link href="/admin/integrations" className="mb-3 inline-flex min-h-10 items-center gap-1.5 text-sm text-[#e8b4b7] hover:underline"><PiArrowLeft size={14} aria-hidden="true" /> Integrations</Link>
      <PageHead
        title="Google"
        lead="One connection for Search Console, Analytics and Google Ads. Change the Google account here at any time; nothing needs to be set anywhere else."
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
                ["Google account", test.account],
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
      <Card title="1 · Google account" aside={status.ready.account ? <Pill tone="good">Connected</Pill> : <Pill tone="warn">Not connected</Pill>}>
        <div className="flex border border-white/15" role="radiogroup" aria-label="How to connect">
          {(
            [
              ["oauth", "Sign in with Google"],
              ["service_account", "Service account key"],
            ] as const
          ).map(([mode, label]) => (
            <button key={mode} type="button" role="radio" aria-checked={status.authMode === mode} disabled={!manageAny || busy !== null} onClick={() => status.authMode !== mode && void save({ authMode: mode }, "mode")} className={`min-h-11 flex-1 text-xs ${status.authMode === mode ? "bg-[#82000d] text-[#faf8f4]" : "text-white/55"}`}>
              {label}
            </button>
          ))}
        </div>

        {status.authMode === "oauth" ? (
          <div className="mt-4 grid gap-4">
            {status.oauthAccountEmail ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border border-white/10 bg-[#1c1714] p-3">
                <div className="min-w-0 text-sm">
                  <p className="truncate font-semibold">{status.oauthAccountEmail}</p>
                  <p className="text-xs text-white/45">
                    Connected{status.oauthConnectedBy ? ` by ${status.oauthConnectedBy}` : ""}
                    {status.oauthConnectedAt ? ` on ${new Date(status.oauthConnectedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}
                  </p>
                </div>
                {manageAny && (
                  <div className="flex gap-2">
                    <a href="/api/admin/google/oauth/start" className={SECONDARY}>
                      <PiGoogleLogo size={15} aria-hidden="true" /> Switch account
                    </a>
                    <button type="button" className={DANGER} onClick={() => void disconnect()} disabled={busy !== null}>
                      <PiPlugs size={15} aria-hidden="true" /> Disconnect
                    </button>
                  </div>
                )}
              </div>
            ) : (
              manageAny && (
                <a href={status.oauthClientId && status.oauthClientSecretSet ? "/api/admin/google/oauth/start" : undefined} aria-disabled={!(status.oauthClientId && status.oauthClientSecretSet)} className={`${PRIMARY} ${status.oauthClientId && status.oauthClientSecretSet ? "" : "pointer-events-none opacity-40"}`}>
                  <PiGoogleLogo size={16} aria-hidden="true" /> Sign in with Google
                </a>
              )
            )}
            <details className="border border-white/10 p-3" open={!status.oauthClientSecretSet}>
              <summary className="cursor-pointer text-sm font-semibold">Google sign-in app (OAuth client){status.oauthClientFromEnv ? " · from environment" : ""}</summary>
              <p className="mt-2 text-xs leading-relaxed text-white/55">
                Also used by Mail to connect Gmail inboxes. In Google Cloud Console → APIs &amp; Services → Credentials, create an OAuth client of type “Web application” and add this redirect URI:
              </p>
              <code className="mt-2 block break-all border border-white/10 bg-[#1c1714] p-2 text-xs">{redirectUri}</code>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1">
                  <span className={LABEL}>Client ID</span>
                  <input className={FIELD} value={form.oauthClientId} onChange={set("oauthClientId")} disabled={!manageAny} placeholder="…apps.googleusercontent.com" autoComplete="off" />
                </label>
                <label className="grid gap-1">
                  <span className={LABEL}>Client secret {status.oauthClientSecretSet && <Pill>Saved</Pill>}</span>
                  <input className={FIELD} type="password" value={form.oauthClientSecret} onChange={set("oauthClientSecret")} disabled={!manageAny} placeholder={status.oauthClientSecretSet ? "Leave empty to keep" : "GOCSPX-…"} autoComplete="new-password" />
                </label>
              </div>
              {manageAny && (
                <button type="button" className={`${PRIMARY} mt-3`} disabled={busy !== null} onClick={() => void save({ oauthClientId: form.oauthClientId, ...(form.oauthClientSecret ? { oauthClientSecret: form.oauthClientSecret } : {}) }, "client")}>
                  {busy === "client" ? "Saving" : "Save sign-in app"}
                </button>
              )}
            </details>
          </div>
        ) : (
          <div className="mt-4 grid gap-3">
            {status.serviceAccountEmail ? (
              <Notice tone="ok">
                Using <strong className="break-all">{status.serviceAccountEmail}</strong>. Add this email as a user in Search Console (Full), in Analytics (Viewer) and in Google Ads (Standard) so it can read and manage them.
              </Notice>
            ) : (
              <p className="text-sm text-white/55">Upload the JSON key of a Google Cloud service account. Then add its email as a user in Search Console, Analytics and Google Ads.</p>
            )}
            {manageAny && (
              <label className={`${SECONDARY} cursor-pointer justify-self-start`}>
                <PiUploadSimple size={15} aria-hidden="true" /> {status.serviceAccountEmail ? "Replace key" : "Upload key file"}
                <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void uploadKey(e.target.files?.[0])} />
              </label>
            )}
          </div>
        )}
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
            Either create an OAuth client (Web application, redirect URI above), save it in step 1, and press <em>Sign in with Google</em> with the account that owns Search Console, Analytics and Ads. Or create a service account, upload its key, and add its email as a user in each of the three.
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
