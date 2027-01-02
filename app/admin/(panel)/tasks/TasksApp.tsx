"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  PiArrowRight,
  PiBuildings,
  PiCalendarBlank,
  PiCalendarCheck,
  PiCalendarDots,
  PiCaretDown,
  PiCaretLeft,
  PiCaretRight,
  PiCheck,
  PiCheckCircle,
  PiColumns,
  PiFlag,
  PiFlagFill,
  PiGearSix,
  PiKanban,
  PiListChecks,
  PiMagnifyingGlass,
  PiPlus,
  PiSun,
  PiTray,
  PiTreeStructure,
  PiUser,
  PiX,
} from "react-icons/pi";
import { AvatarStack } from "@/components/admin/Avatars";
import { CategoriesSheet, CategorySetup } from "./CategoryEditor";
import { parseQuickAdd, shiftTo } from "./quickAdd";
import { TodoDetail, TodoEditor, draftFrom, type Draft } from "./TodoSheets";
import { PANEL, PRIMARY, api, bucketOf, checklistProgress, dueLabel, errorText, sameDay, toLocalInput, type Bucket, type CategoryDraft, type TasksData, type Todo, type TodoCategory } from "./shared";

type SmartView = "today" | "upcoming" | "anytime" | "all" | "done";
type Layout = "list" | "board" | "calendar";
type Section = { id: string; label: string; tone?: "alert"; items: Todo[]; action?: { label: string; run: () => void } };

const VIEWS: { id: SmartView; label: string; icon: typeof PiSun; hint: string }[] = [
  { id: "today", label: "Today", icon: PiSun, hint: "Overdue and due today" },
  { id: "upcoming", label: "Upcoming", icon: PiCalendarDots, hint: "Due from tomorrow" },
  { id: "anytime", label: "No date", icon: PiTray, hint: "Open, with no due date" },
  { id: "all", label: "All open", icon: PiListChecks, hint: "Everything still to do" },
  { id: "done", label: "Done", icon: PiCheckCircle, hint: "Finished in the last 30 days" },
];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const PREFS_KEY = "pavani-todos-prefs";
const DAY_MS = 86_400_000;
const ALERT = "#f0a08a";
const ACCENT = "#cea8aa";

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const rank = (todo: Todo) => (todo.priority === "high" ? 0 : todo.priority === "normal" ? 1 : 2);
/** Flagged first, then the soonest due, then the oldest. */
const byUrgency = (a: Todo, b: Todo) => rank(a) - rank(b) || (a.dueAt ? Date.parse(a.dueAt) : Infinity) - (b.dueAt ? Date.parse(b.dueAt) : Infinity) || Date.parse(a.createdAt) - Date.parse(b.createdAt);

type Prefs = { layout?: Layout; view?: SmartView; scope?: "mine" | "all"; collapsed?: string[] };
function readPrefs(): Prefs {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}");
  } catch {
    return {};
  }
}

/** Everything the save API needs: it replaces the whole to-do, so a quick change sends every field as it is. */
const saveBody = (todo: Todo) => ({
  op: "save",
  id: todo.id,
  title: todo.title,
  notes: todo.notes,
  categoryId: todo.categoryId,
  kind: todo.kind,
  priority: todo.priority,
  dueAt: todo.dueAt,
  tags: todo.tags,
  propertyId: todo.propertyId,
  propertyTitle: todo.propertyTitle,
  dealRef: todo.dealRef,
  assignees: todo.assignees,
});

/**
 * To-dos, arranged the way task apps people already know work:
 * - Smart views down the side (Today, Upcoming, No date, All open, Done) with live counts.
 * - One-line quick add that reads dates, people, tags, priority and category as you type.
 * - Rows finish with one tap (with Undo), and reschedule or flag from the row without opening anything.
 * - The same to-dos as a list, a board by category, or a month calendar.
 */
