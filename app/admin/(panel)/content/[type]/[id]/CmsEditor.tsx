"use client";
/* eslint-disable @typescript-eslint/no-explicit-any -- Document values follow the CMS schema at runtime. */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { PiArrowDown, PiArrowLeft, PiArrowUp, PiCaretDown, PiEye, PiPencilSimple, PiPlus, PiShareNetwork, PiTrash, PiUsers, PiX } from "react-icons/pi";
import { confirmDialog, useUnsavedLinkGuard } from "@/components/admin/Dialogs";
import { uploadAsset } from "@/lib/cms/upload";
import { fieldVisible, type CmsDocumentType, type CmsField } from "@/lib/cms/types";
import MediaPreview from "./MediaPreview";
import PromoteActions from "@/components/admin/PromoteActions";
import WordcraftPreload, { preloadWordEditor } from "@/components/admin/WordcraftPreload";
import Select from "@/components/admin/Select";

const WordEditorDialog = dynamic(() => import("./WordEditorDialog"), { ssr: false });
const SanityBodyEditor = dynamic(() => import("./SanityBodyEditor"), { ssr: false, loading: () => <p className="border border-white/15 p-4 text-sm text-white/50">Opening the editor…</p> });
const ArticlePreview = dynamic(() => import("./ArticlePreview"), { ssr: false });
const ShareDialog = dynamic(() => import("../../../ShareDialog"), { ssr: false });

type BodyEditor = "sanity" | "word";
const BODY_EDITOR_KEY = "pavani.bodyEditor";
const BodyEditorContext = createContext<BodyEditor>("sanity");

type Value = any;
const FIELD = "w-full border border-white/15 bg-transparent px-3 py-2.5 text-sm text-[#faf8f4] outline-none placeholder:text-white/30 focus:border-[#a8323c]";
const SMALL = "press flex h-9 w-9 shrink-0 items-center justify-center border border-white/15 text-white/65 hover:text-white disabled:opacity-30";
const ADD = "press inline-flex min-h-10 items-center gap-2 border border-white/20 px-3 text-xs";
const key = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);

async function cms(body: object) {
  const response = await fetch("/api/admin/cms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "The change could not be saved.");
  // Parsed here so every caller gets the server's error text.
  return data;
}


const slugify = (text: string, max = 96) =>
  text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, max);

function emptyFor(member: CmsField): Value {
  if (member.type === "image" || member.type === "file") return { _type: member.type, _key: key() };
  if (member.type === "reference") return { _type: "reference", _key: key() };
  if (member.type === "object" || member.fields) return { _type: member.name, _key: key() };
  return "";
}

/** Array rows that were added but never filled in are not saved. */
function prune(value: Value): Value {
  if (Array.isArray(value)) {
    return value
      .filter((item) => !(item && typeof item === "object" && Object.keys(item).every((name) => name === "_type" || name === "_key")))
      .map(prune);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, prune(item)]));
  }
  return value;
}

function setOrRemove(object: Value, name: string, value: Value) {
  const next = { ...(object ?? {}) };
  if (value === undefined || value === "" || value === null) delete next[name];
  else next[name] = value;
  return next;
}

function Shell({ field, id, children }: { field: CmsField; id: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-white/85">
        {field.title}{field.required && <span className="text-[#f0a08a]"> *</span>}
      </label>
      {field.description && <p className="mt-1 text-xs leading-relaxed text-white/60">{field.description}</p>}
      <div className="mt-2">{children}</div>
    </div>
  );
}

function AssetInput({ field, value, onChange, id }: { field: CmsField; value: Value; onChange: (value: Value) => void; id: string }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const kind = field.type === "file" ? "file" : "image";
  const ref = value?.asset?._ref as string | undefined;
  const isVideoField = /video/i.test(field.name);

  async function upload(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const data = await uploadAsset(file, kind, setProgress);
      onChange({ ...(value ?? {}), _type: kind, asset: { _type: "reference", _ref: data.assetId } });
    } catch (failure) {
      setError(failure instanceof Error && failure.message ? failure.message : "The upload failed.");
    } finally {
      setBusy(false);
    }
  }

  const extras = (field.fields ?? []).filter((item) => item.name !== "asset");
  return (
    <div className="border border-white/10 p-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className={ref || value?.externalUrl ? "w-full" : ""}>
          <MediaPreview assetRef={ref} url={value?.externalUrl} kind={isVideoField ? "video" : kind} size={ref?.startsWith("image-") || (!ref && kind === "image") ? "sm" : "md"} />
        </div>
        <label className="press inline-flex min-h-10 cursor-pointer items-center border border-white/20 px-3 text-xs">
          {busy ? `Uploading ${progress}%` : ref ? "Replace" : isVideoField ? "Upload video" : kind === "image" ? "Upload photo" : "Upload file"}
          <input id={id} type="file" accept={kind === "image" ? "image/jpeg,image/png,image/webp,image/gif" : isVideoField ? "video/mp4,video/quicktime,video/webm" : "application/pdf,.docx,image/*,video/*"} disabled={busy} className="sr-only" onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ""; }} />
        </label>
        {ref && <button type="button" onClick={() => { const next = { ...value }; delete next.asset; delete next.hotspot; delete next.crop; onChange(Object.keys(next).filter((item) => !item.startsWith("_")).length ? next : undefined); }} className="min-h-10 px-2 text-xs text-[#f0a08a]">Remove</button>}
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-[#f0a08a]">{error}</p>}
      {extras.length > 0 && <div className="mt-3 grid gap-3"><Fields fields={extras} value={value ?? {}} document={value ?? {}} onChange={(next) => onChange({ _type: kind, ...next })} prefix={id} /></div>}
    </div>
  );
}

