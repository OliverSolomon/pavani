"use client";

import { useState } from "react";
import { toast } from "sonner";
import { PiArrowSquareOut, PiLightning, PiMagnifyingGlass, PiMegaphone, PiShareNetwork } from "react-icons/pi";

const BUTTON =
  "press inline-flex min-h-11 items-center justify-center gap-2 border border-white/20 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-white/80 transition-colors hover:border-white/40 disabled:opacity-40";

/**
 * "Get it seen": quick actions for a published listing or insight, wherever it is being worked on (its Indexing to-do,
 * any listing to-do, its Content editor). Send it to search engines now, see how Google sees it, promote it with Google
 * Ads, or share it on the connected social accounts. Links open the right workspace page already filled in.
 */
export default function PromoteActions({ type, id, url, onSent }: { type: "property" | "post"; id: string; url?: string | null; onSent?: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [google, setGoogle] = useState<string | null>(null);

  async function send() {
    setBusy("send");
    try {
      const res = await fetch("/api/admin/promote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "send", type, id }) });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "Search engines did not accept it. Try again in a few minutes.");
      toast.success("Sent to Bing, ChatGPT search and the other IndexNow engines. Google reads it from the sitemap.");
      onSent?.();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function inspect() {
    if (!url) return;
    setBusy("inspect");
    try {
      const res = await fetch("/api/admin/search", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "inspect", url }) });
      const data = (await res.json().catch(() => ({}))) as { data?: { coverageState?: string; verdict?: string; lastCrawlTime?: string }; error?: string };
      if (!res.ok || data.error) throw new Error(data.error || "Checking in Google needs Edit on Search.");
      const found = data.data ?? {};
      setGoogle(`${found.coverageState ?? found.verdict ?? "Unknown"}${found.lastCrawlTime ? ` · crawled ${new Date(found.lastCrawlTime).toLocaleDateString("en-GB")}` : ""}`);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const share = `/admin/posts?${type === "property" ? "listing" : "insight"}=${encodeURIComponent(id)}`;
  const promote = `/admin/ads?promote=${type}:${encodeURIComponent(id)}`;

  return (
    <section className="border border-white/10 bg-white/[0.03] p-4" aria-label="Get it seen">
      <h3 className="mb-3 text-[10px] font-bold uppercase tracking-[0.16em] text-white/60">Get it seen</h3>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BUTTON} disabled={busy !== null} onClick={() => void send()}>
          <PiLightning size={14} aria-hidden="true" /> {busy === "send" ? "Sending…" : "Send to search engines"}
        </button>
        {url && (
          <button type="button" className={BUTTON} disabled={busy !== null} onClick={() => void inspect()}>
            <PiMagnifyingGlass size={14} aria-hidden="true" /> {busy === "inspect" ? "Checking…" : "Check in Google"}
          </button>
        )}
        <a href={promote} className={BUTTON}>
          <PiMegaphone size={14} aria-hidden="true" /> Promote with Google Ads
        </a>
        <a href={share} className={BUTTON}>
          <PiShareNetwork size={14} aria-hidden="true" /> Share on social
        </a>
        {url && (
          <a href={url} target="_blank" rel="noopener" className={BUTTON}>
            <PiArrowSquareOut size={14} aria-hidden="true" /> View
          </a>
        )}
      </div>
      {google && <p role="status" className="mt-2 text-sm text-white/70">Google: {google}</p>}
    </section>
  );
}
