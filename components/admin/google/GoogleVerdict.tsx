"use client";

import { PiArrowSquareOut } from "react-icons/pi";
import { HelpTip } from "@/components/admin/Tooltip";
import { Pill } from "@/components/admin/google/ui";
import { plainGoogle } from "@/components/admin/google/plain";

export type Inspection = { verdict?: string; coverageState?: string; lastCrawlTime?: string; googleCanonical?: string; link?: string };

/** What "Check in Google" found, in plain words: a status, what it means and what to do, and when Google last visited. */
export default function GoogleVerdict({ data }: { data: Inspection }) {
  const p = plainGoogle(data.coverageState, data.verdict);
  return (
    <div className="mt-1.5 text-xs">
      <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
        <span className="text-white/55">Google:</span>
        <Pill tone={p.tone} wrap>
          {p.label}
        </Pill>
        <HelpTip label="this Google status">{p.help}</HelpTip>
      </div>
      <p className="mt-1 text-white/50">
        {data.lastCrawlTime ? `Google last visited ${new Date(data.lastCrawlTime).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : "Google hasn’t visited yet"}
        {p.raw && p.raw !== p.label && <> · Google’s wording: “{p.raw}”</>}
        {data.link && (
          <>
            {" · "}
            <a href={data.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2">
              Full report in Google <PiArrowSquareOut size={12} aria-hidden="true" />
            </a>
          </>
        )}
      </p>
    </div>
  );
}
