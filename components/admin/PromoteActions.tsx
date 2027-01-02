"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PiArrowSquareOut, PiLightning, PiMagnifyingGlass, PiMegaphone, PiShareNetwork } from "react-icons/pi";
import { HelpTip, Tooltip } from "@/components/admin/Tooltip";
import GoogleVerdict, { type Inspection } from "@/components/admin/google/GoogleVerdict";

const BUTTON =
  "press inline-flex min-h-11 items-center justify-center gap-2 border border-white/20 px-3 text-xs font-semibold text-white/85 transition-colors hover:border-white/40 disabled:opacity-40";

const HELP = {
  section: "Ways to get this page in front of more people: tell search engines about it, see whether it’s on Google, advertise it, or share it.",
  send: "Asks Bing to visit this page again now, instead of waiting. Bing also powers ChatGPT search and Copilot; Google finds changes on its own from the site list. This happens automatically whenever the page is published, so you only need it if a change isn’t showing up.",
  inspect: "Asks Google how it sees this page today: whether it’s in Google search and when Google last visited.",
  promote: "Opens Google Ads with this page filled in, to set up a paid ad for it.",
  share: "Opens Social posts with this page filled in, ready to share on the connected social accounts.",
  view: "Opens the page on the public website in a new tab.",
};

/**
 * "Get it seen": quick actions for a published listing or insight, wherever it is being worked on (its Indexing to-do,
 * any listing to-do, its Content editor). Tell search engines about it now, see how Google sees it, promote it with
 * Google Ads, or share it on the connected social accounts. Links open the right workspace page already filled in.
 * Actions this person cannot use are hidden or disabled with the reason (/api/admin/promote?view=access).
 */
export default function PromoteActions({ type, id, url, onSent }: { type: "property" | "post"; id: string; url?: string | null; onSent?: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [google, setGoogle] = useState<Inspection | null>(null);
  const [sentAt, setSentAt] = useState<string | null>(null);
  // Which actions this person may use; until known, the buttons are shown as they were.
  const [access, setAccess] = useState<{ send: boolean; inspect: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/admin/promote?view=access", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { send?: boolean; inspect?: boolean } | null) => live && data && setAccess({ send: Boolean(data.send), inspect: Boolean(data.inspect) }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const noInspect = access !== null && !access.inspect;
  const noSend = access !== null && !access.send;
  const noun = type === "property" ? "listing" : "insight";

  async function send() {
    setBusy("send");
    try {
      const res = await fetch("/api/admin/promote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "send", type, id }) });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "Bing didn’t accept the request just now. Nothing is lost; try again in a few minutes.");
      toast.success(`Bing has been asked to look at this ${noun} again.`, { description: "It usually updates within a day or two. Google picks up changes on its own." });
      setSentAt(new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }));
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
      const data = (await res.json().catch(() => ({}))) as { data?: Inspection; error?: string };
      if (!res.ok || data.error) throw new Error(data.error || "Checking in Google needs Edit on SEO & Indexing.");
      setGoogle(data.data ?? {});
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
      <h3 className="mb-3 flex items-center gap-1 text-xs font-semibold text-white/70">
        Get it seen <HelpTip label="get it seen">{HELP.section}</HelpTip>
      </h3>
      <div className="flex flex-wrap gap-2">
        {!noSend && (
          <Tooltip content={HELP.send}>
            <button type="button" className={BUTTON} disabled={busy !== null} onClick={() => void send()}>
              <PiLightning size={14} aria-hidden="true" /> {busy === "send" ? "Telling Bing…" : "Send to search engines"}
            </button>
          </Tooltip>
        )}
        {url &&
          (noInspect ? (
            <button type="button" className={BUTTON} disabled title="Checking in Google needs Edit on SEO & Indexing.">
              <PiMagnifyingGlass size={14} aria-hidden="true" /> Check in Google
            </button>
          ) : (
            <Tooltip content={HELP.inspect}>
              <button type="button" className={BUTTON} disabled={busy !== null} onClick={() => void inspect()}>
                <PiMagnifyingGlass size={14} aria-hidden="true" /> {busy === "inspect" ? "Asking Google…" : "Check in Google"}
              </button>
            </Tooltip>
          ))}
        <Tooltip content={HELP.promote}>
          <a href={promote} className={BUTTON}>
            <PiMegaphone size={14} aria-hidden="true" /> Promote with Google Ads
          </a>
        </Tooltip>
        <Tooltip content={HELP.share}>
          <a href={share} className={BUTTON}>
            <PiShareNetwork size={14} aria-hidden="true" /> Share on social
          </a>
        </Tooltip>
        {url && (
          <Tooltip content={HELP.view}>
            <a href={url} target="_blank" rel="noopener" className={BUTTON}>
              <PiArrowSquareOut size={14} aria-hidden="true" /> View
            </a>
          </Tooltip>
        )}
      </div>
      {url && noInspect && <p className="mt-2 text-xs text-white/55">“Check in Google” needs Edit on SEO & Indexing.</p>}
      {sentAt && <p role="status" className="mt-2 text-xs text-white/55">Bing told · today at {sentAt}. It usually updates within a day or two.</p>}
      {google && <GoogleVerdict data={google} />}
    </section>
  );
}
