"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PiArrowLeft, PiEye } from "react-icons/pi";
import FormScreen, { type ViewForm } from "@/components/forms/FormScreen";
import { FORM_STATUS_LABEL, type FormLayout, type FormStatus } from "@/lib/forms";
import { PREVIEW_FROM_BUILDER, PREVIEW_READY, type PreviewMessage } from "@/lib/formPreview";

/**
 * Shows the saved form, then follows the builder's unsaved edits when it is embedded there.
 * Only messages from this site's own pages are accepted.
 */
export default function PreviewClient({ initial, embed }: { initial: ViewForm & { id: string; status: FormStatus }; embed: boolean }) {
  const [form, setForm] = useState<ViewForm>(initial);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [layout, setLayout] = useState<FormLayout | undefined>(undefined);

  useEffect(() => {
    const onMessage = (event: MessageEvent<PreviewMessage>) => {
      if (event.origin !== window.location.origin || event.data?.source !== PREVIEW_FROM_BUILDER) return;
      if (event.data.form) setForm(event.data.form);
      setFocusId(event.data.focusId ?? null);
      setLayout(event.data.layout);
    };
    window.addEventListener("message", onMessage);
    if (window.parent !== window) window.parent.postMessage({ source: PREVIEW_READY }, window.location.origin);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return (
    <>
      {!embed && (
        <div className="sticky top-0 z-50 flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 bg-[#1c1714] px-4 py-2 text-sm text-[#faf8f4]">
          <Link href={`/admin/forms/${initial.id}`} className="press inline-flex min-h-10 items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#cea8aa]"><PiArrowLeft size={13} aria-hidden="true" /> Back to editing</Link>
          <span className="inline-flex items-center gap-1.5 text-xs text-white/60"><PiEye size={14} aria-hidden="true" /> Preview of the saved form. Nothing is sent.</span>
          {initial.status !== "open" && <span className="text-xs text-[#d1b97e]">{FORM_STATUS_LABEL[initial.status]}: {initial.status === "closed" ? "respondents see a closed notice" : "the public link is not live yet"}</span>}
        </div>
      )}
      <FormScreen form={form} preview focusId={focusId} layout={layout} />
    </>
  );
}
