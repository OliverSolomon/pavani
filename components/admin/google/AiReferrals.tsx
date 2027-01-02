"use client";

import { useEffect, useState } from "react";
import { HelpTip } from "@/components/admin/Tooltip";

type Row = { key: string; label: string; ai: boolean; sessions: number; users: number; enquiries: number; sources: string[] };
type Data = { days: number; assistants: Row[]; search: Row[]; totalAi: number; totalAiEnquiries: number; error?: undefined };
type Failure = { error: string; notConnected?: boolean };

const LABEL = "text-[13px] font-semibold text-white/75";
const number = (n: number) => Math.round(n).toLocaleString("en-KE");

/**
 * "Visits from AI assistants": people who clicked through to the website from ChatGPT, Perplexity, Copilot, Gemini or
 * Claude in the last 28 days, with Google and Bing search beside them for scale. Reads /api/admin/search/ai-referrals.
 * Self-contained so it can sit on any SEO & Indexing tab.
 */
export default function AiReferrals({ className = "" }: { className?: string }) {
  const [data, setData] = useState<Data | Failure | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/admin/search/ai-referrals")
      .then((res) => res.json())
      .then((json: Data | Failure) => live && setData(json))
      .catch(() => live && setData({ error: "Could not load the numbers just now. Try again in a minute." }));
    return () => {
      live = false;
    };
  }, []);

  const report = data && !data.error ? (data as Data) : null;
  const max = report ? Math.max(1, ...report.assistants.map((r) => r.sessions), ...report.search.map((r) => r.sessions)) : 1;

  return (
    <section className={`mt-5 border border-white/10 bg-[#251e1a] p-4 sm:p-5 ${className}`} aria-busy={!data}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className={`${LABEL} flex items-center gap-1`}>
          Visits from AI assistants
          <HelpTip label="visits from AI assistants">
            People who asked an AI assistant (ChatGPT, Perplexity, Copilot, Gemini or Claude) and then clicked a link to our website. Google and Bing search are shown underneath so you can compare. Enquiries are forms sent, WhatsApp taps and calls from those visits. It only counts people who clicked; an assistant can mention us without anyone clicking.
          </HelpTip>
        </h2>
        <span className="text-xs text-white/50">Last 28 days</span>
      </div>

      {!data && <p className="text-sm text-white/50">Loading…</p>}

      {data?.error && (
        <p className="text-sm text-white/70">
          {"notConnected" in data && data.notConnected ? "Connect Google Analytics in Workspace → Google to see this." : data.error}
        </p>
      )}

      {report && (
        <>
          <p className="text-sm text-white/70">
            {report.totalAi
              ? `${number(report.totalAi)} visit${report.totalAi === 1 ? "" : "s"} from AI assistants${report.totalAiEnquiries ? `, leading to ${number(report.totalAiEnquiries)} enquir${report.totalAiEnquiries === 1 ? "y" : "ies"}` : ""}.`
              : "No visits from AI assistants yet. They usually start small; keeping listings and guides up to date helps assistants recommend us."}
          </p>
          <Table rows={report.assistants} max={max} />
          <p className={`${LABEL} mt-5`}>For comparison: search engines</p>
          <Table rows={report.search} max={max} />
        </>
      )}
    </section>
  );
}

function Table({ rows, max }: { rows: Row[]; max: number }) {
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full min-w-[420px] text-left text-sm">
        <thead>
          <tr className="text-xs text-white/50">
            <th scope="col" className="py-1.5 pr-3 font-normal">Where from</th>
            <th scope="col" className="w-[40%] py-1.5 pr-3 font-normal">Visits</th>
            <th scope="col" className="py-1.5 pr-3 text-right font-normal">People</th>
            <th scope="col" className="py-1.5 text-right font-normal">Enquiries</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-white/10" title={r.sources.length ? `Recorded as: ${r.sources.join(", ")}` : undefined}>
              <th scope="row" className="py-2 pr-3 font-normal">{r.label}</th>
              <td className="py-2 pr-3">
                <div className="flex items-center gap-2">
                  <span className="h-2 bg-[#a8323c]" style={{ width: `${Math.max(r.sessions ? 2 : 0, (r.sessions / max) * 100)}%` }} aria-hidden />
                  <span className="tabular-nums">{number(r.sessions)}</span>
                </div>
              </td>
              <td className="py-2 pr-3 text-right tabular-nums">{number(r.users)}</td>
              <td className="py-2 text-right tabular-nums">{number(r.enquiries)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
