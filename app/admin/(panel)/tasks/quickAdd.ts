import type { TodoCategory } from "@/lib/todoShared";

/**
 * Reads a one-line to-do the way people type them:
 *   "Call the developer tomorrow 3pm @faith #karen !high /new"
 * - When: today, tonight, tomorrow, a weekday ("fri", "next mon"), "next week", "in 3 days", "12/1", "12 jan",
 *   with an optional time ("3pm", "15:30", "at 10"). A day with no time means 5 pm, the end of the working day.
 * - @name assigns someone, #word adds a tag, !high or !! flags it, !low lowers it, /name picks a category.
 * Whatever is left is the title.
 */

export type Parsed = {
  title: string;
  dueAt: Date | null;
  dueText: string | null;
  priority: "low" | "normal" | "high";
  tags: string[];
  assignees: { email: string; name: string }[];
  categoryId: string | null;
  categoryName: string | null;
};

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DEFAULT_HOUR = 17;

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

function dayFromWord(word: string) {
  const w = word.toLowerCase();
  return DAYS.findIndex((day) => day === w || (w.length >= 3 && day.startsWith(w)));
}

export function parseQuickAdd(input: string, people: { email: string; name: string }[], categories: TodoCategory[], now = new Date()): Parsed {
  let text = ` ${input.replace(/\s+/g, " ")} `;
  const take = (pattern: RegExp) => {
    const match = text.match(pattern);
    if (match) text = text.replace(match[0], " ");
    return match;
  };

  // Priority
  let priority: Parsed["priority"] = "normal";
  if (take(/\s(!high|!!|!1|!urgent)(?=\s)/i)) priority = "high";
  else if (take(/\s(!low|!3)(?=\s)/i)) priority = "low";

  // Tags
  const tags: string[] = [];
  for (let match = take(/\s#([\p{L}\p{N}_-]{1,30})(?=\s)/u); match; match = take(/\s#([\p{L}\p{N}_-]{1,30})(?=\s)/u)) tags.push(match[1].toLowerCase());

  // People
  const assignees: Parsed["assignees"] = [];
  const unknown: string[] = [];
  for (let match = take(/\s@([\p{L}\p{N}._-]{2,40})(?=\s)/u); match; match = take(/\s@([\p{L}\p{N}._-]{2,40})(?=\s)/u)) {
    const handle = match[1].toLowerCase();
    const person = people.find((p) => p.email.toLowerCase().split("@")[0] === handle) ?? people.find((p) => p.name.toLowerCase().split(/\s+/).some((part) => part.startsWith(handle)));
    if (person) {
      if (!assignees.some((item) => item.email === person.email)) assignees.push({ email: person.email, name: person.name });
    } else unknown.push(`@${match[1]}`);
  }
  // A handle that matches nobody (an email address, a typo) stays in the title, where it was written.
  if (unknown.length) text = `${text}${unknown.join(" ")} `;

  // Category
  let categoryId: string | null = null;
  let categoryName: string | null = null;
  const cat = take(/\s\/([\p{L}\p{N}-]{2,30})(?=\s)/u);
  if (cat) {
    const wanted = cat[1].toLowerCase();
    const hits = categories.filter((item) => item.name.toLowerCase().replace(/\s+/g, "-").startsWith(wanted) || item.name.toLowerCase().split(/\s+/).some((part) => part.startsWith(wanted)));
    if (hits.length === 1) {
      categoryId = hits[0].id;
      categoryName = hits[0].name;
    } else text = `${text}/${cat[1]} `;
  }

  // Time of day
  let hour: number | null = null;
  let minute = 0;
  const time = take(/\s(?:at\s)?(\d{1,2})(?::(\d{2}))?\s?(am|pm)(?=\s)/i) ?? take(/\s(?:at\s)?([01]?\d|2[0-3]):([0-5]\d)(?=\s)/) ?? take(/\sat\s(\d{1,2})(?=\s)/i);
  if (time) {
    hour = Number(time[1]) % 24;
    minute = Number(time[2] ?? 0);
    const meridiem = time[3]?.toLowerCase();
    if (meridiem === "pm" && hour < 12) hour += 12;
    if (meridiem === "am" && hour === 12) hour = 0;
    // "at 3" in working hours means the afternoon.
    if (!meridiem && !time[2] && hour >= 1 && hour <= 7) hour += 12;
  }

  // Day
  let day: Date | null = null;
  const today = startOfDay(now);
  let match: RegExpMatchArray | null;
  if ((match = take(/\s(tonight)(?=\s)/i))) {
    day = today;
    if (hour === null) hour = 19;
  } else if (take(/\s(today|tdy)(?=\s)/i)) day = today;
  else if (take(/\s(tomorrow|tmr|tmrw)(?=\s)/i)) day = addDays(today, 1);
  else if (take(/\s(next week)(?=\s)/i)) day = addDays(today, ((8 - today.getDay()) % 7) || 7);
  else if ((match = take(/\sin (\d{1,3}) (day|days|week|weeks)(?=\s)/i))) day = addDays(today, Number(match[1]) * (match[2].startsWith("week") ? 7 : 1));
  else if ((match = text.match(/\s(next |on |by )?(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?=\s)/i)) && (match[1] || match[2].length > 4)) {
    // Short forms ("sat", "sun") only count after "on", "by" or "next", so titles like "sun room" stay intact.
    text = text.replace(match[0], " ");
    const index = dayFromWord(match[2]);
    if (index >= 0) {
      if (match[1]?.trim().toLowerCase() === "next") {
        // "next friday": that day in next week (weeks start on Monday).
        const nextMonday = addDays(today, ((8 - today.getDay()) % 7) || 7);
        day = addDays(nextMonday, (index + 6) % 7);
      } else {
        const diff = (index - today.getDay() + 7) % 7 || 7;
        day = addDays(today, diff);
      }
    }
  } else if ((match = take(/\s(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=\s)/))) {
    const year = match[3] ? Number(match[3].length === 2 ? `20${match[3]}` : match[3]) : today.getFullYear();
    const candidate = new Date(year, Number(match[2]) - 1, Number(match[1]));
    day = !match[3] && candidate < today ? new Date(year + 1, candidate.getMonth(), candidate.getDate()) : candidate;
  } else if ((match = take(/\s(\d{1,2}) (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?=\s)/i) ?? take(/\s(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d{1,2})(?=\s)/i))) {
    const [a, b] = [match[1], match[2]];
    const monthWord = /\d/.test(a) ? b : a;
    const date = Number(/\d/.test(a) ? a : b);
    const month = MONTHS.indexOf(monthWord.slice(0, 3).toLowerCase());
    const candidate = new Date(today.getFullYear(), month, date);
    day = candidate < today ? new Date(today.getFullYear() + 1, month, date) : candidate;
  }

  let dueAt: Date | null = null;
  if (day || hour !== null) {
    const base = day ?? today;
    dueAt = new Date(base.getFullYear(), base.getMonth(), base.getDate(), hour ?? DEFAULT_HOUR, hour === null ? 0 : minute);
    // A time alone that has already passed today means tomorrow.
    if (!day && dueAt < now) dueAt = addDays(dueAt, 1);
    dueAt = new Date(dueAt.getFullYear(), dueAt.getMonth(), dueAt.getDate(), hour ?? DEFAULT_HOUR, hour === null ? 0 : minute);
  }

  const title = text.replace(/\s+/g, " ").trim();
  return { title, dueAt, dueText: dueAt ? describeDue(dueAt, now) : null, priority, tags, assignees, categoryId, categoryName };
}

export function describeDue(due: Date, now: Date) {
  const days = Math.round((startOfDay(due).getTime() - startOfDay(now).getTime()) / 86_400_000);
  const time = due.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const label = days === 0 ? "Today" : days === 1 ? "Tomorrow" : days > 1 && days < 7 ? due.toLocaleDateString("en-GB", { weekday: "long" }) : due.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  return `${label}, ${time}`;
}

/** Quick reschedule targets, at the to-do's current time of day (or 5 pm). */
export function shiftTo(target: "today" | "tomorrow" | "weekend" | "nextweek", current: string | null, now = new Date()) {
  const from = current ? new Date(current) : null;
  const hours = from ? from.getHours() : DEFAULT_HOUR;
  const minutes = from ? from.getMinutes() : 0;
  const today = startOfDay(now);
  const day =
    target === "today" ? today
    : target === "tomorrow" ? addDays(today, 1)
    : target === "weekend" ? addDays(today, ((6 - today.getDay() + 7) % 7) || 7)
    : addDays(today, ((8 - today.getDay()) % 7) || 7);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes).toISOString();
}
