"use client";

import { useState } from "react";
import { toast } from "sonner";
import { PiArrowDown, PiArrowUp, PiBuildings, PiCamera, PiClipboardText, PiFilePlus, PiHandshake, PiHardHat, PiListChecks, PiPersonSimpleWalk, PiPlus, PiSparkle, PiTrash, PiX } from "react-icons/pi";
import type { TodoTemplate } from "@/lib/todoTemplates";
import Select from "@/components/admin/Select";
import Sheet from "@/components/admin/Sheet";
import { confirmDialog } from "@/components/admin/Dialogs";
import { FIELD, LABEL, PANEL, PRIMARY, SECONDARY, api, errorText, type CategoryDraft, type ChecklistItem, type TodoCategory } from "./shared";

const TYPES = [
  { value: "check", label: "Tick box" },
  { value: "text", label: "Short text" },
  { value: "number", label: "Number" },
  { value: "photos", label: "Photos (count)" },
  { value: "link", label: "Link or map pin" },
  { value: "date", label: "Date" },
];
const TEMPLATE_ICONS: Record<string, typeof PiListChecks> = {
  buildings: PiBuildings,
  walk: PiPersonSimpleWalk,
  camera: PiCamera,
  handshake: PiHandshake,
  clipboard: PiClipboardText,
  hardhat: PiHardHat,
};
const COLORS = ["#a8323c", "#d8c07a", "#6b8f71", "#f0a08a", "#3f6fb5", "#b5654a"];
const TAG_INPUT = "min-h-10 w-32 border border-dashed border-white/20 bg-transparent px-2.5 text-base outline-none focus:border-[#a8323c] sm:text-xs";

