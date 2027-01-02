"use client";
/* eslint-disable @typescript-eslint/no-explicit-any -- Portable Text values are open-ended CMS data. */

import {
  defineSchema,
  EditorProvider,
  PortableTextEditable,
  useEditor,
  useEditorSelector,
  type RenderAnnotationFunction,
  type RenderBlockFunction,
  type RenderDecoratorFunction,
  type RenderStyleFunction,
} from "@portabletext/editor";
import { getActiveListItem, getActiveStyle, isActiveAnnotation, isActiveDecorator } from "@portabletext/editor/selectors";
import { useEffect, useRef, useState } from "react";
import { PiImage, PiLink, PiListBullets, PiListNumbers, PiTextB, PiTextItalic, PiTextStrikethrough, PiTextUnderline } from "react-icons/pi";
import { linkProblem, promptDialog } from "@/components/admin/Dialogs";
import { uploadAsset } from "@/lib/cms/upload";
import Select from "@/components/admin/Select";

const STYLES = [
  { value: "normal", title: "Body text" },
  { value: "h2", title: "Section heading (H2)" },
  { value: "h3", title: "Sub-heading (H3)" },
  { value: "h4", title: "Minor heading (H4)" },
  { value: "lead", title: "Standfirst / intro" },
  { value: "blockquote", title: "Quote" },
];
const DECORATORS = [
  { value: "strong", title: "Bold", Icon: PiTextB },
  { value: "em", title: "Italic", Icon: PiTextItalic },
  { value: "underline", title: "Underline", Icon: PiTextUnderline },
  { value: "strike-through", title: "Strikethrough", Icon: PiTextStrikethrough },
];
const BLOCK_LABELS: Record<string, string> = {
  articleImage: "Image",
  callout: "Callout",
  pullQuote: "Pull quote",
  statBlock: "Figures panel",
  videoEmbed: "Video",
  propertyEmbed: "Property card",
  sectionDivider: "Divider",
  articleTable: "Table",
};

const schemaDefinition = defineSchema({
  decorators: [...DECORATORS.map(({ value, title }) => ({ name: value, title })), { name: "highlight", title: "Highlight" }, { name: "code", title: "Code" }, { name: "sup", title: "Superscript" }, { name: "sub", title: "Subscript" }],
  styles: STYLES.map(({ value, title }) => ({ name: value, title })),
  lists: [{ name: "bullet", title: "Bulleted list" }, { name: "number", title: "Numbered list" }],
  // Colours, superscript and subscript come in from the Word editor and are kept.
  annotations: [{ name: "link", title: "Link" }, { name: "citation", title: "Citation" }, { name: "textColor", title: "Text colour" }, { name: "highlightColor", title: "Highlight colour" }],
  blockObjects: Object.entries(BLOCK_LABELS).map(([name, title]) => ({ name, title })),
  inlineObjects: [],
});

const renderStyle: RenderStyleFunction = ({ schemaType, children }) => {
  switch (schemaType.value) {
    case "h2": return <div className="mb-2 mt-5 font-serif text-2xl leading-tight">{children}</div>;
    case "h3": return <div className="mb-2 mt-4 font-serif text-xl leading-tight">{children}</div>;
    case "h4": return <div className="mb-1 mt-3 text-base font-semibold">{children}</div>;
    case "lead": return <div className="mb-3 font-serif text-lg leading-relaxed text-white/85">{children}</div>;
    case "blockquote": return <div className="my-3 border-l-2 border-[#a8323c] pl-4 italic text-white/80">{children}</div>;
    default: return <div className="mb-3 leading-relaxed">{children}</div>;
  }
};

const renderDecorator: RenderDecoratorFunction = ({ value, children }) => {
  if (value === "strong") return <strong>{children}</strong>;
  if (value === "em") return <em>{children}</em>;
  if (value === "underline") return <u>{children}</u>;
  if (value === "strike-through") return <s>{children}</s>;
  if (value === "code") return <code className="bg-white/10 px-1 text-[0.9em]">{children}</code>;
  if (value === "highlight") return <mark className="bg-[#d1b97e]/40 text-inherit">{children}</mark>;
  if (value === "sup") return <sup>{children}</sup>;
  if (value === "sub") return <sub>{children}</sub>;
  return <>{children}</>;
};

