"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PiBuildings, PiCalendarBlank, PiCaretLeft, PiCaretRight, PiCheck, PiFlag, PiGearSix, PiListChecks, PiPlus, PiTreeStructure } from "react-icons/pi";
import { AvatarStack } from "@/components/admin/Avatars";
import { CategoriesSheet, CategorySetup } from "./CategoryEditor";
import { TodoDetail, TodoEditor, draftFrom, type Draft } from "./TodoSheets";
import { CHIP, HEADING, PANEL, PRIMARY, api, bucketOf, checklistProgress, dueLabel, errorText, sameDay, toLocalInput, type Bucket, type CategoryDraft, type TasksData, type Todo } from "./shared";

const BUCKETS: { id: Bucket; label: string }[] = [
  { id: "overdue", label: "Overdue" },
  { id: "today", label: "Today" },
  { id: "week", label: "This week" },
  { id: "later", label: "Later" },
  { id: "none", label: "No date" },
  { id: "done", label: "Done" },
];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function TasksApp({ suggestions }: { suggestions: CategoryDraft[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [data, setData] = useState<TasksData | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<"list" | "calendar">("list");
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  const [month, setMonth] = useState(() => { const date = new Date(); return new Date(date.getFullYear(), date.getMonth(), 1); });
  const [day, setDay] = useState<Date | null>(null);
  const [now, setNow] = useState<Date | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/todos", { cache: "no-store" });
      if (!response.ok) throw new Error();
      setData(await response.json());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => { setNow(new Date()); void load(); }, 0);
    const tick = setInterval(() => setNow(new Date()), 60_000);
    return () => { clearTimeout(timer); clearInterval(tick); };
  }, [load]);

  // Deep links: /admin/tasks?todo=<id> from notifications, ?new=1 from a shortcut.
  useEffect(() => {
    const id = params.get("todo");
    if (id) { const timer = setTimeout(() => setOpenId(id), 0); return () => clearTimeout(timer); }
    if (params.get("new") === "1" && data?.categories.length) {
      const timer = setTimeout(() => { setEditing(draftFrom()); router.replace("/admin/tasks"); }, 0);
      return () => clearTimeout(timer);
    }
  }, [params, data, router]);

  const mine = useCallback((todo: Todo) => !data || todo.createdBy === data.me || todo.assignees.includes(data.me) || todo.partial, [data]);
  const inScope = useCallback((todo: Todo) => scope === "all" || mine(todo), [scope, mine]);
  const top = useMemo(() => (data?.todos ?? []).filter((todo) => !todo.parentId && inScope(todo) && (!categoryFilter || todo.categoryId === categoryFilter)), [data, inScope, categoryFilter]);
  const subsOf = useCallback((id: string) => (data?.todos ?? []).filter((todo) => todo.parentId === id), [data]);
  const myOpenSubs = useMemo(() => (data?.todos ?? []).filter((todo) => todo.parentId && todo.status === "open" && todo.assignees.includes(data?.me ?? "")), [data]);

  if (failed && !data) {
    return (
      <div className={`mx-auto max-w-md px-6 py-12 text-center ${PANEL}`}>
        <h1 className="font-serif text-2xl">To-dos could not be loaded</h1>
        <p className="mt-2 text-sm text-white/55">The database may be waking up.</p>
        <button type="button" onClick={() => void load()} className={`${PRIMARY} mt-5`}>Try again</button>
      </div>
    );
  }
  if (!data || !now) {
    return <div className="grid max-w-5xl gap-2" aria-busy="true" aria-label="Loading to-dos">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-16 animate-pulse bg-white/[0.04] motion-reduce:animate-none" />)}</div>;
  }

  // First run: the suggested categories are reviewed and saved before anyone adds a to-do.
  if (data.categories.length === 0) {
    if (data.canManage) return <CategorySetup suggestions={suggestions} onDone={() => void load()} />;
    return (
      <div className={`mx-auto max-w-md px-6 py-12 text-center ${PANEL}`}>
        <PiListChecks size={30} aria-hidden="true" className="mx-auto text-[#cea8aa]" />
        <h1 className="mt-3 font-serif text-2xl">To-dos are not set up yet</h1>
        <p className="mt-2 text-sm leading-relaxed text-white/55">An admin needs to check the to-do categories first. Ask them to open To-dos once.</p>
      </div>
    );
  }

  const open = data.todos.find((todo) => todo.id === openId) ?? null;
  const categoryOf = (todo: Todo) => data.categories.find((item) => item.id === todo.categoryId);
  const people = (emails: string[]) => emails.map((email) => data.people.find((person) => person.email === email) ?? { email, name: email.split("@")[0] });
  const newDraft = (defaults: Partial<Draft> = {}) => setEditing(draftFrom(undefined, { categoryId: categoryFilter, ...defaults }));

  async function quickToggle(todo: Todo) {
    try {
      await api({ op: "status", id: todo.id, status: todo.status === "done" ? "open" : "done" });
      if (todo.status !== "done") toast.success("Done", { action: { label: "Undo", onClick: () => void api({ op: "status", id: todo.id, status: "open" }).then(load).catch((error) => toast.error(errorText(error))) } });
      await load();
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  const row = (todo: Todo) => {
    const category = categoryOf(todo);
    const progress = checklistProgress(todo, category);
    const subs = subsOf(todo.id);
    const overdue = todo.status === "open" && todo.dueAt && new Date(todo.dueAt) < now;
    return (
      <li key={todo.id} className="flex items-start gap-1 py-1.5 pl-1 pr-3 sm:pr-4">
        <button type="button" role="checkbox" aria-checked={todo.status === "done"} aria-label={`Done: ${todo.title}`} disabled={todo.partial} onClick={() => void quickToggle(todo)} className="press flex h-11 w-11 shrink-0 items-center justify-center disabled:opacity-40">
          <span className={`flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${todo.status === "done" ? "border-[#cea8aa] bg-[#82000d] text-white" : todo.priority === "high" ? "border-[#f0a08a]" : "border-white/30"}`}>{todo.status === "done" && <PiCheck size={13} />}</span>
        </button>
        <button type="button" onClick={() => setOpenId(todo.id)} className="min-w-0 flex-1 py-1.5 text-left">
          <span className={`block break-words text-sm leading-snug ${todo.status === "done" ? "text-white/40 line-through" : ""}`}>{todo.title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-white/45">
            {category && <span className="inline-flex min-w-0 items-center gap-1"><span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: category.color }} />{category.name}{todo.kind ? ` · ${todo.kind}` : ""}</span>}
            {todo.dueAt && <span className={overdue ? "text-[#f0a08a]" : ""}>{dueLabel(todo.dueAt, now)}</span>}
            {todo.propertyTitle && <span className="inline-flex min-w-0 max-w-[14rem] items-center gap-1"><PiBuildings size={11} aria-hidden="true" className="shrink-0" /><span className="truncate">{todo.propertyTitle}</span></span>}
            {subs.length > 0 && <span className="inline-flex items-center gap-1"><PiTreeStructure size={11} aria-hidden="true" />{subs.filter((item) => item.status === "done").length}/{subs.length}</span>}
            {progress.required > 0 && !todo.partial && <span className={`inline-flex items-center gap-1 ${progress.ready ? "text-[#cea8aa]" : ""}`}><PiListChecks size={11} aria-hidden="true" />{progress.done}/{progress.required}</span>}
            {todo.priority === "high" && <span className="inline-flex items-center gap-1 text-[#f0a08a]"><PiFlag size={11} aria-hidden="true" />High</span>}
            {todo.tags.slice(0, 3).map((tag) => <span key={tag} className="max-w-[8rem] truncate text-[#cea8aa]/80">#{tag}</span>)}
          </span>
        </button>
        {todo.assignees.length > 0 && <span className="pt-2.5"><AvatarStack label={`Assigned to ${people(todo.assignees).map((person) => person.name).join(", ")}`} people={people(todo.assignees)} max={3} size={24} /></span>}
      </li>
    );
  };

  /** A sub-task on its own: opens its parent, where the person sees only their own tasks. */
  const subRow = (todo: Todo) => {
    const parent = data.todos.find((item) => item.id === todo.parentId);
    const done = todo.status === "done";
    return (
      <li key={todo.id} className="flex items-center gap-1 py-1 pl-1 pr-3 sm:pr-4">
        <button type="button" role="checkbox" aria-checked={done} aria-label={`Done: ${todo.title}`} onClick={() => void quickToggle(todo)} className="press flex h-11 w-11 shrink-0 items-center justify-center">
          <span className={`flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${done ? "border-[#cea8aa] bg-[#82000d] text-white" : "border-white/30"}`}>{done && <PiCheck size={13} />}</span>
        </button>
        <button type="button" onClick={() => setOpenId(todo.parentId)} className="min-h-11 min-w-0 flex-1 text-left">
          <span className={`block truncate text-sm ${done ? "text-white/40 line-through" : ""}`}>{todo.title}</span>
          <span className="block truncate text-[11px] text-white/45">{parent?.title ?? "Task"}{todo.dueAt ? ` · ${dueLabel(todo.dueAt, now)}` : ""}</span>
        </button>
      </li>
    );
  };

  // Calendar grid: six weeks starting on Monday.
  const offset = (month.getDay() + 6) % 7;
  const cells = Array.from({ length: 42 }, (_, index) => new Date(month.getFullYear(), month.getMonth(), index - offset + 1));
  const dueOn = (date: Date) => data.todos.filter((todo) => todo.dueAt && sameDay(new Date(todo.dueAt), date) && inScope(todo) && (!categoryFilter || todo.categoryId === categoryFilter || todo.parentId));
  const dayItems = day ? dueOn(day) : [];
  const overdueCount = top.filter((todo) => bucketOf(todo, now) === "overdue").length;
  const todayCount = top.filter((todo) => bucketOf(todo, now) === "today").length;
  const doneCount = top.filter((todo) => todo.status === "done").length;

  return (
    <div className="max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-serif text-3xl">To-dos</h1>
          <p className="mt-1 text-sm text-white/55">
            <span className={overdueCount ? "text-[#f0a08a]" : ""}>{overdueCount} overdue</span> · {todayCount} due today
            {myOpenSubs.length > 0 && ` · ${myOpenSubs.length} task${myOpenSubs.length === 1 ? "" : "s"} for you`}
          </p>
        </div>
        <div className="flex gap-2">
          {data.canManage && <button type="button" onClick={() => setManaging(true)} aria-label="To-do categories" className="press flex h-11 w-11 items-center justify-center border border-white/15 text-white/70 transition-colors hover:text-white"><PiGearSix size={18} /></button>}
          <button type="button" onClick={() => newDraft()} className={`${PRIMARY} max-lg:!hidden`}><PiPlus size={15} /> New to-do</button>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div className="flex border border-white/15" role="group" aria-label="View">
          {([["list", "List", PiListChecks], ["calendar", "Calendar", PiCalendarBlank]] as const).map(([id, label, Icon]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`press inline-flex min-h-11 items-center gap-1.5 px-3 text-xs transition-colors ${view === id ? "bg-[#82000d] text-white" : "text-white/60 hover:text-white"}`}><Icon size={14} aria-hidden="true" />{label}</button>
          ))}
        </div>
        {data.seesAll && (
          <div className="flex border border-white/15" role="group" aria-label="Whose to-dos">
            {(["mine", "all"] as const).map((id) => (
              <button key={id} type="button" aria-pressed={scope === id} onClick={() => setScope(id)} className={`press min-h-11 px-3 text-xs transition-colors ${scope === id ? "bg-white/10 text-white" : "text-white/60 hover:text-white"}`}>{id === "mine" ? "Mine" : "Everyone's"}</button>
            ))}
          </div>
        )}
        <div role="group" aria-label="Filter by category" className="no-scrollbar -mx-4 flex min-w-0 basis-full gap-1.5 overflow-x-auto overscroll-x-contain px-4 sm:mx-0 sm:basis-auto sm:px-0">
          {data.categories.map((category) => (
            <button key={category.id} type="button" aria-pressed={categoryFilter === category.id} onClick={() => setCategoryFilter(categoryFilter === category.id ? null : category.id)} className={`${CHIP} min-h-11 ${categoryFilter === category.id ? "border-white/60 text-white" : "border-white/12 text-white/55 hover:text-white"}`}>
              <span className="h-2 w-2 rounded-full" style={{ background: category.color }} />{category.name}
            </button>
          ))}
        </div>
      </div>

      {view === "list" ? (
        <div className="mt-5 grid gap-5">
          {myOpenSubs.length > 0 && (
            <section>
              <h2 className={`${HEADING} mb-2 !text-[#d8c07a]`}>Your tasks</h2>
              <ul className="divide-y divide-white/[0.06] border border-[#d8c07a]/25 bg-[#251e1a]">
                {myOpenSubs.map(subRow)}
              </ul>
            </section>
          )}
          {BUCKETS.filter((bucket) => bucket.id !== "done" || showDone).map((bucket) => {
            const items = top.filter((todo) => bucketOf(todo, now) === bucket.id);
            if (!items.length) return null;
            return (
              <section key={bucket.id}>
                <h2 className={`${HEADING} mb-2 ${bucket.id === "overdue" ? "!text-[#f0a08a]" : ""}`}>{bucket.label} · {items.length}</h2>
                <ul className={`divide-y divide-white/[0.06] ${PANEL}`}>{items.map(row)}</ul>
              </section>
            );
          })}
          {top.every((todo) => todo.status === "done") && (
            <div className="border border-dashed border-white/15 px-6 py-12 text-center">
              <PiListChecks size={30} aria-hidden="true" className="mx-auto text-[#cea8aa]" />
              <h2 className="mt-3 font-serif text-2xl">Nothing to do</h2>
              <p className="mx-auto mt-1 max-w-sm text-sm text-white/55">Add a to-do for the next property you find, and Pavani walks you through what the listing needs.</p>
              <button type="button" onClick={() => newDraft()} className={`${PRIMARY} mt-5`}><PiPlus size={15} /> New to-do</button>
            </div>
          )}
          {doneCount > 0 && (
            <button type="button" onClick={() => setShowDone(!showDone)} className="press min-h-11 justify-self-start text-xs text-white/50 underline-offset-4 hover:underline">{showDone ? "Hide done" : `Show done (${doneCount})`}</button>
          )}
        </div>
      ) : (
        <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section className={`min-w-0 p-2 sm:p-4 ${PANEL}`}>
            <div className="flex items-center justify-between">
              <button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="press flex h-11 w-11 items-center justify-center text-white/60 hover:text-white"><PiCaretLeft size={16} /></button>
              <h2 className="font-serif text-xl">{month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</h2>
              <button type="button" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="press flex h-11 w-11 items-center justify-center text-white/60 hover:text-white"><PiCaretRight size={16} /></button>
            </div>
            <div className="mt-2 grid grid-cols-7 text-center text-[10px] font-bold uppercase tracking-[0.1em] text-white/35" aria-hidden="true">{WEEKDAYS.map((name) => <span key={name} className="py-1.5">{name}</span>)}</div>
            <div className="grid grid-cols-7 gap-px bg-white/[0.06]">
              {cells.map((date) => {
                const items = dueOn(date);
                const inMonth = date.getMonth() === month.getMonth();
                const isToday = sameDay(date, now);
                const selected = Boolean(day && sameDay(date, day));
                const late = items.some((todo) => todo.status === "open" && new Date(todo.dueAt!) < now);
                return (
                  <button key={date.toISOString()} type="button" onClick={() => setDay(date)} aria-label={`${date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}, ${items.length} due${late ? ", some overdue" : ""}`} aria-pressed={selected} className={`flex min-h-12 min-w-0 flex-col items-center justify-start gap-1 p-1 text-xs transition-colors sm:h-20 sm:items-start sm:p-2 ${selected ? "bg-[#82000d]/35" : "bg-[#251e1a] hover:bg-[#2c2420]"} ${inMonth ? "" : "text-white/25"}`}>
                    <span className={`flex h-6 w-6 items-center justify-center rounded-full tabular-nums ${isToday ? "bg-[#cea8aa] font-bold text-[#1c1714]" : ""}`}>{date.getDate()}</span>
                    {items.length > 0 && (
                      <span className="flex items-center gap-0.5" aria-hidden="true">
                        {items.slice(0, 3).map((todo) => <span key={todo.id} className="h-1.5 w-1.5 rounded-full" style={{ background: todo.status === "done" ? "rgba(255,255,255,.25)" : late && new Date(todo.dueAt!) < now ? "#f0a08a" : categoryOf(todo)?.color ?? "#cea8aa" }} />)}
                        {items.length > 3 && <span className="hidden text-[9px] text-white/50 min-[400px]:inline">+{items.length - 3}</span>}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
          <section aria-live="polite" className="min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="min-w-0 truncate font-serif text-xl">{day ? day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }) : "Pick a day"}</h2>
              {day && <button type="button" onClick={() => { const at = new Date(day); at.setHours(10, 0, 0, 0); newDraft({ dueAt: toLocalInput(at) }); }} className="press inline-flex min-h-11 shrink-0 items-center gap-1.5 px-2 text-xs text-[#cea8aa]"><PiPlus size={13} /> Add</button>}
            </div>
            {day && (dayItems.length ? <ul className={`mt-2 divide-y divide-white/[0.06] ${PANEL}`}>{dayItems.map((todo) => (todo.parentId ? subRow(todo) : row(todo)))}</ul> : <p className="mt-2 text-sm text-white/45">Nothing due.</p>)}
          </section>
        </div>
      )}

      <button type="button" onClick={() => newDraft()} aria-label="New to-do" className="press fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-[#82000d] text-white shadow-[0_12px_30px_-6px_rgba(130,0,13,0.7)] lg:hidden">
        <PiPlus size={24} aria-hidden="true" />
      </button>

      {open && !editing && (
        <TodoDetail
          key={open.id + JSON.stringify(open.checklist)}
          data={data}
          todo={open}
          reload={load}
          onClose={() => { setOpenId(null); if (params.get("todo")) router.replace("/admin/tasks"); }}
          onEdit={(todo) => setEditing(draftFrom(todo))}
          onAddSub={(parent) => setEditing(draftFrom(undefined, { parentId: parent.id }))}
        />
      )}
      {editing && (
        <TodoEditor
          data={data}
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={(id) => { const parent = editing.parentId; setEditing(null); void load(); setOpenId(parent ?? id); }}
        />
      )}
      <CategoriesSheet open={managing} onOpenChange={setManaging} categories={data.categories} onChanged={() => void load()} />
    </div>
  );
}