/** Edits one category: its kinds and the checklist each new to-do of that kind must complete. */
export function CategoryForm({ value, onChange }: { value: CategoryDraft; onChange: (next: CategoryDraft) => void }) {
  const [kind, setKind] = useState("");
  const set = (patch: Partial<CategoryDraft>) => onChange({ ...value, ...patch });
  const setItem = (index: number, patch: Partial<ChecklistItem>) => set({ checklist: value.checklist.map((item, position) => (position === index ? { ...item, ...patch } : item)) });
  const move = (index: number, delta: number) => {
    const list = [...value.checklist];
    const [item] = list.splice(index, 1);
    list.splice(index + delta, 0, item);
    set({ checklist: list });
  };
  const addKind = () => {
    const text = kind.trim().slice(0, 30);
    if (text && !value.kinds.includes(text) && value.kinds.length < 10) set({ kinds: [...value.kinds, text] });
    setKind("");
  };
  const idBase = value.id ?? value.name.replace(/\W+/g, "-").toLowerCase() ?? "new";

  return (
    <div className="grid gap-5">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <div className="min-w-0">
          <label className={LABEL} htmlFor={`name-${idBase}`}>Category name</label>
          <input id={`name-${idBase}`} value={value.name} maxLength={60} onChange={(event) => set({ name: event.target.value })} placeholder="e.g. New property" className={FIELD} />
        </div>
        <div>
          <span className={LABEL}>Colour</span>
          <div className="flex h-11 flex-wrap items-center gap-1">
            {COLORS.map((color) => (
              <button key={color} type="button" aria-label={`Colour ${color}`} aria-pressed={value.color === color} onClick={() => set({ color })} className="press flex h-10 w-10 items-center justify-center">
                <span style={{ background: color }} className={`h-7 w-7 rounded-full transition-shadow ${value.color === color ? "ring-2 ring-white ring-offset-2 ring-offset-[#251e1a]" : ""}`} />
              </button>
            ))}
          </div>
        </div>
      </div>

      <div>
        <span className={LABEL}>Kinds</span>
        <p className="mb-2 text-xs text-white/45">The first question when someone adds a to-do. For listings, the project status shown in Studio: Off-Plan, On-Going or Ready.</p>
        <div className="flex flex-wrap gap-1.5">
          {value.kinds.map((item) => (
            <span key={item} className="inline-flex min-h-10 items-center gap-1 border border-white/15 pl-2.5 text-xs">
              {item}
              <button type="button" aria-label={`Remove ${item}`} onClick={() => set({ kinds: value.kinds.filter((other) => other !== item), checklist: value.checklist.map((entry) => ({ ...entry, kinds: entry.kinds?.filter((other) => other !== item) })) })} className="press flex h-10 w-9 items-center justify-center text-white/50 hover:text-white"><PiX size={12} /></button>
            </span>
          ))}
          <input value={kind} onChange={(event) => setKind(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addKind(); } }} onBlur={addKind} placeholder="Add a kind" aria-label="Add a kind" enterKeyHint="done" className={TAG_INPUT} />
        </div>
      </div>

      <div>
        <span className={LABEL}>Checklist</span>
        <p className="mb-2 text-xs text-white/45">What has to be in before the to-do counts as complete. Required items must be filled in.</p>
        <ul className="grid gap-2">
          {value.checklist.map((item, index) => (
            <li key={item.id} className="min-w-0 border border-white/10 bg-white/[0.02] p-2.5">
              <div className="flex items-start gap-1">
                <input value={item.label} maxLength={120} onChange={(event) => setItem(index, { label: event.target.value })} aria-label={`Checklist item ${index + 1}`} placeholder="What is needed?" className={`${FIELD} !min-h-10`} />
                <button type="button" aria-label="Move up" disabled={index === 0} onClick={() => move(index, -1)} className="press flex h-10 w-9 shrink-0 items-center justify-center text-white/50 disabled:opacity-25"><PiArrowUp size={13} /></button>
                <button type="button" aria-label="Move down" disabled={index === value.checklist.length - 1} onClick={() => move(index, 1)} className="press flex h-10 w-9 shrink-0 items-center justify-center text-white/50 disabled:opacity-25"><PiArrowDown size={13} /></button>
                <button type="button" aria-label="Remove item" onClick={() => set({ checklist: value.checklist.filter((_, position) => position !== index) })} className="press flex h-10 w-9 shrink-0 items-center justify-center text-[#f0a08a]/80"><PiTrash size={14} /></button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <div className="w-44"><Select value={item.type} onChange={(type) => setItem(index, { type: type as ChecklistItem["type"] })} options={TYPES} label="Answer type" /></div>
                {item.type === "photos" && (
                  <label className="flex items-center gap-1.5 text-xs text-white/60">At least <input type="number" inputMode="numeric" min={1} max={50} value={item.min ?? 1} onChange={(event) => setItem(index, { min: Number(event.target.value) })} className="h-11 w-16 border border-white/15 bg-transparent px-2 text-base sm:text-xs" /></label>
                )}
                <label className="flex min-h-11 items-center gap-1.5 px-1 text-xs text-white/70"><input type="checkbox" checked={item.required} onChange={(event) => setItem(index, { required: event.target.checked })} className="h-4 w-4 accent-[#a8323c]" /> Required</label>
                {value.kinds.length > 0 && (
                  <span className="flex flex-wrap items-center gap-1 text-[11px] text-white/45">
                    Only for
                    {value.kinds.map((name) => {
                      const on = Boolean(item.kinds?.includes(name));
                      return <button key={name} type="button" aria-pressed={on} onClick={() => setItem(index, { kinds: on ? item.kinds!.filter((other) => other !== name) : [...(item.kinds ?? []), name] })} className={`press min-h-11 border px-2.5 ${on ? "border-[#a8323c] text-white" : "border-white/12 text-white/45"}`}>{name}</button>;
                    })}
                    {!item.kinds?.length && <span className="text-white/35">(every kind)</span>}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => set({ checklist: [...value.checklist, { id: `i${Date.now().toString(36)}`, label: "", type: "check", required: true, kinds: [] }] })} className={`${SECONDARY} mt-2 !min-h-10`}><PiPlus size={13} /> Add item</button>
      </div>

      <label className="flex items-start gap-3 border border-white/10 p-3 text-sm">
        <input type="checkbox" checked={value.publishHint} onChange={(event) => set({ publishHint: event.target.checked })} className="mt-0.5 h-4 w-4 accent-[#a8323c]" />
        <span>
          Offer to put it on the website when the checklist is complete
          <span className="block text-xs text-white/45">For listings: once everything required is in, the to-do offers to create or open the listing.</span>
        </span>
      </label>
    </div>
  );
}

const copyDraft = (draft: CategoryDraft): CategoryDraft => ({ ...draft, kinds: [...draft.kinds], checklist: draft.checklist.map((item) => ({ ...item, kinds: [...(item.kinds ?? [])] })) });

/** First use: the suggested categories, reviewed and saved before anyone adds a to-do. */
export function CategorySetup({ suggestions, onDone }: { suggestions: CategoryDraft[]; onDone: () => void }) {
  const [drafts, setDrafts] = useState<CategoryDraft[]>(() => suggestions.map(copyDraft));
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const current = drafts[step];

  async function finish() {
    setBusy(true);
    const saved = [...drafts];
    try {
      // Saved ones keep their id, so a retry after a failure updates instead of duplicating.
      for (let index = 0; index < saved.length; index += 1) {
        const { id } = await api<{ id: string }>({ op: "category.save", ...saved[index] });
        saved[index] = { ...saved[index], id };
      }
      toast.success("Your to-do categories are ready");
      onDone();
    } catch (error) {
      toast.error(errorText(error, "The categories could not be saved."));
    } finally {
      setDrafts(saved);
      setBusy(false);
    }
  }

  if (!current) return null;
  return (
    <div className="mx-auto max-w-2xl">
      <div className="border border-[#a8323c]/40 bg-[#82000d]/12 p-5">
        <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#cea8aa]"><PiSparkle size={13} aria-hidden="true" /> Set up to-dos · step {step + 1} of {drafts.length}</p>
        <h1 className="mt-2 font-serif text-3xl">Check your first categories</h1>
        <p className="mt-2 text-sm leading-relaxed text-white/60">
          Categories decide what every new to-do asks for. These start from how Pavani lists property in Studio, with its project status as the kind. Change anything that does not match how you work, then save.
        </p>
      </div>
      {drafts.length > 1 && (
        <div className="mt-4 flex gap-2" role="tablist" aria-label="Categories">
          {drafts.map((draft, index) => (
            <button key={index} role="tab" aria-selected={step === index} type="button" onClick={() => setStep(index)} className={`press min-h-11 min-w-0 flex-1 truncate border px-3 text-xs ${step === index ? "border-[#a8323c] bg-[#82000d]/20 text-white" : "border-white/12 text-white/55"}`}>
              <span className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ background: draft.color }} />{draft.name || "Untitled"}
            </button>
          ))}
        </div>
      )}
      <div className={`mt-4 p-4 sm:p-6 ${PANEL}`}>
        <CategoryForm value={current} onChange={(next) => setDrafts((list) => list.map((item, index) => (index === step ? next : item)))} />
      </div>
      <div className="mt-4 flex justify-end gap-2 pb-4">
        {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className={SECONDARY}>Back</button>}
        {step < drafts.length - 1 ? (
          <button type="button" disabled={!current.name.trim()} onClick={() => setStep(step + 1)} className={PRIMARY}>Next category</button>
        ) : (
          <button type="button" disabled={busy || drafts.some((draft) => !draft.name.trim())} onClick={finish} className={PRIMARY}>{busy ? "Saving" : "Save and start"}</button>
        )}
      </div>
    </div>
  );
}

/** Manage categories later from the To-dos page (admins). */
export function CategoriesSheet({ open, onOpenChange, categories, templates = [], onChanged }: { open: boolean; onOpenChange: (open: boolean) => void; categories: TodoCategory[]; templates?: TodoTemplate[]; onChanged: () => void }) {
  const [editing, setEditing] = useState<CategoryDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState<string | null>(null);

  /** A template becomes the team's own category straight away, then opens for editing. */
  async function fromTemplate(template: TodoTemplate) {
    setCreating(template.id);
    try {
      const { id, name } = await api<{ id: string; name: string }>({ op: "category.template", template: template.id });
      toast.success(`“${name}” added. Change anything that does not fit how you work.`);
      setEditing(copyDraft({ id, name, color: template.color, icon: template.icon, kinds: template.kinds, publishHint: template.publishHint, checklist: template.checklist }));
      onChanged();
    } catch (error) {
      toast.error(errorText(error, "That template could not be added."));
    } finally {
      setCreating(null);
    }
  }
  const blank = () => setEditing({ name: "", color: "#a8323c", icon: "tag", kinds: [], checklist: [], publishHint: false });

  async function save() {
    if (!editing) return;
    setBusy(true);
    try {
      await api({ op: "category.save", ...editing });
      toast.success("Category saved");
      setEditing(null);
      onChanged();
    } catch (error) {
      toast.error(errorText(error, "That could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  async function remove(category: TodoCategory) {
    if (!(await confirmDialog({ title: `Delete “${category.name}”?`, body: "Its to-dos stay, but lose the category and its checklist.", confirmLabel: "Delete", danger: true }))) return;
    try {
      await api({ op: "category.delete", id: category.id });
      onChanged();
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => { onOpenChange(next); if (!next) setEditing(null); }}
      wide
      title={editing ? (editing.id ? "Edit category" : "New category") : "To-do categories"}
      description={editing ? (editing.id ? "Changes apply to new to-dos. Existing to-dos keep the checklist they were made with." : undefined) : "Each category sets the kinds and checklist new to-dos ask for."}
      footer={editing ? (
        <div className="flex gap-2"><button type="button" onClick={() => setEditing(null)} className={SECONDARY}>Back</button><button type="button" disabled={busy || !editing.name.trim()} onClick={save} className={`${PRIMARY} flex-1`}>{busy ? "Saving" : "Save category"}</button></div>
      ) : (
        <button type="button" onClick={blank} className={`${PRIMARY} w-full`}><PiPlus size={14} /> New category</button>
      )}
    >
      {editing ? (
        <CategoryForm value={editing} onChange={setEditing} />
      ) : (
        <>
        <ul className="grid gap-2">
          {categories.map((category) => (
            <li key={category.id} className="flex min-w-0 items-center gap-2 border border-white/10 py-1 pl-3">
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: category.color }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{category.name}</span>
                <span className="block truncate text-xs text-white/45">{[category.kinds.join(", "), `${category.checklist.length} checklist item${category.checklist.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}</span>
              </span>
              <button type="button" onClick={() => setEditing(copyDraft(category))} className="press min-h-11 px-3 text-xs text-[#cea8aa]">Edit</button>
              <button type="button" aria-label={`Delete ${category.name}`} onClick={() => void remove(category)} className="press flex h-11 w-11 items-center justify-center text-[#f0a08a]/80"><PiTrash size={15} /></button>
            </li>
          ))}
        </ul>
        <section className="mt-6" aria-labelledby="todo-templates">
          <h2 id="todo-templates" className="mb-3 text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">Start from a template</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {templates.map((template) => {
              const Icon = TEMPLATE_ICONS[template.icon] ?? PiListChecks;
              return (
                <li key={template.id}>
                  <button type="button" disabled={Boolean(creating)} onClick={() => void fromTemplate(template)} className="press group flex h-full w-full flex-col gap-3 border border-white/10 bg-[#251e1a] p-4 text-left transition-colors hover:border-[#a8323c]/70 disabled:opacity-60">
                    <span className="flex items-center justify-between gap-2">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center bg-[#82000d]/25 text-[#cea8aa]"><Icon size={20} aria-hidden="true" /></span>
                      {template.kinds.length > 0 && <span className="truncate border border-white/12 px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] text-white/50">{template.kinds.join(" · ")}</span>}
                    </span>
                    <span>
                      <span className="block font-medium">{creating === template.id ? "Adding…" : template.name}</span>
                      <span className="mt-1 block text-xs leading-relaxed text-white/50">{template.blurb}</span>
                    </span>
                    <span className="mt-auto text-[11px] text-white/35">{template.checklist.length} checklist items</span>
                  </button>
                </li>
              );
            })}
            <li>
              <button type="button" disabled={Boolean(creating)} onClick={blank} className="press flex h-full min-h-40 w-full flex-col items-center justify-center gap-2 border border-dashed border-white/20 text-sm text-white/65 transition-colors hover:border-white/40 disabled:opacity-60">
                <PiFilePlus size={24} aria-hidden="true" /> Blank
              </button>
            </li>
          </ul>
          <p className="mt-3 text-xs text-white/45">A template becomes your own category to rename and edit. Editing a category changes new to-dos only; existing ones keep the checklist they were made with.</p>
        </section>
        </>
      )}
    </Sheet>
  );
}