const renderAnnotation: RenderAnnotationFunction = ({ schemaType, value, children }) => {
  const color = String((value as any)?.color ?? "");
  if (schemaType.name === "textColor") return <span style={{ color }}>{children}</span>;
  if (schemaType.name === "highlightColor") return <mark className="text-inherit" style={{ backgroundColor: `color-mix(in srgb, ${color} 40%, transparent)` }}>{children}</mark>;
  return schemaType.name === "citation"
    ? <span className="border-b border-dotted border-[#d1b97e] text-[#e8dcbf]" title="Citation">{children}</span>
    : <span className="text-[#cea8aa] underline underline-offset-2">{children}</span>;
};

const renderBlock: RenderBlockFunction = ({ value, children }) => {
  const block = value as any;
  if (block._type === "articleTable") {
    const rows: string[][] = (block.rows ?? []).map((row: any) => (Array.isArray(row?.cells) ? row.cells.map(String) : []));
    return (
      <div contentEditable={false} className="my-3 select-none overflow-x-auto border border-[#a8323c]/50 bg-[#82000d]/15 p-2">
        <table className="w-full border-collapse text-xs">
          <tbody>
            {rows.slice(0, 8).map((cells, r) => (
              <tr key={r}>{cells.map((cell, c) => <td key={c} className={`border border-white/15 px-2 py-1 ${r === 0 && block.headerRow ? "font-semibold" : ""}`}>{cell}</td>)}</tr>
            ))}
          </tbody>
        </table>
        <span className="mt-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-[#cea8aa]">Table, {rows.length} rows · edit it in the Word editor</span>
        <span className="hidden">{children}</span>
      </div>
    );
  }
  if (block._type !== "block") {
    const label = BLOCK_LABELS[block._type] ?? "Rich block";
    const detail = [block.title || block.quote || block.heading || block.caption || block.alt || block.url || "", block.width ? `${block.width}% wide` : "", block.width && block.align ? block.align : ""].filter(Boolean).join(" · ");
    return (
      <div contentEditable={false} className="my-3 select-none border border-[#a8323c]/50 bg-[#82000d]/15 px-3 py-2">
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#cea8aa]">{label}</span>
        {detail && <span className="mt-0.5 block truncate text-xs text-white/65">{String(detail)}</span>}
        <span className="hidden">{children}</span>
      </div>
    );
  }
  if (block.listItem) {
    return (
      <div className="flex gap-2" style={{ paddingLeft: `${Math.max(0, (block.level ?? 1) - 1) * 18}px` }}>
        <span aria-hidden="true" contentEditable={false} className="select-none text-[#a8323c]">{block.listItem === "number" ? "#" : "•"}</span>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    );
  }
  // Alignment set in the Word editor.
  if (block.align === "center" || block.align === "right" || block.align === "justify") return <div style={{ textAlign: block.align }}>{children}</div>;
  return <>{children}</>;
};

const toolButton = (on: boolean) =>
  `flex h-11 w-11 shrink-0 items-center justify-center border ${on ? "border-[#a8323c] bg-[#82000d] text-white" : "border-white/15 text-white/70 hover:text-white"}`;

