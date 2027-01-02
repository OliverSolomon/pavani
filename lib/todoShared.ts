/**
 * To-do types and pure helpers shared by the server (lib/todos.ts) and the Tasks screens.
 * No database or server imports here, so client components can use it.
 */

export type ChecklistType = "check" | "text" | "number" | "photos" | "link" | "date";

export interface ChecklistItem {
  id: string;
  label: string;
  type: ChecklistType;
  required: boolean;
  /** Only for these kinds (for example "Off-Plan"); empty means every kind. */
  kinds?: string[];
  /** For photos: how many are needed. */
  min?: number;
}

export interface TodoCategory {
  id: string;
  name: string;
  color: string;
  icon: string;
  kinds: string[];
  checklist: ChecklistItem[];
  publishHint: boolean;
  sort: number;
}

export type CategoryDraft = Omit<TodoCategory, "id" | "sort"> & { id?: string };

export interface Todo {
  id: string;
  parentId: string | null;
  title: string;
  notes: string;
  categoryId: string | null;
  kind: string | null;
  status: "open" | "done";
  priority: "low" | "normal" | "high";
  dueAt: string | null;
  tags: string[];
  propertyId: string | null;
  propertyTitle: string | null;
  dealRef: string | null;
  checklist: Record<string, unknown>;
  /** The category's checklist as it was when this to-do was made (or moved to the category). Null: read the category. */
  checklistDef: ChecklistItem[] | null;
  /** The category's "offer to put it on the website" setting at the same moment. */
  publishHint: boolean | null;
  createdBy: string;
  completedBy: string | null;
  completedAt: string | null;
  createdAt: string;
  assignees: string[];
  /** True when this person sees the to-do only because one of its sub-tasks is theirs. */
  partial: boolean;
}

/** The kinds of "New property": Pavani's Studio project status (property.status). */
export const PROPERTY_STATUSES = ["Off-Plan", "On-Going", "Ready"] as const;

/**
 * Two starting categories offered on first use; the person reviews and saves them before adding to-dos.
 * "New property" mirrors the fields of a Pavani listing in Studio (sanity/schemaTypes/property.ts):
 * every listing has a price and a project status, and there is no buy/rent/stay split.
 */
export const SUGGESTED_CATEGORIES: CategoryDraft[] = [
  {
    name: "New property",
    color: "#a8323c",
    icon: "buildings",
    kinds: [...PROPERTY_STATUSES],
    publishHint: true,
    checklist: [
      { id: "contact", label: "Developer or owner name and phone", type: "text", required: true },
      { id: "location", label: "Google Maps link to the site", type: "link", required: true },
      { id: "type", label: "Property type (apartment, villa, land…)", type: "text", required: true },
      { id: "price", label: "Asking price (KSh or USD)", type: "number", required: true },
      { id: "details", label: "Bedrooms and bathrooms summary", type: "text", required: true },
      { id: "size", label: "Size (sq ft or acres)", type: "text", required: true },
      { id: "photos", label: "Photos of the property", type: "photos", required: true, min: 8, kinds: ["On-Going", "Ready"] },
      { id: "renders", label: "Renders or floor plans received", type: "check", required: true, kinds: ["Off-Plan"] },
      { id: "handover", label: "Handover date", type: "date", required: true, kinds: ["Off-Plan", "On-Going"] },
      { id: "documents", label: "Verification documents collected", type: "check", required: true },
      { id: "amenities", label: "Amenities listed", type: "check", required: true },
      { id: "description", label: "Short and in-depth description written", type: "check", required: true },
      { id: "video", label: "YouTube video tour", type: "link", required: false },
    ],
  },
  {
    name: "Client follow-up",
    color: "#d8c07a",
    icon: "handshake",
    kinds: ["Buyer", "Investor", "Off-plan buyer"],
    publishHint: false,
    checklist: [
      { id: "client", label: "Client name and phone", type: "text", required: true },
      { id: "budget", label: "Budget", type: "number", required: true },
      { id: "areas", label: "Preferred districts", type: "text", required: false },
      { id: "viewing", label: "Viewing or site visit date", type: "date", required: true },
      { id: "feedback", label: "Feedback after the viewing recorded", type: "check", required: true },
    ],
  },
];

/**
 * The checklist set-up a to-do follows: the copy it took from its category when it was made, or the category's
 * current one for to-dos with no copy. Editing a category never changes existing to-dos.
 */
export const templateOf = (todo: Partial<Pick<Todo, "checklistDef" | "publishHint">> | undefined, category: Pick<TodoCategory, "checklist" | "publishHint"> | undefined) => ({
  checklist: todo?.checklistDef ?? category?.checklist ?? [],
  publishHint: todo?.publishHint ?? category?.publishHint ?? false,
});

/** True when the category's checklist (or website setting) has changed since this to-do took its copy. */
export const templateChanged = (todo: Pick<Todo, "checklistDef" | "publishHint">, category: Pick<TodoCategory, "checklist" | "publishHint"> | undefined) =>
  Boolean(category && todo.checklistDef && (JSON.stringify(todo.checklistDef) !== JSON.stringify(category.checklist) || (todo.publishHint ?? false) !== category.publishHint));

export function checklistFor(source: { checklist: ChecklistItem[] } | undefined, kind: string | null) {
  return (source?.checklist ?? []).filter((item) => !item.kinds?.length || (kind !== null && item.kinds.includes(kind)));
}

export function itemDone(item: ChecklistItem, value: unknown) {
  if (item.type === "check") return value === true;
  if (item.type === "photos") return Number(value) >= (item.min ?? 1);
  if (item.type === "number") return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
  return typeof value === "string" && value.trim().length > 0;
}

export function checklistProgress(todo: Pick<Todo, "kind" | "checklist"> & Partial<Pick<Todo, "checklistDef" | "publishHint">>, category: Pick<TodoCategory, "checklist" | "publishHint"> | undefined) {
  const items = checklistFor(templateOf(todo, category), todo.kind);
  const required = items.filter((item) => item.required);
  const done = required.filter((item) => itemDone(item, todo.checklist[item.id])).length;
  return { items, required: required.length, done, ready: required.length > 0 && done === required.length };
}

/**
 * Where "Create listing" / "Open listing" goes: the linked property, or a new one. Staff with the
 * "content" permission use the in-admin Content editor; everyone else gets Sanity Studio.
 */
export function listingHref(propertyId: string | null, contentEditor: boolean) {
  const id = propertyId ? encodeURIComponent(propertyId.replace(/^drafts\./, "")) : null;
  if (contentEditor) return `/admin/content/property/${id ?? "new"}`;
  return id ? `/studio/intent/edit/id=${id};type=property` : "/studio/intent/create/type=property";
}