function ReferenceInput({ field, value, onChange, id }: { field: CmsField; value: Value; onChange: (value: Value) => void; id: string }) {
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<{ id: string; title: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const ref = value?._ref as string | undefined;

  useEffect(() => {
    if (!ref) return;
    let active = true;
    cms({ op: "referenceTitle", id: ref }).then((data) => { if (active) setTitle(data.title ?? "Missing item"); }).catch(() => undefined);
    return () => { active = false; };
  }, [ref]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      cms({ op: "references", types: field.to, search }).then((data) => setItems(data.items)).catch(() => setItems([]));
    }, 200);
    return () => clearTimeout(timer);
  }, [open, search, field.to]);

  if (ref && !open) {
    return (
      <div className="flex items-center justify-between gap-2 border border-white/15 px-3 py-1.5 text-sm">
        <span className="truncate">{title || "Loading…"}</span>
        <span className="flex shrink-0 gap-1">
          <button type="button" onClick={() => setOpen(true)} className="min-h-9 px-2 text-xs text-[#cea8aa]">Change</button>
          <button type="button" aria-label={`Clear ${field.title}`} onClick={() => onChange(undefined)} className="min-h-9 px-2 text-white/50"><PiX size={13} /></button>
        </span>
      </div>
    );
  }
  return (
    <div className="relative">
      <input id={id} value={search} onFocus={() => setOpen(true)} onChange={(event) => setSearch(event.target.value)} onBlur={() => setTimeout(() => setOpen(false), 150)} placeholder="Search…" className={FIELD} />
      {open && items.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto border border-white/15 bg-[#2c2420] shadow-2xl">
          {items.map((item) => (
            <li key={item.id}>
              <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => { onChange({ ...(value?._key ? { _key: value._key } : {}), _type: "reference", _ref: item.id }); setTitle(item.title); setOpen(false); setSearch(""); }} className="min-h-10 w-full truncate px-3 text-left text-sm hover:bg-white/10">
                {item.title}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const blockText = (block: Value) => (block.children ?? []).map((child: Value) => child.text ?? "").join("");

/** Rich text opens in the full Word editor. Citations, callouts and images travel through it safely. */
function PortableTextInput({ field, value, onChange, document }: { field: CmsField; value: Value; onChange: (value: Value) => void; document?: Value }) {
  const bodyEditor = useContext(BodyEditorContext);
  const blocks: Value[] = Array.isArray(value) ? value : [];
  const [editing, setEditing] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const words = blocks.reduce((total, block) => total + (block._type === "block" ? blockText(block).trim().split(/\s+/).filter(Boolean).length : 0), 0);
  const rich = blocks.filter((block) => block._type !== "block").length;
  const preview = blocks.filter((block) => block._type === "block" && blockText(block).trim()).slice(0, 2).map(blockText).join(" ");
  if (bodyEditor === "sanity") return <SanityBodyEditor value={blocks} onChange={(next) => onChange(next.length ? next : undefined)} />;
  return (
    <div className="border border-white/15 p-3">
      {preview || rich ? (
        document ? (
          <div className="max-h-[32rem] overflow-y-auto overscroll-contain border border-white/10 bg-[#1c1714] p-3 sm:p-4">
            <ArticlePreview doc={{ ...document, content: blocks }} />
          </div>
        ) : <p className="line-clamp-3 text-sm leading-relaxed text-white/65">{preview}</p>
      ) : <p className="text-sm text-white/40">Nothing written yet.</p>}
      <p className="mt-2 text-xs text-white/40">{words} words{rich ? ` · ${rich} rich block${rich === 1 ? "" : "s"}` : ""}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onPointerEnter={preloadWordEditor} onFocus={preloadWordEditor} onClick={() => { setFile(null); setEditing(true); }} className="press min-h-11 border border-[#a8323c] bg-[#82000d] px-4 text-sm font-semibold text-[#faf8f4]">Open Word editor</button>
        <label className="press inline-flex min-h-11 cursor-pointer items-center border border-white/20 px-4 text-sm font-semibold">
          Upload Word file
          <input type="file" accept=".docx,.doc,.odt,.rtf,.md,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only" onChange={async (event) => { const picked = event.target.files?.[0]; event.target.value = ""; if (!picked) return; if (blocks.length && !(await confirmDialog({ title: "Replace the current text?", body: `The article text will be replaced with ${picked.name}.`, confirmLabel: "Replace", danger: true }))) return; setFile(picked); setEditing(true); }} />
        </label>
      </div>
      {editing && <WordEditorDialog title={field.title} value={blocks} file={file} doc={document} onApply={(next) => onChange(next.length ? next : undefined)} onClose={() => setEditing(false)} />}
    </div>
  );
}

function ArrayInput({ field, value, onChange, document, id }: { field: CmsField; value: Value; onChange: (value: Value) => void; document: Value; id: string }) {
  const items: Value[] = Array.isArray(value) ? value : [];
  const members = field.of ?? [];
  const update = (next: Value[]) => onChange(next.length ? next : undefined);
  const stringsOnly = members.length === 1 && members[0].type === "string";
  const [tag, setTag] = useState("");

  if (stringsOnly && field.list) {
    const groups = [...new Set(field.list.map((option) => option.group ?? ""))];
    return (
      <div className="grid gap-3">
        {groups.map((group) => (
          <div key={group}>
            {group && <p className="mb-1.5 text-[10px] uppercase tracking-[0.12em] text-white/40">{group}</p>}
            <div className="flex flex-wrap gap-1.5">
              {field.list!.filter((option) => (option.group ?? "") === group).map((option) => {
                const on = items.includes(option.value);
                return <button key={option.value} type="button" aria-pressed={on} onClick={() => update(on ? items.filter((item) => item !== option.value) : [...items, option.value])} className={`min-h-9 border px-2.5 text-xs ${on ? "border-[#a8323c] bg-[#82000d]/25" : "border-white/15 text-white/55"}`}>{option.title}</button>;
              })}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (stringsOnly) {
    const add = () => {
      const text = tag.trim();
      if (text && !items.includes(text)) update([...items, text]);
      setTag("");
    };
    return (
      <div>
        <div className="flex flex-wrap gap-1.5">
          {items.map((item) => (
            <span key={item} className="inline-flex max-w-full items-center gap-1 border border-white/15 px-2 py-1 text-xs">
              <span className="truncate">{item}</span>
              <button type="button" aria-label={`Remove ${item}`} onClick={() => update(items.filter((other) => other !== item))}><PiX size={11} /></button>
            </span>
          ))}
        </div>
        <input id={id} value={tag} onChange={(event) => setTag(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); add(); } }} onBlur={add} placeholder="Type and press Enter" className={`${FIELD} mt-2`} />
      </div>
    );
  }

  const memberFor = (item: Value) => members.find((member) => member.name === item?._type || member.type === item?._type) ?? members[0];
  const move = (index: number, delta: number) => {
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    update(next);
  };

  return (
    <div className="grid gap-2">
      {items.map((item, index) => {
        const member = memberFor(item);
        return (
          <div key={item?._key ?? index} className="border border-white/10 bg-white/[0.02] p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="truncate text-xs text-white/50">{member?.title ?? "Item"} {index + 1}</span>
              <span className="flex gap-1">
                <button type="button" aria-label="Move up" disabled={index === 0} onClick={() => move(index, -1)} className={SMALL}><PiArrowUp size={13} /></button>
                <button type="button" aria-label="Move down" disabled={index === items.length - 1} onClick={() => move(index, 1)} className={SMALL}><PiArrowDown size={13} /></button>
                <button type="button" aria-label="Remove item" onClick={() => update(items.filter((_, position) => position !== index))} className={SMALL}><PiTrash size={13} /></button>
              </span>
            </div>
            {member && (
              <SingleField
                field={{ ...member, title: "", description: undefined }}
                value={item}
                document={document}
                id={`${id}-${index}`}
                bare
                onChange={(next) => update(items.map((value, position) => {
                  if (position !== index) return value;
                  if (next === undefined) return emptyFor(member);
                  return typeof next === "object" ? { ...next, _key: item?._key ?? key(), ...(item?._type ? { _type: item._type } : {}) } : next;
                }))}
              />
            )}
          </div>
        );
      })}
      <div className="flex flex-wrap gap-2">
        {members.map((member) => (
          <button key={member.name + member.type} type="button" onClick={() => update([...items, emptyFor(member)])} className={ADD}><PiPlus size={13} />{member.title || "Item"}</button>
        ))}
      </div>
    </div>
  );
}

function SingleField({ field, value, onChange, document, id, bare = false }: { field: CmsField; value: Value; onChange: (value: Value) => void; document: Value; id: string; bare?: boolean }) {
  let control: React.ReactNode;
  switch (field.type) {
    case "text":
      control = <textarea id={id} rows={field.rows ?? 4} value={value ?? ""} onChange={(event) => onChange(event.target.value)} className={`${FIELD} resize-y`} />;
      break;
    case "number":
      control = <input id={id} type="number" step="any" value={value ?? ""} onChange={(event) => onChange(event.target.value === "" ? undefined : Number(event.target.value))} className={FIELD} />;
      break;
    case "boolean":
      control = (
        <label className="inline-flex min-h-10 items-center gap-2 text-sm">
          <input id={id} type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} className="h-4 w-4 accent-[#a8323c]" />
          {value ? "Yes" : "No"}
        </label>
      );
      break;
    case "url": {
      const input = <input id={id} type="url" value={value ?? ""} onChange={(event) => onChange(event.target.value)} placeholder="https://" className={FIELD} />;
      const media = /video|image|photo/i.test(field.name) || /^(externalImage|externalVideo)$/.test(String(document?._type ?? ""));
      control = media && value ? <div className="grid gap-2">{input}<MediaPreview url={value} kind={/video/i.test(field.name) ? "video" : undefined} /></div> : input;
      break;
    }
    case "email":
      control = <input id={id} type="email" value={value ?? ""} onChange={(event) => onChange(event.target.value)} className={FIELD} />;
      break;
    case "date":
      control = <input id={id} type="date" value={value ?? ""} onChange={(event) => onChange(event.target.value)} className={FIELD} />;
      break;
    case "datetime": {
      const date = value ? new Date(value) : null;
      const local = date && !Number.isNaN(date.getTime()) ? new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
      control = <input id={id} type="datetime-local" value={local} onChange={(event) => onChange(event.target.value ? new Date(event.target.value).toISOString() : undefined)} className={FIELD} />;
      break;
    }
    case "slug":
      control = (
        <div className="flex gap-2">
          <input id={id} value={value?.current ?? ""} onChange={(event) => onChange(event.target.value ? { _type: "slug", current: event.target.value } : undefined)} className={`${FIELD} min-w-0`} />
          {field.source && <button type="button" onClick={() => { const generated = slugify(String(document?.[field.source!] ?? ""), field.maxLength); if (generated) onChange({ _type: "slug", current: generated }); }} className="press min-h-10 shrink-0 border border-white/20 px-3 text-xs">Generate</button>}
        </div>
      );
      break;
    case "image":
    case "file":
      control = <AssetInput field={field} value={value} onChange={onChange} id={id} />;
      break;
    case "reference":
      control = <ReferenceInput field={field} value={value} onChange={onChange} id={id} />;
      break;
    case "portableText":
      control = <PortableTextInput field={field} value={value} onChange={onChange} document={document} />;
      break;
    case "array":
      control = <ArrayInput field={field} value={value} onChange={onChange} document={document} id={id} />;
      break;
    case "object":
      if ((field.name === "externalImage" || field.name === "externalVideo") && value?.url) {
        control = (
          <div className="grid gap-3">
            <MediaPreview url={value.url} kind={field.name === "externalVideo" ? "video" : "image"} />
            <Fields fields={field.fields ?? []} value={value ?? {}} document={document} prefix={id} onChange={(next) => onChange(Object.keys(next).some((item) => !item.startsWith("_")) ? next : undefined)} />
          </div>
        );
        break;
      }
      control = (
        <div className={bare ? "grid gap-3" : "grid gap-3 border border-white/10 p-3"}>
          <Fields fields={field.fields ?? []} value={value ?? {}} document={document} prefix={id} onChange={(next) => onChange(Object.keys(next).some((item) => !item.startsWith("_")) ? next : undefined)} />
        </div>
      );
      break;
    default:
      control = field.list ? (
        <Select id={id} value={value ?? ""} onChange={(next) => onChange(next || undefined)} label={field.title} placeholder="Select" options={[...(field.required ? [] : [{ value: "", label: "None" }]), ...field.list.map((option) => ({ value: String(option.value), label: option.title, group: option.group }))]} />
      ) : (
        <input id={id} value={value ?? ""} maxLength={field.max} onChange={(event) => onChange(event.target.value)} className={FIELD} />
      );
  }
  return bare ? <>{control}</> : <Shell field={field} id={id}>{control}</Shell>;
}

function Fields({ fields, value, onChange, document, prefix }: { fields: CmsField[]; value: Value; onChange: (value: Value) => void; document: Value; prefix: string }) {
  return (
    <>
      {fields.filter((field) => fieldVisible(field, document, value ?? {})).map((field) => (
        <SingleField key={field.name} field={field} id={`${prefix}-${field.name}`} value={value?.[field.name]} document={document} onChange={(next) => onChange(setOrRemove(value, field.name, next))} />
      ))}
    </>
  );
}

/** Words in a rich-text article, for the reading-time note. */
function wordCount(blocks: Value): number {
  if (!Array.isArray(blocks)) return 0;
  return blocks.reduce((total: number, block: Value) => total + (block?._type === "block" ? blockText(block).trim().split(/\s+/).filter(Boolean).length : 0), 0);
}

const hasContent = (value: Value): boolean => {
  if (value === undefined || value === null || value === "" || value === false) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.entries(value).some(([name, item]) => !name.startsWith("_") && hasContent(item));
  return true;
};

/** A borderless textarea that grows with its text, so the title and summary read like the page, not a form. */
function GrowingText({ className, value, onChange, ...rest }: Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value"> & { value: string; onChange: (value: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [value]);
  return <textarea ref={ref} rows={1} value={value} onChange={(event) => onChange(event.target.value)} className={`block w-full resize-none overflow-hidden border-0 bg-transparent p-0 outline-none ${className ?? ""}`} {...rest} />;
}

/**
 * Insights open writing-first: the headline, summary and article fill the page, and everything else sits in quiet
 * collapsible sections beside it (or below it, when the editor itself is narrow).
 */
const POST_GROUPS: { title: string; fields: string[]; open?: boolean; hint?: string }[] = [
  { title: "Cover photo", fields: ["coverImage"], open: true },
  { title: "Topic", fields: ["category", "featured"], open: true },
  { title: "Reader summary", fields: ["tldr", "keyTakeaways"], hint: "Shown above the article for readers who want the answer first. Search engines and AI answers quote it too." },
  { title: "Sources", fields: ["furtherReading"] },
  { title: "Publishing", fields: ["publishedAt", "slug", "externalUrl"] },
  { title: "Search appearance", fields: ["seo"], hint: "Optional. Leave the title and description empty to use the headline and summary." },
];

function PostLayout({ schema, doc, onChange }: { schema: CmsDocumentType; doc: Value; onChange: (next: Value) => void }) {
  const field = (name: string) => schema.fields.find((item) => item.name === name);
  const set = (name: string, next: Value) => onChange(setOrRemove(doc, name, next));
  const title = field("title");
  const excerpt = field("excerpt");
  const body = field("content");
  const seo = field("seo");
  const words = wordCount(doc.content);
  const grouped = new Set(["title", "excerpt", "content", ...POST_GROUPS.flatMap((group) => group.fields)]);
  const leftovers = schema.fields.filter((item) => !grouped.has(item.name) && fieldVisible(item, doc, doc));
  const previewTitle = String(doc.seo?.metaTitle || doc.title || "Insight headline");
  const previewText = String(doc.seo?.metaDescription || doc.excerpt || "The summary appears here in search results.");
  return (
    // Sized by the editor's own width (the Content menu sits beside it), not the window's.
    <div className="@container">
      <div className="grid gap-5 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 border border-white/10 bg-[#251e1a] p-5 sm:p-8">
          {title && (
            <GrowingText
              id="cms-title"
              aria-label={title.title}
              value={doc.title ?? ""}
              maxLength={title.max}
              onChange={(next) => set("title", next.replace(/\n/g, " "))}
              placeholder="Headline"
              className="text-3xl font-semibold leading-tight tracking-[-0.015em] text-[#faf8f4] placeholder:text-white/40 sm:text-4xl"
            />
          )}
          {excerpt && (
            <GrowingText
              id="cms-excerpt"
              aria-label={excerpt.title}
              value={doc.excerpt ?? ""}
              maxLength={excerpt.max}
              onChange={(next) => set("excerpt", next)}
              placeholder="A one or two sentence summary, shown under the headline on the Insights page and in search results"
              className="mt-4 border-b border-white/10 pb-5 text-lg leading-relaxed text-white/80 placeholder:text-white/45"
            />
          )}
          {excerpt?.max && (doc.excerpt ?? "").length > excerpt.max * 0.8 && <p className="mt-1 text-right text-xs text-white/60 tabular-nums">{(doc.excerpt ?? "").length}/{excerpt.max}</p>}
          {body && (
            <div className="mt-6">
              <SingleField field={body} id="cms-content" value={doc.content} document={doc} onChange={(next) => set("content", next)} bare />
              <p className="mt-3 text-xs text-white/65 tabular-nums">
                {words.toLocaleString()} word{words === 1 ? "" : "s"} · about {Math.max(1, Math.round(words / 220))} min read
              </p>
            </div>
          )}
        </div>
        <aside aria-label="Article settings" className="grid content-start gap-3 @4xl:sticky @4xl:top-4 @4xl:max-h-[calc(100dvh-7rem)] @4xl:overflow-y-auto @4xl:overscroll-contain">
          {POST_GROUPS.map((group) => {
            const fields = group.fields.map(field).filter((item): item is CmsField => Boolean(item) && fieldVisible(item!, doc, doc));
            if (!fields.length) return null;
            const filled = fields.filter((item) => hasContent(doc[item.name])).length;
            return (
              <details key={group.title} open={group.open} className="group border border-white/10 bg-[#251e1a]">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">
                  {group.title}
                  <span className="flex items-center gap-2 text-xs font-normal text-white/65">
                    {filled ? `${filled} of ${fields.length} set` : "Empty"}
                    <PiCaretDown size={13} aria-hidden="true" className="transition-transform duration-200 group-open:rotate-180" />
                  </span>
                </summary>
                <div className="grid gap-4 border-t border-white/10 p-4">
                  {group.hint && <p className="text-xs leading-relaxed text-white/65">{group.hint}</p>}
                  {group.title === "Search appearance" && (
                    <div className="site-preview bg-white p-3 font-[Arial,sans-serif]" aria-label="How it may look on Google">
                      <p className="truncate text-xs text-[#202124]">pavanirealtyco.com › insights › {doc.slug?.current || "…"}</p>
                      <p className="mt-0.5 truncate text-[17px] leading-snug text-[#1a0dab]">{previewTitle}</p>
                      <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-[#4d5156]">{previewText}</p>
                    </div>
                  )}
                  {fields.map((item) =>
                    item === seo ? (
                      <Fields key={item.name} fields={item.fields ?? []} value={doc.seo ?? {}} document={doc} prefix="cms-seo" onChange={(next) => set("seo", Object.keys(next).some((name) => !name.startsWith("_")) ? next : undefined)} />
                    ) : (
                      <SingleField key={item.name} field={item} id={`cms-${item.name}`} value={doc[item.name]} document={doc} onChange={(next) => set(item.name, next)} />
                    )
                  )}
                </div>
              </details>
            );
          })}
          {leftovers.length > 0 && (
            <details className="group border border-white/10 bg-[#251e1a]">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">More<PiCaretDown size={13} aria-hidden="true" className="transition-transform duration-200 group-open:rotate-180" /></summary>
              <div className="grid gap-4 border-t border-white/10 p-4">
                <Fields fields={leftovers} value={doc} document={doc} prefix="cms" onChange={onChange} />
              </div>
            </details>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function CmsEditor({ schema, initial, rev, hasPublished, hasDraft, isNew, singleton, coEditor = false }: {
  schema: CmsDocumentType;
  initial: Value;
  rev: string | null;
  hasPublished: boolean;
  hasDraft: boolean;
  isNew: boolean;
  singleton: boolean;
  coEditor?: boolean;
}) {
  const router = useRouter();
  const [doc, setDoc] = useState<Value>(initial);
  const [revision, setRevision] = useState(rev);
  const [published, setPublished] = useState(hasPublished);
  const [draft, setDraft] = useState(hasDraft);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [created, setCreated] = useState(!isNew);
  const [bodyEditor, setBodyEditor] = useState<BodyEditor>("sanity");
  const [view, setView] = useState<"edit" | "preview">("edit");
  const [sharing, setSharing] = useState(false);
  const hasBody = schema.fields.some((field) => field.type === "portableText");
  const isPost = schema.name === "post";
  const width = isPost ? "max-w-6xl" : "max-w-3xl";
  const liveSlug = (doc.slug as { current?: string } | undefined)?.current;
  const liveUrl = liveSlug && (schema.name === "property" || schema.name === "post")
    ? `${(process.env.NEXT_PUBLIC_SITE_URL || "https://www.pavanirealtyco.com").replace(/\/+$/, "")}/${schema.name === "property" ? "properties" : "insights"}/${encodeURIComponent(liveSlug)}`
    : null;
  useUnsavedLinkGuard(dirty);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        if (window.localStorage.getItem(BODY_EDITOR_KEY) === "word") setBodyEditor("word");
      } catch {
        // Private browsing keeps the default editor.
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  function chooseEditor(next: BodyEditor) {
    setBodyEditor(next);
    try {
      window.localStorage.setItem(BODY_EDITOR_KEY, next);
    } catch {
      // The choice still applies to this page.
    }
  }

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const backHref = coEditor ? "/admin/shared" : singleton ? "/admin/content" : `/admin/content/${schema.name}${doc.listingType ? `?listing=${doc.listingType}` : ""}`;
  const id = doc._id as string;
  const update = (next: Value) => {
    setDoc({ ...next, _id: id, _type: schema.name, ...(doc._rev ? { _rev: doc._rev } : {}) });
    setDirty(true);
    setMessage(null);
  };

  async function run(op: "save" | "publish") {
    setBusy(op);
    setMessage(null);
    try {
      const { doc: saved } = await cms({ op, type: schema.name, id, value: prune(doc), rev: revision });
      setDoc({ ...saved, _id: id });
      setRevision(saved._rev);
      setDirty(false);
      setDraft(op === "save");
      if (op === "publish") setPublished(true);
      setMessage({ ok: true, text: op === "publish" ? "Published. The website updates within a minute." : "Draft saved." });
      if (!created) {
        setCreated(true);
        router.replace(`/admin/content/${schema.name}/${encodeURIComponent(id)}`);
      }
    } catch (failure) {
      setMessage({ ok: false, text: failure instanceof Error ? failure.message : "That failed." });
    } finally {
      setBusy("");
    }
  }

  async function remove(op: "discard" | "delete") {
    const ok = await confirmDialog(op === "discard"
      ? published
        ? { title: "Discard this draft?", body: "Your draft changes will be removed and the published version will stay.", confirmLabel: "Discard draft", danger: true }
        : { title: "Discard this draft?", body: `“${String(doc.title ?? doc.name ?? "This item")}” has never been published, so discarding the draft removes it. The website does not change.`, confirmLabel: "Discard draft", danger: true }
      : { title: "Delete permanently?", body: `“${String(doc.title ?? doc.name ?? "This item")}” will be deleted. This cannot be undone.`, confirmLabel: "Delete", danger: true });
    if (!ok) return;
    setBusy(op);
    setMessage(null);
    try {
      await cms({ op, type: schema.name, id });
      setDirty(false);
      if (op === "delete" || (!published && !singleton)) {
        router.push(backHref);
        router.refresh();
      } else window.location.reload();
    } catch (failure) {
      setMessage({ ok: false, text: failure instanceof Error ? failure.message : "That failed." });
      setBusy("");
    }
  }

  return (
    <div className={`mx-auto ${width}`}>
      <Link href={backHref} className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#e0868c] lg:hidden">
        <PiArrowLeft size={13} aria-hidden="true" />
        Back
      </Link>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
        {isPost ? (
          <div className="min-w-0">
            <p className="text-sm text-white/65">Insight</p>
            <h1 className="sr-only">{String(doc.title || "New insight")}</h1>
          </div>
        ) : (
          <h1 className="min-w-0 break-words text-3xl">{String(doc.title ?? doc.name ?? schema.title)}</h1>
        )}
        <span className={`border px-2 py-1 text-xs font-semibold ${draft || dirty ? "border-[#d1b97e]/60 text-[#d1b97e]" : "border-[#a8323c]/60 text-[#cea8aa]"}`}>
          {dirty ? "Unsaved" : draft ? (published ? "Draft changes" : "Draft") : published ? "Published" : "New"}
        </span>
      </div>
      {(hasBody || (created && !singleton && !coEditor)) && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {hasBody && (
            <>
              <div className="flex border border-white/15" role="group" aria-label="View">
                <button type="button" aria-pressed={view === "edit"} onClick={() => setView("edit")} className={`inline-flex min-h-11 items-center gap-1.5 px-3 text-xs ${view === "edit" ? "bg-[#82000d] text-white" : "text-white/60"}`}><PiPencilSimple size={14} aria-hidden="true" /> Edit</button>
                <button type="button" aria-pressed={view === "preview"} onClick={() => setView("preview")} className={`inline-flex min-h-11 items-center gap-1.5 px-3 text-xs ${view === "preview" ? "bg-[#82000d] text-white" : "text-white/60"}`}><PiEye size={14} aria-hidden="true" /> Preview</button>
              </div>
              {view === "edit" && (
                <div className="flex items-center gap-2 text-xs text-white/50">
                  <span className="hidden sm:inline">Write in</span>
                  <div className="relative grid grid-cols-2 border border-white/15" role="radiogroup" aria-label="Choose editor">
                    <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1/2 bg-white/[0.09] transition-transform duration-200 [transition-timing-function:var(--ease-out-strong)] ${bodyEditor === "word" ? "translate-x-full" : ""}`} />
                    {([["sanity", "Rich editor", "Inline, with images and embeds"], ["word", "Word", "Full document view"]] as const).map(([id, label, hint]) => (
                      <button key={id} type="button" role="radio" aria-checked={bodyEditor === id} title={hint} onClick={async () => { if (bodyEditor === id) return; if (!dirty || await confirmDialog({ title: "Switch editor?", body: "Your unsaved text is kept.", confirmLabel: "Switch" })) chooseEditor(id); }} className={`relative min-h-11 px-3 text-xs transition-colors ${bodyEditor === id ? "text-white" : "text-white/55 hover:text-white/80"}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
          {created && !singleton && !coEditor && (
            <button type="button" onClick={() => setSharing(true)} className="press ml-auto inline-flex min-h-11 items-center gap-1.5 border border-white/20 px-3 text-xs"><PiUsers size={14} aria-hidden="true" /> Share to co-edit</button>
          )}
        </div>
      )}
      {coEditor && <p className="mt-3 border border-[#a8323c]/40 bg-[#82000d]/15 p-3 text-xs text-white/75">You are co-editing this item. Save your changes as a draft, and the Pavani team will publish it.</p>}
      {/* Insights can be written in Word: fetch it in the background so it opens at once. */}
      {isPost && <WordcraftPreload />}
      {view === "preview" && <div className="mt-5"><ArticlePreview doc={doc} /></div>}
      <BodyEditorContext.Provider value={bodyEditor}>
        {isPost ? (
          <div className={`mt-5 ${view === "preview" ? "hidden" : ""}`}>
            <PostLayout schema={schema} doc={doc} onChange={update} />
          </div>
        ) : (
          <div className={`mt-5 grid gap-5 border border-white/10 bg-[#251e1a] p-4 sm:p-6 ${view === "preview" ? "hidden" : ""}`}>
            <Fields fields={schema.fields} value={doc} document={doc} prefix="cms" onChange={update} />
          </div>
        )}
      </BodyEditorContext.Provider>
      {/* Published listings and insights: send to search engines, check in Google, promote or share (lib/promote.ts). */}
      {published && !coEditor && (schema.name === "property" || schema.name === "post") && (
        <div className="mt-5">
          <PromoteActions type={schema.name} id={id} url={liveUrl} />
        </div>
      )}
      {sharing && <ShareDialog kind="content" itemId={`${schema.name}:${id}`} title={String(doc.title ?? doc.name ?? schema.title)} link={`${window.location.origin}/admin/content/${schema.name}/${encodeURIComponent(id)}`} onClose={() => setSharing(false)} />}
      <div className="sticky bottom-0 z-20 -mx-4 mt-5 border-t border-white/10 bg-[#1c1714]/95 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-md">
        <div className={`mx-auto flex flex-wrap items-center gap-2 ${width}`}>
          {message && <p role={message.ok ? "status" : "alert"} className={`w-full text-sm ${message.ok ? "text-[#cea8aa]" : "text-[#f0a08a]"}`}>{message.text}</p>}
          {!coEditor && !singleton && created && <button type="button" disabled={Boolean(busy)} onClick={() => remove("delete")} className="press min-h-11 border border-[#f0a08a]/40 px-3 text-sm font-semibold text-[#f0a08a] disabled:opacity-50">Delete</button>}
          {/* A never-published page (which cannot be deleted) can have its draft discarded too; other items also have Delete. */}
          {!coEditor && created && draft && (published || singleton) && <button type="button" disabled={Boolean(busy)} onClick={() => remove("discard")} className="press min-h-11 border border-white/20 px-3 text-sm font-semibold disabled:opacity-50">Discard</button>}
          {!coEditor && schema.name === "post" && published && !dirty && !draft && (
            <Link href={`/admin/posts?insight=${encodeURIComponent(id)}`} className="press inline-flex min-h-11 items-center gap-2 border border-[#a8323c] px-3 text-sm font-semibold text-[#cea8aa]">
              <PiShareNetwork size={14} aria-hidden="true" />
              Share to social
            </Link>
          )}
          <div className="ml-auto flex gap-2">
            <button type="button" disabled={Boolean(busy) || !dirty} onClick={() => run("save")} className="press min-h-11 border border-white/20 px-4 text-sm font-semibold disabled:opacity-40">{busy === "save" ? "Saving" : "Save draft"}</button>
            {!coEditor && (
            <button type="button" disabled={Boolean(busy) || (!dirty && !draft && published)} onClick={() => run("publish")} className="press min-h-11 border border-[#a8323c] bg-[#82000d] px-5 text-sm font-semibold text-[#faf8f4] disabled:opacity-40">{busy === "publish" ? "Publishing" : "Publish"}</button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