function Toolbar({ touch }: { touch: () => void }) {
  const editor = useEditor();
  const style = useEditorSelector(editor, getActiveStyle) ?? "normal";
  const list = useEditorSelector(editor, getActiveListItem);
  const linked = useEditorSelector(editor, isActiveAnnotation("link"));
  const bold = useEditorSelector(editor, isActiveDecorator("strong"));
  const italic = useEditorSelector(editor, isActiveDecorator("em"));
  const underline = useEditorSelector(editor, isActiveDecorator("underline"));
  const strike = useEditorSelector(editor, isActiveDecorator("strike-through"));
  const active: Record<string, boolean> = { strong: bold, em: italic, underline, "strike-through": strike };
  const file = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("");

  async function toggleLink() {
    touch();
    if (linked) {
      editor.send({ type: "annotation.remove", annotation: { name: "link" } });
    } else {
      const href = await promptDialog({ title: "Add a link", label: "Link address", placeholder: "https://", inputType: "url", confirmLabel: "Add link", validate: linkProblem });
      if (!href) return editor.send({ type: "focus" });
      setStatus("");
      touch();
      editor.send({ type: "annotation.add", annotation: { name: "link", value: { linkType: "external", href } } });
    }
    editor.send({ type: "focus" });
  }

  async function addImage(picked?: File) {
    if (!picked) return;
    const alt = await promptDialog({ title: "Describe this image", body: "This helps people who cannot see it, and helps search engines.", label: "Image description", confirmLabel: "Add image" });
    if (!alt) return setStatus("Image not added. It needs a description.");
    setStatus("Uploading image…");
    try {
      const asset = await uploadAsset(picked, "image");
      touch();
      editor.send({
        type: "insert.block",
        placement: "auto",
        block: { _type: "articleImage", asset: { _type: "reference", _ref: asset.assetId }, alt, layout: "inline" },
      });
      editor.send({ type: "focus" });
      setStatus("");
    } catch (failure) {
      setStatus(failure instanceof Error ? failure.message : "The image could not be uploaded.");
    }
  }

  return (
    <div className="sticky top-0 z-10 border-b border-white/15 bg-[#251e1a] p-1.5">
      <div className="flex flex-wrap items-center gap-1">
        <label className="sr-only" htmlFor="body-style">Text style</label>
        <div className="w-40"><Select id="body-style" size="sm" value={style} label="Text style" onChange={(next) => { touch(); editor.send({ type: "style.toggle", style: next }); editor.send({ type: "focus" }); }} options={STYLES.map((item) => ({ value: item.value, label: item.title }))} /></div>
        {DECORATORS.map(({ value, title, Icon }) => (
          <button key={value} type="button" aria-label={title} title={title} aria-pressed={active[value]} onMouseDown={(event) => event.preventDefault()} onClick={() => { touch(); editor.send({ type: "decorator.toggle", decorator: value }); editor.send({ type: "focus" }); }} className={toolButton(active[value])}><Icon size={16} /></button>
        ))}
        <button type="button" aria-label="Bulleted list" title="Bulleted list" aria-pressed={list === "bullet"} onMouseDown={(event) => event.preventDefault()} onClick={() => { touch(); editor.send({ type: "list item.toggle", listItem: "bullet" }); editor.send({ type: "focus" }); }} className={toolButton(list === "bullet")}><PiListBullets size={16} /></button>
        <button type="button" aria-label="Numbered list" title="Numbered list" aria-pressed={list === "number"} onMouseDown={(event) => event.preventDefault()} onClick={() => { touch(); editor.send({ type: "list item.toggle", listItem: "number" }); editor.send({ type: "focus" }); }} className={toolButton(list === "number")}><PiListNumbers size={16} /></button>
        <button type="button" aria-label={linked ? "Remove link" : "Add link"} title={linked ? "Remove link" : "Add link"} aria-pressed={linked} onMouseDown={(event) => event.preventDefault()} onClick={() => void toggleLink()} className={toolButton(linked)}><PiLink size={16} /></button>
        <button type="button" aria-label="Add image" title="Add image" onClick={() => file.current?.click()} className={toolButton(false)}><PiImage size={16} /></button>
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" tabIndex={-1} onChange={(event) => { const picked = event.target.files?.[0]; event.target.value = ""; void addImage(picked); }} />
      </div>
      {status && <p role="status" className="px-1 pt-1 text-xs text-[#f0a08a]">{status}</p>}
    </div>
  );
}

/** Reports the live value after a real edit, so opening an article never marks it as changed. */
function ValueBridge({ touched, onChange }: { touched: React.RefObject<boolean>; onChange: (blocks: any[]) => void }) {
  const editor = useEditor();
  const value = useEditorSelector(editor, (snapshot) => snapshot.context.value);
  const latest = useRef(onChange);
  useEffect(() => { latest.current = onChange; }, [onChange]);
  useEffect(() => {
    if (touched.current) latest.current((value ?? []) as any[]);
  }, [value, touched]);
  return null;
}

export default function SanityBodyEditor({ value, onChange }: { value: any[]; onChange: (blocks: any[]) => void }) {
  const touched = useRef(false);
  const touch = () => { touched.current = true; };
  return (
    <div className="border border-white/15" data-testid="sanity-body-editor">
      <EditorProvider initialConfig={{ schemaDefinition, initialValue: value.length ? value : undefined }}>
        <ValueBridge touched={touched} onChange={onChange} />
        <Toolbar touch={touch} />
        <div onKeyDownCapture={touch} onBeforeInputCapture={touch} onPasteCapture={touch} onDropCapture={touch} onCutCapture={touch}>
          <PortableTextEditable
            aria-label="Article text"
            className="max-h-[70vh] min-h-64 overflow-y-auto px-4 py-3 text-[15px] text-[#faf8f4] outline-none"
            renderStyle={renderStyle}
            renderDecorator={renderDecorator}
            renderAnnotation={renderAnnotation}
            renderBlock={renderBlock}
            renderListItem={({ children }) => <>{children}</>}
            renderPlaceholder={() => <span className="text-white/35">Start writing…</span>}
          />
        </div>
      </EditorProvider>
    </div>
  );
}
