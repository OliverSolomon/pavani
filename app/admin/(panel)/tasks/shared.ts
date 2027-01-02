import type { PersonOption } from "@/components/admin/Pickers";
import type { Todo, TodoCategory } from "@/lib/todoShared";
import type { TodoTemplate } from "@/lib/todoTemplates";

export * from "@/lib/todoShared";

export interface TasksData {
  todos: Todo[];
  categories: TodoCategory[];
  people: PersonOption[];
  me: string;
  canManage: boolean;
  seesAll: boolean;
  /** Has the "content" permission: listings open in the in-admin Content editor rather than Studio. */
  contentEditor: boolean;
  /** Starter set-ups offered in the categories sheet (admins). */
  templates?: TodoTemplate[];
}

export async function api<T = Record<string, unknown>>(body: object): Promise<T> {
  const response = await fetch("/api/admin/todos", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "That did not work.");
  return data as T;
}

export const errorText = (error: unknown, fallback = "That did not work.") => (error instanceof Error ? error.message : fallback);

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

export type Bucket = "overdue" | "today" | "week" | "later" | "none" | "done";

export function bucketOf(todo: Todo, now: Date): Bucket {
  if (todo.status === "done") return "done";
  if (!todo.dueAt) return "none";
  const due = new Date(todo.dueAt);
  if (due.getTime() < now.getTime()) return "overdue";
  const today = startOfDay(now).getTime();
  if (startOfDay(due).getTime() === today) return "today";
  if (due.getTime() < today + 7 * 86_400_000) return "week";
  return "later";
}

export function dueLabel(iso: string | null, now: Date) {
  if (!iso) return null;
  const due = new Date(iso);
  const days = Math.round((startOfDay(due).getTime() - startOfDay(now).getTime()) / 86_400_000);
  const time = due.getHours() || due.getMinutes() ? due.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "";
  const day =
    days === 0 ? "Today"
    : days === 1 ? "Tomorrow"
    : days === -1 ? "Yesterday"
    : days > 1 && days < 7 ? due.toLocaleDateString("en-GB", { weekday: "short" })
    : due.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return time ? `${day} ${time}` : day;
}

export const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** A Date as the value of a datetime-local input, in the browser's time zone. */
export const toLocalInput = (date: Date | string | null) => {
  if (!date) return "";
  const value = new Date(date);
  return new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

/** Pavani workspace tokens: crimson on warm charcoal, matching Shared and Leads. */
export const PANEL = "border border-white/10 bg-[#251e1a]";
export const FIELD = "min-h-11 w-full min-w-0 border border-white/15 bg-transparent px-3 text-base outline-none placeholder:text-white/30 focus:border-[#a8323c] sm:text-sm";
export const LABEL = "mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-white/50";
export const HEADING = "text-[10px] font-bold uppercase tracking-[0.16em] text-white/45";
export const PRIMARY = "press inline-flex min-h-11 items-center justify-center gap-2 border border-[#a8323c] bg-[#82000d] px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-white transition-colors hover:bg-[#9a0a18] disabled:opacity-40";
export const SECONDARY = "press inline-flex min-h-11 items-center justify-center gap-2 border border-white/20 px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-white/80 transition-colors hover:border-white/40 disabled:opacity-40";
export const CHIP = "press inline-flex min-h-10 shrink-0 items-center gap-1.5 border px-3 text-xs transition-colors";
export const ACCENT = "#cea8aa";
export const DANGER = "#f0a08a";
