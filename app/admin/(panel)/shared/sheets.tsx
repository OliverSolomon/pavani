"use client";
/* eslint-disable @next/next/no-img-element -- link previews come from many sites. */

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PiBuildings, PiFileText, PiFolderSimple, PiHandshake, PiImage, PiPaperPlaneTilt, PiUploadSimple, PiVideoCamera, PiX } from "react-icons/pi";
import { Avatar, AvatarStack } from "@/components/admin/Avatars";
import { PeoplePicker, PropertyPicker, type PersonOption } from "@/components/admin/Pickers";
import Select from "@/components/admin/Select";
import Sheet from "@/components/admin/Sheet";
import { firstUrl, formatBytes, kindOf } from "@/lib/clientMedia";
import type { InboxCollection } from "@/lib/inbox";
import { api, type Pending } from "./upload";

export const primaryButton =
  "press inline-flex min-h-11 items-center justify-center gap-2 border border-[#a8323c] bg-[#82000d] px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[#faf8f4] transition-colors hover:bg-[#9a0010] disabled:opacity-40";
export const quietButton =
  "press inline-flex min-h-11 items-center justify-center gap-2 border border-white/20 px-4 text-[10px] font-bold uppercase tracking-[0.14em] transition-colors hover:border-white/40 disabled:opacity-40";
const fieldLabel = "mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-white/50";
const field = "min-h-11 w-full border border-white/15 bg-transparent px-3 text-base outline-none placeholder:text-white/30 focus:border-[#a8323c] sm:text-sm";

function FileRowIcon({ file }: { file: File }) {
  const kind = kindOf(file.type, file.name);
  if (kind === "image") return <PiImage size={14} aria-hidden="true" className="shrink-0" />;
  if (kind === "video") return <PiVideoCamera size={14} aria-hidden="true" className="shrink-0" />;
  return <PiFileText size={14} aria-hidden="true" className="shrink-0" />;
}