export default function TasksApp({ suggestions }: { suggestions: CategoryDraft[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [data, setData] = useState<TasksData | null>(null);
  const [failed, setFailed] = useState(false);
  const [layout, setLayout] = useState<Layout>("list");
  const [view, setView] = useState<SmartView>("today");
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Draft | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  const [month, setMonth] = useState(() => { const date = new Date(); return new Date(date.getFullYear(), date.getMonth(), 1); });
  const [day, setDay] = useState<Date | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  const [finishing, setFinishing] = useState<string[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLInputElement>(null);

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
    const timer = setTimeout(() => {
      const prefs = readPrefs();
      if (prefs.layout) setLayout(prefs.layout);
      if (prefs.view) setView(prefs.view);
      if (prefs.scope) setScope(prefs.scope);
      if (prefs.collapsed) setCollapsed(prefs.collapsed);
      setNow(new Date());
      void load();
    }, 0);
    const tick = setInterval(() => setNow(new Date()), 60_000);
    return () => { clearTimeout(timer); clearInterval(tick); };
  }, [load]);

  const savePrefs = useCallback((patch: Prefs) => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...patch }));
    } catch {}
  }, []);

  // Deep links: /admin/tasks?todo=<id> from notifications, ?new=1 from a shortcut.
  useEffect(() => {
    const id = params.get("todo");
    if (id) { const timer = setTimeout(() => setOpenId(id), 0); return () => clearTimeout(timer); }
    if (params.get("new") === "1" && data?.categories.length) {
      const timer = setTimeout(() => { addRef.current?.focus(); router.replace("/admin/tasks"); }, 0);
      return () => clearTimeout(timer);
    }
  }, [params, data, router]);

  // N: add a to-do. /: search. Only when not typing somewhere.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.metaKey || event.ctrlKey || event.altKey || target?.closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
      if (event.key === "n" || event.key === "N") { event.preventDefault(); addRef.current?.focus(); }
      else if (event.key === "/") { event.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const mine = useCallback((todo: Todo) => !data || todo.createdBy === data.me || todo.assignees.includes(data.me) || todo.partial, [data]);
  const inScope = useCallback((todo: Todo) => scope === "all" || mine(todo), [scope, mine]);
  const term = search.trim().toLowerCase();
  const base = useMemo(
    () =>
      (data?.todos ?? []).filter(
        (todo) =>
          !todo.parentId &&
          inScope(todo) &&
          (!categoryFilter || todo.categoryId === categoryFilter) &&
          (!term || `${todo.title} ${todo.notes} ${todo.tags.join(" ")} ${todo.propertyTitle ?? ""} ${todo.kind ?? ""}`.toLowerCase().includes(term))
      ),
    [data, inScope, categoryFilter, term]
  );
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
    return (
      <div className="grid max-w-6xl gap-3 lg:grid-cols-[13.5rem_1fr]" aria-busy="true" aria-label="Loading to-dos">
        <div className="hidden h-64 animate-pulse bg-white/[0.04] motion-reduce:animate-none lg:block" />
        <div className="grid gap-2">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-16 animate-pulse bg-white/[0.04] motion-reduce:animate-none" />)}</div>
      </div>
    );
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

  const today0 = startOfDay(now).getTime();
  const isOpen = (todo: Todo) => todo.status === "open" || finishing.includes(todo.id);
  const openTodos = base.filter(isOpen);
  const inView: Record<SmartView, (todo: Todo) => boolean> = {
    today: (todo) => isOpen(todo) && Boolean(todo.dueAt) && Date.parse(todo.dueAt!) < today0 + DAY_MS,
    upcoming: (todo) => isOpen(todo) && Boolean(todo.dueAt) && Date.parse(todo.dueAt!) >= today0 + DAY_MS,
    anytime: (todo) => isOpen(todo) && !todo.dueAt,
    all: isOpen,
    done: (todo) => todo.status === "done" && !finishing.includes(todo.id) && (!todo.completedAt || Date.parse(todo.completedAt) > today0 - 30 * DAY_MS),
  };
  const counts = Object.fromEntries(VIEWS.map((item) => [item.id, base.filter(inView[item.id]).length])) as Record<SmartView, number>;
  const overdueCount = openTodos.filter((todo) => bucketOf(todo, now) === "overdue").length;
  const doneToday = base.filter((todo) => todo.status === "done" && !finishing.includes(todo.id) && todo.completedAt && Date.parse(todo.completedAt) >= today0).length;
  const todayTotal = counts.today + doneToday;

  const open = data.todos.find((todo) => todo.id === openId) ?? null;
  const categoryOf = (todo: Todo) => data.categories.find((item) => item.id === todo.categoryId);
  const people = (emails: string[]) => emails.map((email) => data.people.find((person) => person.email === email) ?? { email, name: email.split("@")[0] });
  const subsOf = (id: string) => data.todos.filter((todo) => todo.parentId === id);
  const newDraft = (defaults: Partial<Draft> = {}) => setEditing(draftFrom(undefined, { categoryId: categoryFilter, ...defaults }));

  function patchLocal(id: string, change: Partial<Todo>) {
    setData((current) => (current ? { ...current, todos: current.todos.map((todo) => (todo.id === id ? { ...todo, ...change } : todo)) } : current));
  }

  /** Saves a quick change to one to-do (the API replaces the whole to-do, so everything else is sent as it is). */
  async function update(todo: Todo, change: Partial<Pick<Todo, "dueAt" | "priority">>, message?: string) {
    const before = { dueAt: todo.dueAt, priority: todo.priority };
    const next = { ...todo, ...change };
    patchLocal(todo.id, change);
    try {
      await api(saveBody(next));
      if (message) toast.success(message, { action: { label: "Undo", onClick: () => void update(next, before) } });
      return true;
    } catch (error) {
      patchLocal(todo.id, before);
      toast.error(errorText(error));
      return false;
    }
  }

  async function reopen(todo: Todo) {
    patchLocal(todo.id, { status: "open", completedAt: null });
    try {
      await api({ op: "status", id: todo.id, status: "open" });
    } catch (error) {
      toast.error(errorText(error));
    }
    void load();
  }

  async function toggleDone(todo: Todo) {
    if (todo.status === "done") return reopen(todo);
    // The tick shows for a moment before the row leaves the list.
    setFinishing((ids) => [...ids, todo.id]);
    patchLocal(todo.id, { status: "done", completedAt: new Date().toISOString() });
    try {
      await api({ op: "status", id: todo.id, status: "done" });
      toast.success(`Done: ${todo.title}`, { action: { label: "Undo", onClick: () => void reopen(todo) } });
    } catch (error) {
      patchLocal(todo.id, { status: "open", completedAt: null });
      toast.error(errorText(error));
    } finally {
      setTimeout(() => setFinishing((ids) => ids.filter((id) => id !== todo.id)), 650);
    }
  }

  async function moveOverdueToToday(items: Todo[]) {
    const movable = items.filter((todo) => !todo.partial);
    const results = await Promise.all(movable.map((todo) => update(todo, { dueAt: shiftTo("today", todo.dueAt, now!) })));
    const moved = results.filter(Boolean).length;
    if (moved) toast.success(`${moved} moved to today`);
  }

  function toggleSection(id: string) {
    setCollapsed((list) => {
      const next = list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
      savePrefs({ collapsed: next });
      return next;
    });
  }

  function chooseView(next: SmartView) {
    setView(next);
    savePrefs({ view: next });
    if (layout === "calendar") { setLayout("list"); savePrefs({ layout: "list" }); }
  }

  // Sections for the chosen view.
  const items = base.filter(inView[view]);
  const sections: Section[] = [];
  if (view === "today") {
    const overdue = items.filter((todo) => bucketOf(todo, now) === "overdue").sort(byUrgency);
    const due = items.filter((todo) => bucketOf(todo, now) !== "overdue").sort(byUrgency);
    sections.push({ id: "overdue", label: "Overdue", tone: "alert", items: overdue, action: overdue.filter((todo) => !todo.partial).length > 1 ? { label: "Move all to today", run: () => void moveOverdueToToday(overdue) } : undefined });
    sections.push({ id: "today", label: "Today", items: due });
  } else if (view === "upcoming") {
    const byDay = new Map<string, Todo[]>();
    for (const todo of [...items].sort((a, b) => Date.parse(a.dueAt!) - Date.parse(b.dueAt!))) {
      const due = new Date(todo.dueAt!);
      const days = Math.round((startOfDay(due).getTime() - today0) / DAY_MS);
      const key = days < 14 ? startOfDay(due).toISOString() : `${due.getFullYear()}-${due.getMonth()}`;
      byDay.set(key, [...(byDay.get(key) ?? []), todo]);
    }
    for (const [key, list] of byDay) {
      const first = new Date(list[0].dueAt!);
      const days = Math.round((startOfDay(first).getTime() - today0) / DAY_MS);
      const label = key.includes("T")
        ? days === 1 ? `Tomorrow · ${first.toLocaleDateString("en-GB", { weekday: "long" })}` : first.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" })
        : first.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
      sections.push({ id: `up-${key}`, label, items: list.sort(byUrgency) });
    }
  } else if (view === "anytime") {
    sections.push({ id: "anytime", label: "No date", items: [...items].sort(byUrgency) });
  } else if (view === "all") {
    const labels: [Bucket, string][] = [["overdue", "Overdue"], ["today", "Today"], ["week", "Next 7 days"], ["later", "Later"], ["none", "No date"]];
    for (const [id, label] of labels) {
      sections.push({ id: `all-${id}`, label, tone: id === "overdue" ? "alert" : undefined, items: items.filter((todo) => bucketOf(finishing.includes(todo.id) ? { ...todo, status: "open" } : todo, now) === id).sort(byUrgency) });
    }
  } else {
    const sorted = [...items].sort((a, b) => Date.parse(b.completedAt ?? b.createdAt) - Date.parse(a.completedAt ?? a.createdAt));
    const when = (todo: Todo) => {
      const at = Date.parse(todo.completedAt ?? todo.createdAt);
      return at >= today0 ? "Today" : at >= today0 - DAY_MS ? "Yesterday" : at >= today0 - 7 * DAY_MS ? "Earlier this week" : "Earlier";
    };
    for (const label of ["Today", "Yesterday", "Earlier this week", "Earlier"]) sections.push({ id: `done-${label}`, label, items: sorted.filter((todo) => when(todo) === label) });
  }
  const visibleSections = sections.filter((section) => section.items.length);

  const tick = (todo: Todo, size: "row" | "card" = "row") => {
    const done = todo.status === "done";
    const ring = todo.priority === "high" ? "border-[#f0a08a]" : todo.priority === "low" ? "border-white/20" : "border-white/35";
    const box = size === "row" ? "h-6 w-6" : "h-5 w-5";
    return (
      <button type="button" role="checkbox" aria-checked={done} aria-label={`${done ? "Not done" : "Done"}: ${todo.title}`} disabled={todo.partial} onClick={() => void toggleDone(todo)} className={`press group/tick flex shrink-0 items-center justify-center disabled:opacity-40 ${size === "row" ? "h-11 w-11" : "-m-2 h-9 w-9"}`}>
        <span className={`flex ${box} items-center justify-center rounded-full border-2 transition-colors ${done ? "border-[#cea8aa] bg-[#82000d] text-[#faf8f4]" : `${ring} group-hover/tick:border-[#cea8aa] group-hover/tick:text-[#cea8aa]`}`}>
          <PiCheck size={size === "row" ? 12 : 11} aria-hidden="true" className={done ? "" : "opacity-0 group-hover/tick:opacity-70"} />
        </span>
      </button>
    );
  };

  const row = (todo: Todo, compact = false) => {
    const category = categoryOf(todo);
    const progress = checklistProgress(todo, category);
    const subs = subsOf(todo.id);
    const done = todo.status === "done";
    const overdue = !done && todo.dueAt && new Date(todo.dueAt) < now;
    const leaving = finishing.includes(todo.id);
    const editable = !todo.partial;
    return (
      <li key={todo.id} className={`group relative flex items-start gap-1 py-1 pl-1 pr-2 transition-all duration-500 sm:pr-3 ${leaving ? "bg-[#82000d]/15 opacity-60" : "hover:bg-white/[0.025]"}`}>
        {tick(todo)}
        <button type="button" onClick={() => setOpenId(todo.id)} className="min-w-0 flex-1 py-2 text-left">
          <span className={`block break-words text-[15px] leading-snug transition-colors ${done ? "text-white/45 line-through decoration-white/30" : "text-white"}`}>{todo.title}</span>
          {!compact && todo.notes && !done && <span className="mt-0.5 block truncate text-xs text-white/55">{todo.notes}</span>}
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/55">
            {todo.dueAt && (
              <span className={`inline-flex items-center gap-1 ${overdue ? "font-medium text-[#f0a08a]" : bucketOf(todo, now) === "today" ? "text-[#cea8aa]" : ""}`}>
                <PiCalendarBlank size={12} aria-hidden="true" />{dueLabel(todo.dueAt, now)}
              </span>
            )}
            {category && <span className="inline-flex min-w-0 items-center gap-1"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: category.color }} />{category.name}{todo.kind ? ` · ${todo.kind}` : ""}</span>}
            {todo.propertyTitle && <span className="inline-flex min-w-0 max-w-[14rem] items-center gap-1"><PiBuildings size={12} aria-hidden="true" className="shrink-0" /><span className="truncate">{todo.propertyTitle}</span></span>}
            {progress.required > 0 && !todo.partial && (
              <span className={`inline-flex items-center gap-1.5 ${progress.ready ? "text-[#cea8aa]" : ""}`} title="Required checklist items">
                <span className="relative h-1.5 w-10 overflow-hidden rounded-full bg-white/10"><span className="absolute inset-y-0 left-0 rounded-full bg-current" style={{ width: `${(progress.done / progress.required) * 100}%` }} /></span>
                {progress.done}/{progress.required}
              </span>
            )}
            {subs.length > 0 && <span className="inline-flex items-center gap-1"><PiTreeStructure size={12} aria-hidden="true" />{subs.filter((item) => item.status === "done").length}/{subs.length}</span>}
            {todo.tags.slice(0, 3).map((tag) => <span key={tag} className="max-w-[8rem] truncate text-[#cea8aa]/80">#{tag}</span>)}
          </span>
        </button>
        {editable && !done && (
          <div className="flex shrink-0 items-center gap-0.5 pt-1 opacity-100 transition-opacity lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">
            <DateMenu todo={todo} now={now} onPick={(dueAt, label) => void update(todo, { dueAt }, label)} />
            <button type="button" aria-label={todo.priority === "high" ? "Remove flag" : "Flag as high priority"} aria-pressed={todo.priority === "high"} title={todo.priority === "high" ? "Remove flag" : "Flag"} onClick={() => void update(todo, { priority: todo.priority === "high" ? "normal" : "high" })} className={`flex h-10 w-10 items-center justify-center transition-colors hover:bg-white/[0.06] ${todo.priority === "high" ? "text-[#f0a08a]" : "text-white/55 hover:text-white"}`}>
              {todo.priority === "high" ? <PiFlagFill size={16} /> : <PiFlag size={16} />}
            </button>
          </div>
        )}
        {todo.priority === "high" && (!editable || done) && <PiFlagFill size={14} className="mt-3.5 shrink-0 text-[#f0a08a]" aria-label="High priority" />}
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
        {tick({ ...todo, partial: false })}
        <button type="button" onClick={() => setOpenId(todo.parentId)} className="min-h-11 min-w-0 flex-1 text-left">
          <span className={`block truncate text-[15px] ${done ? "text-white/45 line-through" : ""}`}>{todo.title}</span>
          <span className="block truncate text-xs text-white/55">On “{parent?.title ?? "a to-do"}”{todo.dueAt ? ` · ${dueLabel(todo.dueAt, now)}` : ""}</span>
        </button>
      </li>
    );
  };

  // Calendar grid: six weeks starting on Monday. Sub-tasks given to this person show on their day too.
  const offset = (month.getDay() + 6) % 7;
  const cells = Array.from({ length: 42 }, (_, index) => new Date(month.getFullYear(), month.getMonth(), index - offset + 1));
  const dueOn = (date: Date) => data.todos.filter((todo) => todo.dueAt && sameDay(new Date(todo.dueAt), date) && inScope(todo) && (todo.parentId ? todo.assignees.includes(data.me) : (!categoryFilter || todo.categoryId === categoryFilter)));
  const dayItems = day ? dueOn(day).sort(byUrgency) : [];
  const activeView = VIEWS.find((item) => item.id === view)!;
  const scopeButton = (id: "mine" | "all", phone = false) => (
    <button key={id} type="button" aria-pressed={scope === id} onClick={() => { setScope(id); savePrefs({ scope: id }); }} className={phone ? `min-h-10 shrink-0 border px-3 text-xs ${scope === id ? "border-white/60 bg-white/10 text-white" : "border-white/12 text-white/60"}` : `inline-flex min-h-9 items-center justify-center gap-1 text-xs transition-colors ${scope === id ? "bg-white/10 font-medium text-white" : "text-white/60 hover:text-white"}`}>
      {id === "mine" ? <>{!phone && <PiUser size={12} aria-hidden="true" />} Mine</> : "Everyone's"}
    </button>
  );

  return (
    <div className="max-w-6xl pb-24 lg:pb-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <ProgressRing done={doneToday} total={todayTotal} />
          <div className="min-w-0">
            <h1 className="font-serif text-3xl">To-dos</h1>
            <p className="mt-0.5 text-sm text-white/60">
              {todayTotal === 0 ? "Nothing due today." : doneToday === todayTotal ? "Today is done. Nice work." : `${doneToday} of ${todayTotal} done today`}
              {overdueCount > 0 && <span className="text-[#f0a08a]"> · {overdueCount} overdue</span>}
              {myOpenSubs.length > 0 && ` · ${myOpenSubs.length} task${myOpenSubs.length === 1 ? "" : "s"} for you`}
            </p>
          </div>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 border border-white/15 px-3 focus-within:border-[#a8323c] sm:min-w-52 sm:flex-none">
            <PiMagnifyingGlass size={15} className="shrink-0 text-white/55" aria-hidden="true" />
            <input ref={searchRef} value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") { setSearch(""); event.currentTarget.blur(); } }} placeholder="Search" aria-label="Search to-dos" className="focus-inside w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-white/40" />
            {search ? <button type="button" aria-label="Clear search" onClick={() => setSearch("")} className="flex h-8 w-8 shrink-0 items-center justify-center text-white/60"><PiX size={13} /></button> : <kbd className="hidden border border-white/15 px-1 text-[11px] text-white/55 lg:inline">/</kbd>}
          </label>
          <div className="flex border border-white/15" role="group" aria-label="Layout">
            {([["list", "List", PiListChecks], ["board", "Board", PiKanban], ["calendar", "Calendar", PiCalendarBlank]] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" aria-pressed={layout === id} aria-label={label} title={label} onClick={() => { setLayout(id); savePrefs({ layout: id }); }} className={`press inline-flex min-h-11 items-center gap-1.5 px-3 text-xs transition-colors ${layout === id ? "bg-[#82000d] text-[#faf8f4]" : "text-white/60 hover:text-white"}`}>
                <Icon size={15} aria-hidden="true" /><span className="hidden md:inline">{label}</span>
              </button>
            ))}
          </div>
          {data.canManage && <button type="button" onClick={() => setManaging(true)} aria-label="To-do categories" title="Categories and checklists" className="press flex h-11 w-11 items-center justify-center border border-white/15 text-white/70 transition-colors hover:text-white"><PiGearSix size={18} /></button>}
        </div>
      </header>

      <div className="mt-5 grid gap-5 lg:grid-cols-[13.5rem_minmax(0,1fr)]">
        {/* Smart views: a column on wide screens, a scrolling row on phones. */}
        <aside className="min-w-0">
          <nav aria-label="To-do views" className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto overscroll-x-contain px-4 lg:mx-0 lg:grid lg:gap-0.5 lg:overflow-visible lg:px-0">
            {VIEWS.map(({ id, label, icon: Icon, hint }) => {
              const active = view === id && layout !== "calendar";
              const count = counts[id];
              const alert = id === "today" && overdueCount > 0;
              return (
                <button key={id} type="button" aria-current={active ? "page" : undefined} title={hint} onClick={() => chooseView(id)} className={`relative flex min-h-11 shrink-0 items-center gap-2.5 border px-3 text-sm transition-colors lg:min-h-10 lg:border-transparent ${active ? "border-[#a8323c] bg-[#82000d]/25 text-white" : "border-white/12 text-white/75 hover:bg-white/5 hover:text-white"}`}>
                  <Icon size={17} aria-hidden="true" style={{ color: active ? ACCENT : alert ? ALERT : undefined }} className={active || alert ? "" : "text-white/55"} />
                  {label}
                  {count > 0 && id !== "done" && <span className={`ml-auto min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 tabular-nums ${alert ? "bg-[#f0a08a] text-[#1c1714]" : "bg-white/10 text-white/80"}`}>{count}</span>}
                </button>
              );
            })}
          </nav>

          <div className="mt-5 hidden lg:block">
            {data.seesAll && (
              <>
                <p className="mb-1 px-3 text-xs font-semibold text-white/55">Whose</p>
                <div className="mb-5 grid grid-cols-2 border border-white/12 p-0.5" role="group" aria-label="Whose to-dos">
                  {(["mine", "all"] as const).map((id) => scopeButton(id))}
                </div>
              </>
            )}
            <p className="mb-1 px-3 text-xs font-semibold text-white/55">Categories</p>
            <div className="grid gap-0.5">
              {data.categories.map((category) => {
                const on = categoryFilter === category.id;
                const count = openTodos.filter((todo) => todo.categoryId === category.id).length;
                return (
                  <button key={category.id} type="button" aria-pressed={on} onClick={() => setCategoryFilter(on ? null : category.id)} className={`flex min-h-9 items-center gap-2.5 px-3 text-sm transition-colors ${on ? "bg-white/10 font-medium text-white" : "text-white/70 hover:bg-white/5 hover:text-white"}`}>
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: category.color }} />
                    <span className="truncate">{category.name}</span>
                    <span className="ml-auto text-xs tabular-nums text-white/55">{count || ""}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-6 px-3 text-xs leading-relaxed text-white/55">
              <kbd className="border border-white/15 px-1">N</kbd> new to-do · <kbd className="border border-white/15 px-1">/</kbd> search
            </p>
          </div>

          {/* Phones: whose and category as a compact row. */}
          <div className="no-scrollbar -mx-4 mt-2 flex gap-1.5 overflow-x-auto overscroll-x-contain px-4 lg:hidden">
            {data.seesAll && (["mine", "all"] as const).map((id) => scopeButton(id, true))}
            {data.categories.map((category) => (
              <button key={category.id} type="button" aria-pressed={categoryFilter === category.id} onClick={() => setCategoryFilter(categoryFilter === category.id ? null : category.id)} className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 border px-3 text-xs ${categoryFilter === category.id ? "border-white/60 bg-white/10 text-white" : "border-white/12 text-white/60"}`}>
                <span className="h-2 w-2 rounded-full" style={{ background: category.color }} />{category.name}
              </button>
            ))}
          </div>
        </aside>

        <div className="min-w-0">
          {layout !== "calendar" && (
            <QuickAdd
              inputRef={addRef}
              data={data}
              now={now}
              defaults={{ categoryId: categoryFilter, dueToday: view === "today" }}
              onAdded={() => void load()}
              onMore={(draft) => setEditing(draft)}
            />
          )}

          {layout === "list" && (
            <div className="mt-4 grid gap-4">
              {myOpenSubs.length > 0 && scope === "mine" && view !== "done" && !term && (
                <section>
                  <SectionHead label="Tasks given to you" count={myOpenSubs.length} tone="gold" collapsed={collapsed.includes("subs")} onToggle={() => toggleSection("subs")} />
                  {!collapsed.includes("subs") && <ul className="divide-y divide-white/[0.06] border border-[#d8c07a]/25 bg-[#251e1a]">{myOpenSubs.map(subRow)}</ul>}
                </section>
              )}
              {visibleSections.map((section) => (
                <section key={section.id}>
                  <SectionHead label={section.label} count={section.items.length} tone={section.tone} collapsed={collapsed.includes(section.id)} onToggle={() => toggleSection(section.id)} action={section.action} />
                  {!collapsed.includes(section.id) && <ul className={`divide-y divide-white/[0.06] ${PANEL}`}>{section.items.map((todo) => row(todo))}</ul>}
                </section>
              ))}
              {!visibleSections.length && <EmptyState view={view} searching={Boolean(term)} onAdd={() => addRef.current?.focus()} onShow={chooseView} counts={counts} />}
            </div>
          )}

          {layout === "board" && (
            <div className="no-scrollbar -mx-4 mt-4 flex gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 lg:mx-0 lg:px-0">
              {[...data.categories, null].map((category) => {
                const list = items.filter((todo) => (category ? todo.categoryId === category.id : !todo.categoryId || !data.categories.some((item) => item.id === todo.categoryId))).sort(byUrgency);
                if (!category && !list.length) return null;
                if (categoryFilter && category?.id !== categoryFilter) return null;
                return (
                  <section key={category?.id ?? "none"} className="flex w-72 shrink-0 flex-col border border-white/10 bg-[#201915]">
                    <header className="flex items-center gap-2 border-b border-white/10 px-3 py-2.5">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: category?.color ?? "rgba(255,255,255,.35)" }} />
                      <span role="heading" aria-level={2} className="truncate text-xs font-semibold text-white/80">{category?.name ?? "No category"}</span>
                      <span className="ml-auto text-xs tabular-nums text-white/55">{list.length}</span>
                    </header>
                    <ul className="grid max-h-[65vh] content-start gap-2 overflow-y-auto p-2">
                      {list.map((todo) => (
                        <BoardCard key={todo.id} todo={todo} now={now} category={category ?? undefined} people={people(todo.assignees)} subs={subsOf(todo.id)} finishing={finishing.includes(todo.id)} tick={tick(todo, "card")} onOpen={() => setOpenId(todo.id)} />
                      ))}
                      {!list.length && <li className="px-2 py-6 text-center text-xs text-white/55">Nothing here</li>}
                    </ul>
                    {category && view !== "done" && (
                      <button type="button" onClick={() => newDraft({ categoryId: category.id })} className="flex min-h-11 items-center gap-1.5 border-t border-white/10 px-3 text-xs text-white/70 transition-colors hover:bg-white/5 hover:text-white"><PiPlus size={13} aria-hidden="true" /> Add to {category.name}</button>
                    )}
                  </section>
                );
              })}
            </div>
          )}

          {layout === "calendar" && (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
              <section className={`min-w-0 p-2 sm:p-4 ${PANEL}`}>
                <div className="flex items-center justify-between">
                  <button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="press flex h-11 w-11 items-center justify-center text-white/60 hover:text-white"><PiCaretLeft size={16} /></button>
                  <div className="flex items-center gap-2">
                    <h2 className="font-serif text-xl">{month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</h2>
                    <button type="button" onClick={() => { const date = new Date(); setMonth(new Date(date.getFullYear(), date.getMonth(), 1)); setDay(startOfDay(date)); }} className="min-h-9 border border-white/15 px-2 text-xs text-white/75 hover:text-white">Today</button>
                  </div>
                  <button type="button" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="press flex h-11 w-11 items-center justify-center text-white/60 hover:text-white"><PiCaretRight size={16} /></button>
                </div>
                <div className="mt-2 grid grid-cols-7 text-center text-xs font-semibold text-white/55" aria-hidden="true">{WEEKDAYS.map((name) => <span key={name} className="py-1.5">{name}</span>)}</div>
                <div className="grid grid-cols-7 gap-px bg-white/[0.06]">
                  {cells.map((date) => {
                    const list = dueOn(date).sort(byUrgency);
                    const inMonth = date.getMonth() === month.getMonth();
                    const isToday = sameDay(date, now);
                    const selected = Boolean(day && sameDay(date, day));
                    const late = list.some((todo) => todo.status === "open" && new Date(todo.dueAt!) < now);
                    return (
                      <button key={date.toISOString()} type="button" onClick={() => setDay(date)} aria-label={`${date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}, ${list.length} due${late ? ", some overdue" : ""}`} aria-pressed={selected} className={`flex min-h-12 min-w-0 flex-col items-center gap-1 p-1 text-left text-xs transition-colors sm:h-24 sm:items-stretch sm:p-1.5 ${selected ? "bg-[#82000d]/35" : "bg-[#251e1a] hover:bg-[#2c2420]"} ${inMonth ? "" : "text-white/35"}`}>
                        <span className={`flex h-6 w-6 shrink-0 items-center justify-center self-center rounded-full tabular-nums sm:self-start ${isToday ? "bg-[#cea8aa] font-bold text-[#1c1714]" : ""}`}>{date.getDate()}</span>
                        <span className="hidden min-w-0 flex-col gap-0.5 sm:flex" aria-hidden="true">
                          {list.slice(0, 2).map((todo) => {
                            const lateOne = todo.status === "open" && new Date(todo.dueAt!) < now;
                            return (
                              <span key={todo.id} className={`truncate px-1 py-px text-[11px] leading-4 ${todo.status === "done" ? "text-white/45 line-through" : lateOne ? "text-[#f0a08a]" : "text-white/90"}`} style={{ background: todo.status === "done" ? "transparent" : `${categoryOf(todo)?.color ?? ACCENT}33` }}>{todo.title}</span>
                            );
                          })}
                          {list.length > 2 && <span className="px-1 text-[11px] text-white/55">+{list.length - 2} more</span>}
                        </span>
                        {list.length > 0 && (
                          <span className="flex items-center gap-0.5 sm:hidden" aria-hidden="true">
                            {list.slice(0, 3).map((todo) => <span key={todo.id} className="h-1.5 w-1.5 rounded-full" style={{ background: todo.status === "done" ? "rgba(255,255,255,.25)" : todo.status === "open" && new Date(todo.dueAt!) < now ? ALERT : categoryOf(todo)?.color ?? ACCENT }} />)}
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
                  {day && <button type="button" onClick={() => { const at = new Date(day); at.setHours(17, 0, 0, 0); newDraft({ dueAt: toLocalInput(at) }); }} className="press inline-flex min-h-11 shrink-0 items-center gap-1.5 px-2 text-xs text-[#cea8aa]"><PiPlus size={13} /> Add</button>}
                </div>
                {day && (dayItems.length ? <ul className={`mt-2 divide-y divide-white/[0.06] ${PANEL}`}>{dayItems.map((todo) => (todo.parentId ? subRow(todo) : row(todo, true)))}</ul> : <p className="mt-2 text-sm text-white/55">Nothing due.</p>)}
              </section>
            </div>
          )}
          {layout !== "calendar" && visibleSections.length > 0 && <p className="mt-3 text-xs text-white/55">{activeView.hint}{term ? ` · matching “${search.trim()}”` : ""}</p>}
        </div>
      </div>

      <button type="button" onClick={() => newDraft()} aria-label="New to-do" className="press fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-[#82000d] text-[#faf8f4] shadow-[0_12px_30px_-6px_rgba(130,0,13,0.7)] lg:hidden">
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
      {data.canManage && <CategoriesSheet open={managing} onOpenChange={setManaging} categories={data.categories} templates={data.templates ?? []} onChanged={() => void load()} />}
    </div>
  );
}

function SectionHead({ label, count, tone, collapsed, onToggle, action }: { label: string; count: number; tone?: "alert" | "gold"; collapsed: boolean; onToggle: () => void; action?: { label: string; run: () => void } }) {
  return (
    <div className="mb-1.5 flex items-center justify-between gap-2">
      <button type="button" aria-expanded={!collapsed} onClick={onToggle} className={`inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold ${tone === "alert" ? "text-[#f0a08a]" : tone === "gold" ? "text-[#d8c07a]" : "text-white"}`}>
        <PiCaretDown size={13} aria-hidden="true" className={`transition-transform duration-150 ${collapsed ? "-rotate-90" : ""}`} />
        {label}
        <span className="font-normal text-white/55">{count}</span>
      </button>
      {action && !collapsed && <button type="button" onClick={action.run} className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-[#cea8aa] hover:underline"><PiCalendarCheck size={14} aria-hidden="true" /> {action.label}</button>}
    </div>
  );
}

/** Today's progress: finished today out of everything that was due today (including what is already done). */
function ProgressRing({ done, total }: { done: number; total: number }) {
  const ratio = total ? done / total : 0;
  const r = 20;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-14 w-14 shrink-0" role="img" aria-label={total ? `${done} of ${total} done today` : "Nothing due today"}>
      <svg viewBox="0 0 48 48" className="h-14 w-14 -rotate-90">
        <circle cx="24" cy="24" r={r} fill="none" stroke="#ffffff" strokeOpacity="0.1" strokeWidth="4" />
        <circle cx="24" cy="24" r={r} fill="none" stroke={ratio === 1 ? "#7fd0a0" : ACCENT} strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - ratio)} className="transition-[stroke-dashoffset] duration-700 motion-reduce:transition-none" />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xs font-semibold tabular-nums">{total ? `${Math.round(ratio * 100)}%` : <PiSun size={18} className="text-[#cea8aa]" />}</span>
    </div>
  );
}

/** Reschedule from the row: today, tomorrow, the weekend, next week, a date of choice, or no date. */
function DateMenu({ todo, now, onPick }: { todo: Todo; now: Date; onPick: (dueAt: string | null, label: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => !box.current?.contains(event.target as Node) && setOpen(false);
    const esc = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  const pick = (target: Parameters<typeof shiftTo>[0], label: string) => { setOpen(false); onPick(shiftTo(target, todo.dueAt, now), label); };
  const item = "flex min-h-11 w-full items-center gap-2.5 px-3 text-left transition-colors hover:bg-white/[0.06] lg:min-h-9";
  return (
    <div ref={box} className="relative">
      <button type="button" aria-label="Change due date" aria-expanded={open} aria-haspopup="menu" title="Reschedule" onClick={() => setOpen(!open)} className="flex h-10 w-10 items-center justify-center text-white/55 transition-colors hover:bg-white/[0.06] hover:text-white"><PiCalendarBlank size={16} /></button>
      {open && (
        <div role="menu" className="kpop-content absolute right-0 top-11 z-20 w-56 border border-white/12 bg-[#2c2420] py-1 text-sm shadow-[0_24px_60px_-12px_rgba(0,0,0,0.65)]" data-state="open">
          {([["today", "Today", PiSun], ["tomorrow", "Tomorrow", PiArrowRight], ["weekend", "This weekend", PiCalendarDots], ["nextweek", "Next week", PiColumns]] as const).map(([id, label, Icon]) => (
            <button key={id} type="button" role="menuitem" onClick={() => pick(id, `Moved to ${label.toLowerCase()}`)} className={item}>
              <Icon size={15} className="text-[#cea8aa]" aria-hidden="true" />{label}
              <span className="ml-auto text-xs text-white/55">{new Date(shiftTo(id, todo.dueAt, now)).toLocaleDateString("en-GB", { weekday: "short" })}</span>
            </button>
          ))}
          <label className={`${item} cursor-pointer`}>
            <PiCalendarBlank size={15} className="text-[#cea8aa]" aria-hidden="true" />Pick a date…
            <input
              type="date"
              className="sr-only [color-scheme:dark]"
              onClick={(event) => (event.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.()}
              onChange={(event) => {
                if (!event.target.value) return;
                const [y, m, d] = event.target.value.split("-").map(Number);
                const from = todo.dueAt ? new Date(todo.dueAt) : null;
                setOpen(false);
                onPick(new Date(y, m - 1, d, from?.getHours() ?? 17, from?.getMinutes() ?? 0).toISOString(), "Rescheduled");
              }}
            />
          </label>
          {todo.dueAt && <button type="button" role="menuitem" onClick={() => { setOpen(false); onPick(null, "Date removed"); }} className={`${item} border-t border-white/10 text-[#f0a08a]`}><PiX size={15} aria-hidden="true" />No date</button>}
        </div>
      )}
    </div>
  );
}

function BoardCard({ todo, now, category, people, subs, finishing, tick, onOpen }: { todo: Todo; now: Date; category?: TodoCategory; people: { email: string; name: string }[]; subs: Todo[]; finishing: boolean; tick: React.ReactNode; onOpen: () => void }) {
  const progress = checklistProgress(todo, category);
  const done = todo.status === "done";
  const overdue = !done && todo.dueAt && new Date(todo.dueAt) < now;
  return (
    <li className={`border bg-[#251e1a] p-3 transition-all duration-500 ${finishing ? "opacity-60" : ""} ${todo.priority === "high" && !done ? "border-white/10 border-l-2 border-l-[#f0a08a]" : "border-white/10"}`}>
      <div className="flex items-start gap-2">
        {tick}
        <button type="button" onClick={onOpen} className={`min-w-0 flex-1 text-left text-sm leading-snug ${done ? "text-white/45 line-through" : ""}`}>{todo.title}</button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-white/55">
        {todo.dueAt && <span className={overdue ? "font-medium text-[#f0a08a]" : ""}>{dueLabel(todo.dueAt, now)}</span>}
        {todo.kind && <span>{todo.kind}</span>}
        {progress.required > 0 && !todo.partial && <span className={progress.ready ? "text-[#cea8aa]" : ""}>{progress.done}/{progress.required} checklist</span>}
        {subs.length > 0 && <span>{subs.filter((item) => item.status === "done").length}/{subs.length} tasks</span>}
        {people.length > 0 && <span className="ml-auto"><AvatarStack label={`Assigned to ${people.map((person) => person.name).join(", ")}`} people={people} max={3} size={20} /></span>}
      </div>
      {todo.propertyTitle && <p className="mt-1.5 flex min-w-0 items-center gap-1 text-xs text-white/65"><PiBuildings size={12} aria-hidden="true" className="shrink-0" /><span className="truncate">{todo.propertyTitle}</span></p>}
    </li>
  );
}

function EmptyState({ view, searching, onAdd, onShow, counts }: { view: SmartView; searching: boolean; onAdd: () => void; onShow: (view: SmartView) => void; counts: Record<SmartView, number> }) {
  const copy: Record<SmartView, [string, string]> = {
    today: ["Nothing due today", counts.upcoming ? `${counts.upcoming} coming up. Enjoy the clear day, or get ahead.` : "Add what needs doing, and when."],
    upcoming: ["Nothing scheduled", "To-dos with a date from tomorrow appear here, day by day."],
    anytime: ["Everything has a date", "To-dos without a due date collect here."],
    all: ["All clear", "Nothing open. Add a to-do for the next property you find, and Pavani walks you through what the listing needs."],
    done: ["Nothing finished yet", "To-dos you complete appear here for 30 days."],
  };
  const [title, body] = searching ? ["No matches", "Try another word, or clear the search."] : copy[view];
  return (
    <div className="border border-dashed border-white/15 px-6 py-14 text-center">
      <PiCheckCircle size={34} aria-hidden="true" className="mx-auto text-[#cea8aa]" />
      <h2 className="mt-3 font-serif text-2xl">{title}</h2>
      <p className="mx-auto mt-1 max-w-sm text-sm text-white/60">{body}</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {!searching && view !== "done" && <button type="button" onClick={onAdd} className={PRIMARY}><PiPlus size={14} aria-hidden="true" /> Add a to-do</button>}
        {view === "today" && counts.upcoming > 0 && <button type="button" onClick={() => onShow("upcoming")} className="press inline-flex min-h-11 items-center border border-white/20 px-4 text-xs text-white/80 hover:border-white/40">See upcoming</button>}
      </div>
    </div>
  );
}

/**
 * The always-there add box. Type and press Enter; what it understood shows as chips underneath before saving.
 * "More details" opens the full form with everything already filled in.
 */
function QuickAdd({ inputRef, data, now, defaults, onAdded, onMore }: { inputRef: React.RefObject<HTMLInputElement | null>; data: TasksData; now: Date; defaults: { categoryId: string | null; dueToday: boolean }; onAdded: () => void; onMore: (draft: Draft) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);
  const parsed = useMemo(() => parseQuickAdd(text, data.people, data.categories, now), [text, data.people, data.categories, now]);
  const categoryId = parsed.categoryId ?? defaults.categoryId;
  const category = data.categories.find((item) => item.id === categoryId);
  // In Today, a to-do typed without a date is for today.
  const dueAt = parsed.dueAt ?? (defaults.dueToday ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.min(23, Math.max(17, now.getHours() + 1)), 0) : null);
  const needsForm = Boolean(category?.kinds.length);

  const draft = (): Draft =>
    draftFrom({ title: parsed.title, priority: parsed.priority, tags: parsed.tags, categoryId, dueAt: dueAt?.toISOString() ?? null, assignees: parsed.assignees.map((item) => item.email) });

  async function submit() {
    if (!parsed.title || busy) return;
    // A category with kinds (Off-Plan, Ready…) asks which one, so it opens the full form.
    if (needsForm) {
      onMore(draft());
      setText("");
      return;
    }
    setBusy(true);
    try {
      await api({ op: "save", title: parsed.title, notes: "", categoryId, kind: null, priority: parsed.priority, dueAt: dueAt?.toISOString() ?? null, tags: parsed.tags, assignees: parsed.assignees.map((item) => item.email) });
      toast.success(`Added: ${parsed.title}`);
      setText("");
      onAdded();
    } catch (error) {
      toast.error(errorText(error, "That could not be added."));
    } finally {
      setBusy(false);
    }
  }

  const chip = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs";
  const example = (value: string) => <b className="font-medium text-white/80">{value}</b>;
  return (
    <div className={`border bg-[#251e1a] transition-[border-color,box-shadow] ${focused ? "border-[#a8323c] shadow-[0_8px_24px_-14px_rgba(130,0,13,0.8)]" : "border-white/15"}`}>
      <div className="flex items-center gap-2 px-3">
        <PiPlus size={18} className="shrink-0 text-[#cea8aa]" aria-hidden="true" />
        <input
          ref={inputRef}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); void submit(); }
            if (event.key === "Escape") { setText(""); event.currentTarget.blur(); }
          }}
          placeholder="Add a to-do, e.g. “Call the developer tomorrow 3pm !high”"
          aria-label="Add a to-do"
          enterKeyHint="done"
          disabled={busy}
          className="focus-inside min-h-12 w-full min-w-0 bg-transparent text-[15px] outline-none placeholder:text-white/45"
        />
        {text.trim() && (
          <>
            <button type="button" onClick={() => { onMore(draft()); setText(""); }} className="hidden min-h-9 shrink-0 text-xs text-white/70 underline-offset-4 hover:underline sm:block">More details</button>
            <button type="button" disabled={busy || !parsed.title} onClick={() => void submit()} className="press inline-flex min-h-9 shrink-0 items-center gap-1 border border-[#a8323c] bg-[#82000d] px-3 text-xs font-semibold text-[#faf8f4] disabled:opacity-50">{needsForm ? "Next" : busy ? "Adding…" : "Add"}</button>
          </>
        )}
      </div>
      {(text.trim() || focused) && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.08] px-3 py-2" aria-live="polite">
          {text.trim() ? (
            <>
              {dueAt && <span className={`${chip} border-[#cea8aa]/35 bg-[#cea8aa]/10 text-[#ecd6d7]`}><PiCalendarBlank size={12} aria-hidden="true" />{parsed.dueText ?? `Today, ${dueAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`}</span>}
              {parsed.priority === "high" && <span className={`${chip} border-[#f0a08a]/40 bg-[#f0a08a]/10 text-[#f6c3b5]`}><PiFlagFill size={12} aria-hidden="true" />High priority</span>}
              {parsed.priority === "low" && <span className={`${chip} border-white/15 text-white/70`}>Low priority</span>}
              {parsed.assignees.map((person) => <span key={person.email} className={`${chip} border-[#8fb3e0]/35 bg-[#8fb3e0]/10 text-[#c9dcf2]`}><PiUser size={12} aria-hidden="true" />{person.name}</span>)}
              {parsed.tags.map((tag) => <span key={tag} className={`${chip} border-[#d8c07a]/35 text-[#e8d6a8]`}>#{tag}</span>)}
              {category && <span className={`${chip} border-white/15 text-white/85`}><span className="h-2 w-2 rounded-full" style={{ background: category.color }} />{category.name}{needsForm ? " · asks for the kind next" : ""}</span>}
              {!dueAt && !parsed.assignees.length && !parsed.tags.length && parsed.priority === "normal" && !category && <span className="text-xs text-white/55">Press Enter to add</span>}
            </>
          ) : (
            <span className="text-xs text-white/55">Dates like {example("tomorrow 3pm")} or {example("friday")}, {example("@name")} to assign, {example("#tag")}, {example("!high")}, {example("/category")}</span>
          )}
        </div>
      )}
    </div>
  );
}
