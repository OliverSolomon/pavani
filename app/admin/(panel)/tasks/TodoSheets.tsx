"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PiArrowClockwise, PiArrowSquareOut, PiCheck, PiGlobe, PiPencilSimple, PiPlus, PiTrash, PiX } from "react-icons/pi";
import { AvatarStack } from "@/components/admin/Avatars";
import { confirmDialog } from "@/components/admin/Dialogs";
import { PeoplePicker, PropertyPicker } from "@/components/admin/Pickers";
import Select from "@/components/admin/Select";
import Sheet from "@/components/admin/Sheet";
import PromoteActions from "@/components/admin/PromoteActions";
import {
  DANGER, FIELD, HEADING, LABEL, PRIMARY, SECONDARY, api, checklistFor, checklistProgress, dueLabel, errorText, itemDone, listingHref, templateChanged, templateOf, toLocalInput,
  type ChecklistItem, type TasksData, type Todo,
} from "./shared";

export interface Draft {
  id?: string;
  parentId?: string | null;
  title: string;
  notes: string;
  categoryId: string | null;
  kind: string | null;
  priority: "low" | "normal" | "high";
  dueAt: string;
  tags: string[];
  property: { id: string; title: string } | null;
  dealRef: string;
  assignees: string[];
}

export const draftFrom = (todo?: Partial<Todo>, defaults: Partial<Draft> = {}): Draft => ({
  id: todo?.id,
  parentId: todo?.parentId ?? defaults.parentId ?? null,
  title: todo?.title ?? "",
  notes: todo?.notes ?? "",
  categoryId: todo?.categoryId ?? defaults.categoryId ?? null,
  kind: todo?.kind ?? null,
  priority: todo?.priority ?? "normal",
  dueAt: toLocalInput(todo?.dueAt ?? null) || defaults.dueAt || "",
  tags: todo?.tags ?? [],
  property: todo?.propertyId ? { id: todo.propertyId, title: todo.propertyTitle ?? "" } : defaults.property ?? null,
  dealRef: todo?.dealRef ?? "",
  assignees: todo?.assignees ?? defaults.assignees ?? [],
});

const peopleFor = (data: TasksData, emails: string[]) => emails.map((email) => data.people.find((person) => person.email === email) ?? { email, name: email.split("@")[0] });

/** May this person delete it? The server decides; this only hides a button that would be refused. */
export const canDelete = (data: TasksData, todo: Todo) =>
  data.seesAll || todo.createdBy === data.me || Boolean(todo.parentId && data.todos.find((item) => item.id === todo.parentId)?.createdBy === data.me);

