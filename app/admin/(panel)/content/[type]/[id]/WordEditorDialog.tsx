"use client";
/* eslint-disable @typescript-eslint/no-explicit-any -- Portable Text values follow the CMS schema at runtime. */

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { confirmDialog } from "@/components/admin/Dialogs";
import { WordcraftEditor, type WordcraftEditorRef } from "@gamine/wordcraft-react";
import { PiArticle, PiCheck, PiTextAa, PiX } from "react-icons/pi";
import { htmlToPortable, portableToHtml } from "@/lib/cms/portable";
import { uploadAsset } from "@/lib/cms/upload";
import { imageRefUrl } from "@/lib/media";

/** An image already in the article, as a JPEG data URL Word can show and keep. Null when it cannot be fetched. */
async function photoForWord(block: any) {
  const ref: string | undefined = block.asset?._ref;
  const size = ref?.match(/-(\d+)x(\d+)-[a-z0-9]+$/i);
  const url = imageRefUrl(ref, "w=1400&fit=max&fm=jpg&q=85");
  if (!url || !size) return null;
  const response = await fetch(url);
  if (!response.ok) return null;
  const blob = await response.blob();
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return { src, width: Number(size[1]), height: Number(size[2]) };
}

const ArticlePreview = dynamic(() => import("./ArticlePreview"), { ssr: false });

async function storePastedImage(dataUrl: string) {
  const blob = await (await fetch(dataUrl)).blob();
  const extension = blob.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
  const asset = await uploadAsset(new File([blob], `article-image.${extension}`, { type: blob.type }), "image");
  return asset.assetId;
}

export default function WordEditorDialog({ title, value, file, doc, onApply, onClose }: {
  title: string;
  value: any[];
  file: File | null;
  /** The whole document, so the article pane shows title, cover and images around the text. */
  doc?: any;
  onApply: (blocks: any[]) => void;
  onClose: () => void;
}) {
  const ref = useRef<WordcraftEditorRef>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pane, setPane] = useState<"both" | "text" | "article">("both");
  const [live, setLive] = useState<any[]>(value);
  const lastHtml = useRef("");

  // Keep the article pane in step with the text. Pasted images are left out of the preview until applied.
  useEffect(() => {
    if (!doc || pane === "text") return;
    const timer = setInterval(async () => {
      const html = ref.current?.getHTML();
      if (!html || html === lastHtml.current) return;
      lastHtml.current = html;
      try {
        setLive(await htmlToPortable(html, value, async () => null));
      } catch {
        // The preview catches up on the next change.
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [doc, pane, value]);
  const [document, setDocument] = useState<{ name: string; data: File | Uint8Array } | null>(file ? { name: file.name, data: file } : null);

  // The editor opens one document, with the article's images in it. Later value changes must not reload it mid-edit.
  useEffect(() => {
    if (file) return;
    let current = true;
    void portableToHtml(value, photoForWord).then((html) => {
      if (current) setDocument({ name: "article.html", data: new TextEncoder().encode(html) });
    });
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  async function apply(close: boolean) {
    const html = ref.current?.getHTML();
    if (html === undefined) return;
    setBusy(true);
    setError("");
    try {
      const next = await htmlToPortable(html, value, storePastedImage);
      // Tables come back as new blocks, so they are counted rather than matched by key.
      const tables = (blocks: any[]) => blocks.filter((block) => block._type === "articleTable").length;
      const kept = new Set(next.filter((block) => block._type !== "block").map((block) => block._key));
      const removed = value.filter((block) => block._type !== "block" && block._type !== "articleTable" && !kept.has(block._key)).length + Math.max(0, tables(value) - tables(next));
      if (removed && !file && !(await confirmDialog({ title: `${removed} rich block${removed === 1 ? "" : "s"} removed`, body: `An image, table, callout or similar block was removed. Save without ${removed === 1 ? "it" : "them"}?`, confirmLabel: "Save anyway", danger: true }))) return;
      onApply(next);
      ref.current?.markSaved();
      if (close) onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The document could not be applied.");
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (ref.current?.isDirty() && !(await confirmDialog({ title: "Discard your changes?", body: "Your edits in this document will be lost.", confirmLabel: "Discard", cancelLabel: "Keep editing", danger: true }))) return;
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-[#1c1714]" style={{ "--wc-bg": "#251e1a", "--wc-fg": "#faf8f4", "--wc-dim": "rgba(239,235,227,.62)", "--wc-line": "rgba(239,235,227,.14)", "--wc-soft": "#2c2420", "--wc-accent": "#a8323c", "--wc-accent-soft": "#3a2f2a", "--wc-accent-fg": "#faf8f4" } as React.CSSProperties} role="dialog" aria-modal="true" aria-label={`Edit ${title}`}>
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 bg-[#1c1714] px-3 text-[#faf8f4]">
        <h2 className="truncate font-serif text-base">{title}</h2>
        {doc && (
          <div className="hidden items-center border border-white/15 sm:flex" role="group" aria-label="Layout">
            {([["text", "Text", PiTextAa], ["both", "Side by side", null], ["article", "Full article", PiArticle]] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" aria-pressed={pane === id} onClick={() => setPane(id)} className={`inline-flex min-h-8 items-center gap-1.5 px-2.5 text-[11px] ${pane === id ? "bg-[#82000d] text-white" : "text-white/60"}`}>
                {Icon ? <Icon size={13} aria-hidden="true" /> : null}{label}
              </button>
            ))}
          </div>
        )}
        <div className="flex shrink-0 items-center gap-2">
          {error && <p role="alert" className="hidden max-w-sm truncate text-xs text-[#f0a08a] md:block">{error}</p>}
          <button type="button" onClick={() => void cancel()} className="press inline-flex min-h-9 items-center gap-1.5 border border-white/25 px-3 text-[10px] font-bold uppercase tracking-[0.14em]">
            <PiX size={13} aria-hidden="true" />
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={() => apply(true)} className="press inline-flex min-h-9 items-center gap-1.5 border border-[#a8323c] bg-[#82000d] px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-[#faf8f4] disabled:opacity-50">
            <PiCheck size={13} aria-hidden="true" />
            {busy ? "Applying" : "Done"}
          </button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
      <div className={`relative min-h-0 flex-1 ${doc && pane === "article" ? "hidden" : ""} ${doc && pane === "both" ? "lg:max-w-[58%] lg:border-r lg:border-white/10" : ""}`}>
        {document ? (
        <WordcraftEditor
          ref={ref}
          height="100%"
          document={document}
          autoSave={false}
          hiddenTabs={["Mailings", "Zotero"]}
          tools={{ outline: true, wordCount: true, accessibility: true }}
          checks
          onSave={async () => { await apply(false); }}
          onError={(failure) => setError(failure.message)}
          loading={<p className="p-8 text-center text-sm text-white/60">Starting the editor. The first time takes a moment.</p>}
          fallback={(failure: Error) => <p className="p-6 text-sm text-[#f0a08a]">The editor could not start: {failure.message}</p>}
        />
        ) : (
          <p className="p-8 text-center text-sm text-white/60">Preparing the article and its images…</p>
        )}
      </div>
      {doc && pane !== "text" && (
        <aside aria-label="Full article" className={`min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#1c1714] px-4 py-5 sm:px-6 ${pane === "both" ? "hidden lg:block" : ""}`}>
          <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">The whole article, as readers will see it</p>
          <ArticlePreview doc={{ ...doc, content: live }} />
        </aside>
      )}
      </div>
    </div>
  );
}