export function AddSheet({ open, onOpenChange, storage, onSave }: { open: boolean; onOpenChange: (open: boolean) => void; storage: boolean; onSave: (pending: Pending) => Promise<void> }) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ title?: string; image?: string; siteName?: string } | null>(null);
  const link = firstUrl(text);

  // The card appears as you paste, the way a chat app shows a link.
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      if (!link) return setPreview(null);
      api<{ preview: { title?: string; image?: string; siteName?: string } }>({ op: "preview", url: link })
        .then((data) => live && setPreview(data.preview.title || data.preview.image ? data.preview : null))
        .catch(() => live && setPreview(null));
    }, link ? 400 : 0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [link]);

  async function save() {
    setBusy(true);
    try {
      await onSave({ text, files });
      setText("");
      setFiles([]);
      onOpenChange(false);
    } catch {
      // The toast explains.
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Add to Shared"
      description={storage ? "Paste a link, write a note, or add files." : "Paste a link or write a note."}
      footer={
        <button type="button" disabled={busy || (!text.trim() && !files.length)} onClick={save} className={`${primaryButton} w-full`}>
          {busy ? "Saving" : files.length ? `Save ${files.length + (text.trim() ? 1 : 0)} item${files.length + (text.trim() ? 1 : 0) === 1 ? "" : "s"}` : "Save"}
        </button>
      }
    >
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={4}
        placeholder="https://… or a note"
        aria-label="Link or note"
        enterKeyHint="done"
        className="w-full resize-y border border-white/15 bg-transparent px-3 py-2.5 text-base outline-none placeholder:text-white/30 focus:border-[#a8323c] sm:text-sm"
      />
      {preview && (
        <div className="mt-3 flex gap-3 border border-white/10 bg-white/[0.03] p-2">
          {preview.image && <img src={preview.image} alt="" referrerPolicy="no-referrer" className="h-16 w-24 shrink-0 object-cover" />}
          <div className="min-w-0">
            <p className="line-clamp-2 text-sm">{preview.title}</p>
            <p className="mt-0.5 truncate text-xs text-white/45">{preview.siteName}</p>
          </div>
        </div>
      )}
      {storage ? (
        <label className="press mt-3 flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1 border border-dashed border-white/20 text-sm text-white/65 transition-colors hover:border-white/35 focus-within:border-[#a8323c]">
          <PiUploadSimple size={20} aria-hidden="true" />
          Choose photos, videos or documents
          <input
            type="file"
            multiple
            className="sr-only"
            onChange={(event) => {
              setFiles((list) => [...list, ...Array.from(event.target.files ?? [])].slice(0, 20));
              event.target.value = "";
            }}
          />
        </label>
      ) : (
        <p className="mt-3 border border-white/10 px-3 py-2.5 text-xs leading-relaxed text-white/50">File storage is not set up yet. Links and notes save now; photos and documents will work once it is.</p>
      )}
      {files.length > 0 && (
        <ul className="mt-2 grid gap-1">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="flex min-h-10 items-center gap-2 border border-white/10 pl-2 text-xs">
              <FileRowIcon file={file} />
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <span className="shrink-0 tabular-nums text-white/40">{formatBytes(file.size)}</span>
              <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles((list) => list.filter((_, position) => position !== index))} className="press flex h-10 w-10 shrink-0 items-center justify-center text-white/50 hover:text-white">
                <PiX size={12} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

export function ShareSheet({
  people,
  me,
  current,
  what,
  onClose,
  onShare,
  onRemove,
}: {
  people: PersonOption[];
  me: string;
  current: string[];
  what: string;
  onClose: () => void;
  onShare: (emails: string[], note: string) => Promise<void>;
  onRemove: (email: string) => Promise<void>;
}) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const byEmail = new Map(people.map((person) => [person.email, person]));
  const already = current.map((email) => byEmail.get(email) ?? { email, name: email.split("@")[0] });

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`Share ${what}`}
      description="They get a notification and can open it straight away."
      footer={
        <button
          type="button"
          disabled={busy || !chosen.length}
          onClick={async () => {
            setBusy(true);
            try {
              await onShare(chosen, note);
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Sharing failed.");
            } finally {
              setBusy(false);
            }
          }}
          className={`${primaryButton} w-full`}
        >
          <PiPaperPlaneTilt size={15} aria-hidden="true" /> {busy ? "Sharing" : chosen.length ? `Share with ${chosen.length}` : "Share"}
        </button>
      }
    >
      {already.length > 0 && (
        <section aria-label="Already shared with" className="mb-4 border border-white/10 bg-white/[0.03]">
          <div className="flex items-center gap-3 px-3 py-2.5">
            <AvatarStack people={already} max={5} size={24} />
            <p className="text-xs text-white/55">Shared with {already.length === 1 ? already[0].name : `${already.length} people`}</p>
          </div>
          <ul className="border-t border-white/10">
            {already.map((person) => (
              <li key={person.email} className="flex min-h-11 items-center gap-3 pl-3">
                <Avatar person={person} size={24} ring={false} />
                <span className="min-w-0 flex-1 truncate text-sm">{person.name}</span>
                <button
                  type="button"
                  onClick={() => void onRemove(person.email).catch((error) => toast.error(error instanceof Error ? error.message : "That did not work."))}
                  className="press min-h-11 px-3 text-xs text-white/50 hover:text-[#f0a08a]"
                  aria-label={`Stop sharing with ${person.name}`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <PeoplePicker people={people} value={chosen} onChange={setChosen} exclude={[me, ...current]} />
      <textarea
        value={note}
        onChange={(event) => setNote(event.target.value)}
        rows={2}
        maxLength={300}
        placeholder="Add a note (optional)"
        aria-label="Note"
        className="mt-3 w-full resize-none border border-white/15 bg-transparent px-3 py-2.5 text-base outline-none placeholder:text-white/30 focus:border-[#a8323c] sm:text-sm"
      />
    </Sheet>
  );
}

export interface GroupChoice {
  existingId?: string;
  fields?: { name: string; kind: InboxCollection["kind"]; propertyId: string | null; propertyTitle: string | null; dealRef: string | null };
}

export function GroupSheet({
  collections,
  edit,
  onClose,
  onSave,
  onDelete,
}: {
  collections: InboxCollection[];
  edit?: InboxCollection;
  onClose: () => void;
  onSave: (choice: GroupChoice) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [mode, setMode] = useState<"new" | "existing">(edit || !collections.length ? "new" : "existing");
  const [existing, setExisting] = useState(collections[0]?.id ?? "");
  const [name, setName] = useState(edit?.name ?? "");
  const [kind, setKind] = useState<InboxCollection["kind"]>(edit?.kind ?? "property");
  const [property, setProperty] = useState<{ id: string; title: string } | null>(edit?.propertyId ? { id: edit.propertyId, title: edit.propertyTitle ?? "" } : null);
  const [deal, setDeal] = useState(edit?.dealRef ?? "");
  const [busy, setBusy] = useState(false);
  const finalName = (name.trim() || (kind === "property" ? property?.title : kind === "deal" ? deal.trim() : "") || "").slice(0, 100);

  async function save() {
    setBusy(true);
    try {
      if (mode === "existing") await onSave({ existingId: existing });
      else
        await onSave({
          fields: {
            name: finalName,
            kind,
            propertyId: kind === "property" ? property?.id ?? null : null,
            propertyTitle: kind === "property" ? property?.title ?? null : null,
            dealRef: kind === "deal" ? deal.trim() || null : null,
          },
        });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={edit ? "Edit group" : "Group items"}
      description="Tie them to a property or a deal so everyone finds them in one place."
      footer={
        <div className="flex gap-2">
          {onDelete && (
            <button type="button" onClick={() => void onDelete()} className="press min-h-11 border border-[#f0a08a]/40 px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[#f0a08a] transition-colors hover:border-[#f0a08a]">
              Delete
            </button>
          )}
          <button type="button" disabled={busy || (mode === "new" ? !finalName : !existing)} onClick={save} className={`${primaryButton} flex-1`}>
            {busy ? "Saving" : edit ? "Save" : mode === "existing" ? "Add to group" : "Create group"}
          </button>
        </div>
      }
    >
      {!edit && collections.length > 0 && (
        <div className="mb-4 grid grid-cols-2 border border-white/15" role="group" aria-label="Group choice">
          {(["existing", "new"] as const).map((item) => (
            <button key={item} type="button" aria-pressed={mode === item} onClick={() => setMode(item)} className={`min-h-11 text-xs transition-colors ${mode === item ? "bg-[#82000d] text-white" : "text-white/60 hover:text-white"}`}>
              {item === "existing" ? "Existing group" : "New group"}
            </button>
          ))}
        </div>
      )}
      {mode === "existing" ? (
        <div>
          <span className={fieldLabel}>Group</span>
          <Select value={existing} onChange={setExisting} label="Group" options={collections.map((item) => ({ value: item.id, label: item.name, hint: item.propertyTitle ?? item.dealRef ?? `${item.count} item${item.count === 1 ? "" : "s"}` }))} />
        </div>
      ) : (
        <div className="grid gap-4">
          <div>
            <span className={fieldLabel}>Tie to</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ["property", "Property", PiBuildings],
                  ["deal", "Deal", PiHandshake],
                  ["group", "Just a group", PiFolderSimple],
                ] as const
              ).map(([value, text, Icon]) => (
                <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)} className={`press flex min-h-16 flex-col items-center justify-center gap-1 border text-xs transition-colors ${kind === value ? "border-[#a8323c] bg-[#82000d]/20 text-white" : "border-white/12 text-white/55 hover:text-white/80"}`}>
                  <Icon size={18} aria-hidden="true" /> {text}
                </button>
              ))}
            </div>
          </div>
          {kind === "property" && (
            <div>
              <span className={fieldLabel}>Property</span>
              <PropertyPicker value={property} onChange={setProperty} />
            </div>
          )}
          {kind === "deal" && (
            <div>
              <label className={fieldLabel} htmlFor="deal-ref">Deal or client</label>
              <input id="deal-ref" value={deal} onChange={(event) => setDeal(event.target.value)} maxLength={100} placeholder="e.g. Otieno family, Kilimani" className={field} />
            </div>
          )}
          <div>
            <label className={fieldLabel} htmlFor="group-name">Name</label>
            <input id="group-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} placeholder={kind === "property" ? "Defaults to the property" : kind === "deal" ? "Defaults to the deal" : "Name this group"} className={field} />
          </div>
        </div>
      )}
    </Sheet>
  );
}