export function TodoEditor({ data, initial, onClose, onSaved }: { data: TasksData; initial: Draft; onClose: () => void; onSaved: (id: string | null) => void }) {
  const [draft, setDraft] = useState<Draft>(initial);
  const [tag, setTag] = useState("");
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const set = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const category = data.categories.find((item) => item.id === draft.categoryId);
  // An existing to-do that stays in its category keeps its own checklist; a new or moved one takes the category's current one.
  const saved = draft.id ? data.todos.find((item) => item.id === draft.id) : undefined;
  const required = checklistFor(templateOf(saved && saved.categoryId === draft.categoryId ? saved : undefined, category), draft.kind).filter((item) => item.required);
  const isSub = Boolean(draft.parentId);
  const chosen = data.people.filter((person) => draft.assignees.includes(person.email));
  const existing = draft.id ? data.todos.find((item) => item.id === draft.id) : undefined;

  async function save() {
    if (category?.kinds.length && !draft.kind && !isSub) { toast.error(`Choose what kind of ${category.name.toLowerCase()} this is.`); return; }
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>({
        op: "save",
        id: draft.id,
        parentId: draft.parentId,
        title: draft.title,
        notes: draft.notes,
        categoryId: draft.categoryId,
        kind: draft.kind,
        priority: draft.priority,
        dueAt: draft.dueAt ? new Date(draft.dueAt).toISOString() : null,
        tags: draft.tags,
        propertyId: draft.property?.id,
        propertyTitle: draft.property?.title,
        dealRef: draft.dealRef,
        assignees: draft.assignees,
      });
      toast.success(draft.id ? "Saved" : isSub ? "Task added" : "To-do added");
      onSaved(id);
    } catch (error) {
      toast.error(errorText(error, "That could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!existing) return;
    if (!(await confirmDialog({ title: "Delete this task?", body: "This cannot be undone.", confirmLabel: "Delete", danger: true }))) return;
    try {
      await api({ op: "delete", id: existing.id });
      toast.success("Deleted");
      onSaved(null);
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  const addTag = () => {
    const text = tag.trim().toLowerCase().replace(/^#/, "").slice(0, 30);
    if (text && !draft.tags.includes(text) && draft.tags.length < 12) set({ tags: [...draft.tags, text] });
    setTag("");
  };

  return (
    <Sheet
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={draft.id ? (isSub ? "Edit task" : "Edit to-do") : isSub ? "Add a task" : "New to-do"}
      footer={
        <div className="flex gap-2">
          {existing && isSub && canDelete(data, existing) && <button type="button" onClick={() => void remove()} aria-label="Delete task" className="press inline-flex min-h-11 items-center border border-[#f0a08a]/40 px-3 text-[#f0a08a]"><PiTrash size={15} /></button>}
          <button type="button" disabled={busy || !draft.title.trim()} onClick={save} className={`${PRIMARY} flex-1`}>{busy ? "Saving" : draft.id ? "Save" : "Add"}</button>
        </div>
      }
    >
      <div className="grid gap-4">
        {!isSub && data.categories.length > 0 && (
          <div>
            <span className={LABEL}>Category</span>
            <div className="flex flex-wrap gap-1.5">
              {data.categories.map((item) => (
                <button key={item.id} type="button" aria-pressed={draft.categoryId === item.id} onClick={() => set({ categoryId: draft.categoryId === item.id ? null : item.id, kind: null })} className={`press inline-flex min-h-11 items-center gap-2 border px-3 text-xs transition-colors ${draft.categoryId === item.id ? "border-white/60 bg-white/[0.06] text-white" : "border-white/12 text-white/60"}`}>
                  <span className="h-2 w-2 rounded-full" style={{ background: item.color }} />{item.name}
                </button>
              ))}
            </div>
          </div>
        )}
        {!isSub && category && category.kinds.length > 0 && (
          <div>
            <span className={LABEL}>What kind?</span>
            <div className="grid grid-cols-3 gap-1.5">
              {category.kinds.map((kind) => (
                <button key={kind} type="button" aria-pressed={draft.kind === kind} onClick={() => set({ kind })} className={`press min-h-11 min-w-0 truncate border px-1 text-sm transition-colors ${draft.kind === kind ? "border-[#a8323c] bg-[#82000d]/25 text-white" : "border-white/12 text-white/60"}`}>{kind}</button>
              ))}
            </div>
            {draft.kind && required.length > 0 && <p className="mt-2 text-xs leading-relaxed text-white/45">This to-do will ask for {required.length} required item{required.length === 1 ? "" : "s"}: {required.map((item) => item.label.toLowerCase()).join(", ")}.</p>}
          </div>
        )}
        <div>
          <label className={LABEL} htmlFor="todo-title">Title</label>
          <input id="todo-title" autoFocus value={draft.title} maxLength={200} onChange={(event) => set({ title: event.target.value })} placeholder={isSub ? "e.g. Photograph the show house" : "e.g. 3-bed off-plan in Kilimani from the developer"} enterKeyHint="next" className={FIELD} />
        </div>
        <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
          <div className="min-w-0">
            <label className={LABEL} htmlFor="todo-due">Due</label>
            <input id="todo-due" type="datetime-local" value={draft.dueAt} onChange={(event) => set({ dueAt: event.target.value })} className={`${FIELD} [color-scheme:dark]`} />
          </div>
          <div className="min-w-0">
            <span className={LABEL}>Priority</span>
            <Select value={draft.priority} onChange={(priority) => set({ priority: priority as Draft["priority"] })} label="Priority" options={[{ value: "high", label: "High" }, { value: "normal", label: "Normal" }, { value: "low", label: "Low" }]} />
          </div>
        </div>
        <div>
          <span className={LABEL}>Assign to</span>
          {picking ? (
            <div className="border border-white/10 p-2">
              <PeoplePicker people={data.people} value={draft.assignees} onChange={(assignees) => set({ assignees })} />
              <button type="button" onClick={() => setPicking(false)} className={`${SECONDARY} mt-2 w-full`}>Done</button>
            </div>
          ) : (
            <button type="button" onClick={() => setPicking(true)} className="press flex min-h-11 w-full items-center gap-3 border border-white/15 px-3 text-left text-sm">
              {chosen.length ? <><AvatarStack label="Assigned people" people={chosen} max={5} size={24} /><span className="min-w-0 truncate">{chosen.map((person) => person.name).join(", ")}</span></> : <span className="text-white/40">Nobody yet. Tap to choose people.</span>}
            </button>
          )}
          {isSub && <p className="mt-1.5 text-xs text-white/40">They see this task and the to-do&rsquo;s title, but not its other tasks.</p>}
        </div>
        {!isSub && (
          <>
            <div>
              <span className={LABEL}>Property</span>
              <PropertyPicker
                value={draft.property}
                onChange={(property, option) => {
                  // A Studio listing's project status picks the matching kind, when the category has it.
                  const kind = option?.listingType && category?.kinds.includes(option.listingType) ? option.listingType : draft.kind;
                  set({ property, kind });
                }}
              />
            </div>
            <div>
              <label className={LABEL} htmlFor="todo-deal">Deal or client</label>
              <input id="todo-deal" value={draft.dealRef} maxLength={100} onChange={(event) => set({ dealRef: event.target.value })} placeholder="Optional" className={FIELD} />
            </div>
          </>
        )}
        <div>
          <span className={LABEL}>Tags</span>
          <div className="flex flex-wrap gap-1.5">
            {draft.tags.map((item) => (
              <span key={item} className="inline-flex min-h-10 items-center gap-1 border border-white/15 pl-2.5 text-xs">#{item}<button type="button" aria-label={`Remove ${item}`} onClick={() => set({ tags: draft.tags.filter((other) => other !== item) })} className="press flex h-10 w-9 items-center justify-center text-white/50 hover:text-white"><PiX size={11} /></button></span>
            ))}
            <input value={tag} onChange={(event) => setTag(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === ",") { event.preventDefault(); addTag(); } }} onBlur={addTag} placeholder="Add tag" aria-label="Add tag" autoCapitalize="none" enterKeyHint="done" className="min-h-10 w-28 border border-dashed border-white/20 bg-transparent px-2.5 text-base outline-none focus:border-[#a8323c] sm:text-xs" />
          </div>
        </div>
        <div>
          <label className={LABEL} htmlFor="todo-notes">Notes</label>
          <textarea id="todo-notes" rows={3} value={draft.notes} maxLength={5000} onChange={(event) => set({ notes: event.target.value })} className={`${FIELD} resize-y py-2.5`} />
        </div>
      </div>
    </Sheet>
  );
}

function ChecklistRow({ item, value, onChange, disabled }: { item: ChecklistItem; value: unknown; onChange: (value: unknown) => void; disabled: boolean }) {
  const done = itemDone(item, value);
  const [text, setText] = useState(typeof value === "string" || typeof value === "number" ? String(value) : "");
  const numeric = item.type === "number" || item.type === "photos";
  const commit = () => {
    const before = typeof value === "string" || typeof value === "number" ? String(value) : "";
    if (text === before) return;
    onChange(numeric ? (text === "" ? null : Number(text)) : text);
  };
  return (
    <li className="flex items-start gap-3 py-2.5">
      {item.type === "check" ? (
        <button type="button" disabled={disabled} role="checkbox" aria-checked={done} aria-label={item.label} onClick={() => onChange(!done)} className="press -my-2 -ml-2 flex h-11 w-11 shrink-0 items-center justify-center disabled:opacity-50">
          <span className={`flex h-7 w-7 items-center justify-center border transition-colors ${done ? "border-[#cea8aa] bg-[#82000d] text-white" : "border-white/30"}`}>{done && <PiCheck size={14} />}</span>
        </button>
      ) : (
        <span aria-hidden="true" className={`mt-0.5 mr-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors ${done ? "border-[#cea8aa] bg-[#82000d] text-white" : "border-white/25"}`}>{done && <PiCheck size={13} />}</span>
      )}
      <div className="min-w-0 flex-1">
        <p className={`pt-1 text-sm ${done && item.type === "check" ? "text-white/45 line-through" : ""}`}>{item.label}{item.required && <span className="text-[#f0a08a]"> *</span>}</p>
        {item.type !== "check" && (
          <input
            disabled={disabled}
            type={numeric ? "number" : item.type === "date" ? "date" : item.type === "link" ? "url" : "text"}
            inputMode={numeric ? "decimal" : item.type === "link" ? "url" : undefined}
            autoCapitalize={item.type === "link" ? "none" : undefined}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => { if (event.key === "Enter") (event.target as HTMLInputElement).blur(); }}
            enterKeyHint="done"
            placeholder={item.type === "photos" ? `How many photos? (${item.min ?? 1} needed)` : item.type === "link" ? "https://maps.app.goo.gl/…" : ""}
            aria-label={item.label}
            className={`${FIELD} mt-1.5 !min-h-10 [color-scheme:dark]`}
          />
        )}
      </div>
    </li>
  );
}

export function TodoDetail({ data, todo, onClose, onEdit, onAddSub, reload }: { data: TasksData; todo: Todo; onClose: () => void; onEdit: (todo: Todo) => void; onAddSub: (parent: Todo) => void; reload: () => Promise<void> }) {
  const category = data.categories.find((item) => item.id === todo.categoryId);
  const [values, setValues] = useState(todo.checklist);
  const progress = checklistProgress({ ...todo, checklist: values }, category);
  const template = templateOf(todo, category);
  const outdated = templateChanged(todo, category);
  const subs = useMemo(() => data.todos.filter((item) => item.parentId === todo.id), [data.todos, todo.id]);
  const canEdit = !todo.partial;
  const [now] = useState(() => new Date());

  async function setItem(key: string, value: unknown) {
    const wasReady = progress.ready;
    setValues((current) => ({ ...current, [key]: value }));
    try {
      const { ready } = await api<{ ready: boolean }>({ op: "checklist", id: todo.id, key, value });
      if (ready && !wasReady && template.publishHint) toast.success("Everything required is in. Ready for the website.", { duration: 6000 });
      void reload();
    } catch (error) {
      setValues(todo.checklist);
      toast.error(errorText(error, "That could not be saved."));
    }
  }

  async function switchToLatest() {
    if (!(await confirmDialog({ title: "Use the latest checklist?", body: `This to-do switches to the current “${category?.name}” checklist. Answers already given are kept.`, confirmLabel: "Use latest" }))) return;
    try {
      await api({ op: "template.latest", id: todo.id });
      toast.success("Checklist updated");
      await reload();
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  async function toggle(item: Todo) {
    try {
      await api({ op: "status", id: item.id, status: item.status === "done" ? "open" : "done" });
      if (item.status !== "done") toast.success("Marked done");
      await reload();
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  async function remove() {
    if (!(await confirmDialog({ title: "Delete this to-do?", body: subs.length ? `Its ${subs.length} task${subs.length === 1 ? " is" : "s are"} deleted too.` : "This cannot be undone.", confirmLabel: "Delete", danger: true }))) return;
    try {
      await api({ op: "delete", id: todo.id });
      toast.success("Deleted");
      onClose();
      await reload();
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  const people = (emails: string[]) => peopleFor(data, emails);
  const due = dueLabel(todo.dueAt, now);

  return (
    <Sheet
      open
      wide
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={todo.title}
      description={[category ? `${category.name}${todo.kind ? ` · ${todo.kind}` : ""}` : null, due ? `Due ${due}` : null, todo.propertyTitle].filter(Boolean).join(" · ") || undefined}
      footer={canEdit ? (
        <div className="flex gap-2">
          <button type="button" onClick={() => void toggle(todo)} className={`${PRIMARY} flex-1`}>{todo.status === "done" ? "Reopen" : <><PiCheck size={15} /> Mark done</>}</button>
          <button type="button" onClick={() => onEdit(todo)} className={SECONDARY}><PiPencilSimple size={15} /> Edit</button>
          {canDelete(data, todo) && <button type="button" onClick={() => void remove()} aria-label="Delete to-do" className="press inline-flex min-h-11 items-center border border-[#f0a08a]/40 px-3 text-[#f0a08a]"><PiTrash size={15} /></button>}
        </div>
      ) : undefined}
    >
      {todo.partial && <p className="mb-4 border border-white/10 bg-white/[0.03] p-3 text-xs leading-relaxed text-white/60">You can see this to-do because one of its tasks is yours. Only your tasks are shown.</p>}

      {(todo.assignees.length > 0 || todo.tags.length > 0 || todo.dealRef || todo.priority === "high") && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {todo.assignees.length > 0 && <AvatarStack label={`Assigned to ${people(todo.assignees).map((person) => person.name).join(", ")}`} people={people(todo.assignees)} max={5} size={26} />}
          {todo.priority === "high" && <span className="border px-2 py-1 text-xs" style={{ borderColor: `${DANGER}66`, color: DANGER }}>High priority</span>}
          {todo.dealRef && <span className="max-w-full truncate border border-white/15 px-2 py-1 text-xs text-white/70">{todo.dealRef}</span>}
          {todo.tags.map((item) => <span key={item} className="text-xs text-[#cea8aa]">#{item}</span>)}
        </div>
      )}
      {todo.notes && (
        <p className="mb-4 whitespace-pre-wrap break-words text-sm leading-relaxed text-white/70">
          {/* Links in notes open, for example "Open the request" on an access-request to-do. */}
          {todo.notes.split(/(https?:\/\/\S+)/).map((part, index) =>
            index % 2 ? <a key={index} href={part} className="text-[#e8b4b7] underline underline-offset-4">{part}</a> : part
          )}
        </p>
      )}

      {/* Indexing to-dos (lib/promote.ts) and any to-do linked to a listing carry quick actions for getting it seen. */}
      {(() => {
        const ref = todo.propertyId ?? "";
        const [kind, docId] = ref.startsWith("post:") ? ["post" as const, ref.slice(5)] : ["property" as const, ref.replace(/^drafts\./, "")];
        if (!docId || todo.partial || (todo.kind !== "Indexing" && kind !== "property")) return null;
        const url = todo.notes.match(/https?:\/\/\S+/)?.[0] ?? null;
        return (
          <div className="mb-5">
            <PromoteActions type={kind} id={docId} url={url} onSent={() => { if (todo.kind === "Indexing") void reload(); }} />
          </div>
        );
      })()}

      {!todo.partial && outdated && (
        <div className="mb-4 flex flex-wrap items-center gap-3 border border-white/10 bg-white/[0.03] p-3">
          <p className="min-w-0 flex-1 basis-48 text-xs leading-relaxed text-white/60">The “{category?.name}” checklist has changed since this to-do was made. It keeps the checklist it started with.</p>
          {canEdit && <button type="button" onClick={() => void switchToLatest()} className={`${SECONDARY} !min-h-10`}><PiArrowClockwise size={13} aria-hidden="true" /> Use latest</button>}
        </div>
      )}

      {!todo.partial && progress.items.length > 0 && (
        <section className="mb-5">
          <div className="flex items-center justify-between gap-3">
            <h3 className={HEADING}>Checklist</h3>
            <span className="text-xs tabular-nums text-white/50">{progress.done} of {progress.required} required</span>
          </div>
          <div className="mt-2 h-1 overflow-hidden bg-white/10"><div className="h-full origin-left bg-[#cea8aa] transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${progress.required ? progress.done / progress.required : 0})` }} /></div>
          <ul className="mt-1 divide-y divide-white/[0.06]">
            {progress.items.map((item) => <ChecklistRow key={item.id} item={item} value={values[item.id]} onChange={(value) => void setItem(item.id, value)} disabled={!canEdit} />)}
          </ul>
          {template.publishHint && (
            <div className={`mt-3 flex flex-wrap items-center gap-3 border p-3 transition-colors ${progress.ready ? "border-[#a8323c] bg-[#82000d]/15" : "border-white/10 bg-white/[0.02]"}`}>
              <PiGlobe size={20} aria-hidden="true" className={`shrink-0 ${progress.ready ? "text-[#cea8aa]" : "text-white/35"}`} />
              <p className="min-w-0 flex-1 basis-48 text-sm">
                {progress.ready
                  ? todo.propertyId ? `Everything required is in. Update the listing${data.contentEditor ? "" : " in Studio"} and publish it.` : `Everything required is in. Create the listing${data.contentEditor ? "" : " in Studio"}, publish it, then link it here with Edit.`
                  : `Finish the required items to put this on the website (${progress.required - progress.done} left).`}
              </p>
              {progress.ready && (
                <a href={listingHref(todo.propertyId, data.contentEditor)} {...(data.contentEditor ? {} : { target: "_blank", rel: "noopener" })} className={`${PRIMARY} max-sm:w-full`}>
                  <PiArrowSquareOut size={14} aria-hidden="true" /> {todo.propertyId ? "Open listing" : "Create listing"}
                </a>
              )}
            </div>
          )}
        </section>
      )}

      <section>
        <div className="flex items-center justify-between gap-3">
          <h3 className={HEADING}>{todo.partial ? "Your tasks" : "Tasks"} {subs.length > 0 && `· ${subs.filter((item) => item.status === "done").length}/${subs.length}`}</h3>
          {canEdit && <button type="button" onClick={() => onAddSub(todo)} className="press inline-flex min-h-11 items-center gap-1.5 px-2 text-xs text-[#cea8aa]"><PiPlus size={13} /> Add task</button>}
        </div>
        {subs.length === 0 ? (
          <p className="mt-2 text-sm text-white/40">Split the work into tasks and give each one to a person. They only see their own.</p>
        ) : (
          <ul className="mt-1 divide-y divide-white/[0.06]">
            {subs.map((item) => (
              <li key={item.id} className="flex items-center gap-3 py-1.5">
                <button type="button" role="checkbox" aria-checked={item.status === "done"} aria-label={`Done: ${item.title}`} onClick={() => void toggle(item)} className="press flex h-11 w-11 shrink-0 items-center justify-center -ml-2.5">
                  <span className={`flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${item.status === "done" ? "border-[#cea8aa] bg-[#82000d] text-white" : "border-white/30"}`}>{item.status === "done" && <PiCheck size={13} />}</span>
                </button>
                <button type="button" onClick={() => onEdit(item)} className="min-h-11 min-w-0 flex-1 text-left">
                  <span className={`block truncate text-sm ${item.status === "done" ? "text-white/40 line-through" : ""}`}>{item.title}</span>
                  {item.dueAt && <span className="block text-xs text-white/40">{dueLabel(item.dueAt, now)}</span>}
                </button>
                {item.assignees.length > 0 && <AvatarStack label={`Assigned to ${people(item.assignees).map((person) => person.name).join(", ")}`} people={people(item.assignees)} max={3} size={22} />}
              </li>
            ))}
          </ul>
        )}
      </section>
    </Sheet>
  );
}
