import { randomUUID } from "node:crypto";
import { adminFromRequest, audit } from "@/lib/auth/admin";
import { CmsError, getDocument } from "@/lib/cms/server";
import { CMS_TYPES, HIDDEN_TYPES, SINGLETONS, type CmsField } from "@/lib/cms/types";
import { LIST_DEFAULTS } from "@/lib/pageDefaults";
import { sanityWriter } from "@/lib/sanityAdmin";

/**
 * Saves one piece of text edited directly on the website (components/SiteEditor.tsx). Only plain text fields
 * (string and text, including lists of them and text inside list items) can be changed this way; rich article text,
 * photos, links and option lists open in the workspace.
 *
 * Pavani's Content permission has no levels, so the change goes live at once. It is written as a patch to the
 * published document, never by publishing the whole document: someone's unsaved workspace draft of the same page is
 * left unpublished (and gets the same change, so it does not undo this edit when it is published later).
 */
// Dotted paths, with numbers for items in lists: "heroTitle", "coreValues.2.body", "storyParagraphs.0".
const PATH_RE = /^[A-Za-z][A-Za-z0-9]*(\.([A-Za-z][A-Za-z0-9]*|\d{1,3})){0,4}$/;
const TEXT = new Set(["string", "text"]);

type Doc = Record<string, unknown>;

/** The field at a path, or null. A list of plain text answers for its items. */
function fieldAt(fields: CmsField[], path: string[]): CmsField | null {
  const [head, ...rest] = path;
  const field = fields.find((item) => item.name === head);
  if (!field) return null;
  if (!rest.length) return field;
  if (field.type === "object") return fieldAt(field.fields ?? [], rest);
  if (field.type === "array" && /^\d+$/.test(rest[0])) {
    const members = field.of ?? [];
    if (rest.length === 1) {
      const plain = members.length === 1 && TEXT.has(members[0].type) && !members[0].fields?.length ? members[0] : null;
      return plain ? { ...plain, title: field.title } : null;
    }
    const member = members.find((item) => item.type === "object" || item.fields?.length);
    return member ? fieldAt(member.fields ?? [], rest.slice(1)) : null;
  }
  return null;
}

/** The value at a path, following list indexes. */
function getPath(target: unknown, path: string[]): unknown {
  let node = target;
  for (const key of path) {
    if (node === null || typeof node !== "object") return undefined;
    node = Array.isArray(node) ? node[Number(key)] : (node as Doc)[key];
  }
  return node;
}

/** Sets a value along the path, copying each level. Returns null when a list item on the way does not exist. */
function setPath(target: Doc, path: string[], value: string): Doc | null {
  const copy: Doc = { ...target };
  let node: Doc | unknown[] = copy;
  for (let index = 0; index < path.length; index++) {
    const key = path[index];
    const last = index === path.length - 1;
    if (Array.isArray(node)) {
      const i = Number(key);
      if (!(i in node)) return null;
      if (last) node[i] = value;
      else {
        node[i] = { ...(node[i] as Doc) };
        node = node[i] as Doc;
      }
      continue;
    }
    const record = node as Doc;
    if (last) {
      record[key] = value;
      continue;
    }
    const next = record[key];
    if (Array.isArray(next)) record[key] = [...next];
    else if (/^\d+$/.test(path[index + 1] ?? "")) return null;
    else record[key] = { ...((next as Doc) ?? {}) };
    node = record[key] as Doc | unknown[];
  }
  return copy;
}

/** "coreValues.2.body" → "coreValues[2].body", the path syntax Sanity patches use. */
const patchPath = (path: string[]) => path.map((key, index) => (/^\d+$/.test(key) ? `[${key}]` : `${index ? "." : ""}${key}`)).join("");

/**
 * A page list that was never saved shows its built-in copy (lib/pageDefaults.ts). Before the first edit it is seeded
 * from those defaults, text only, so the item being edited exists and the others stay as visitors saw them.
 */
function seedList(type: string, field: CmsField): unknown[] | undefined {
  const defaults = LIST_DEFAULTS[type]?.[field.name];
  if (!defaults || field.type !== "array") return undefined;
  const member = (field.of ?? [])[0];
  if (!member) return undefined;
  if (TEXT.has(member.type) && !member.fields?.length) return defaults.filter((item): item is string => typeof item === "string");
  const textFields = (member.fields ?? []).filter((item) => TEXT.has(item.type) && !item.list);
  return defaults.map((item) => ({
    _key: randomUUID().replace(/-/g, "").slice(0, 12),
    ...(member.name && member.name !== "object" ? { _type: member.name } : {}),
    ...Object.fromEntries(textFields.filter((f) => typeof (item as Doc)?.[f.name] === "string").map((f) => [f.name, (item as Doc)[f.name]])),
  }));
}

/** The patch that puts `value` at `path` in this document, seeding a never-saved page list first. Null if it cannot. */
function changeFor(type: string, doc: Doc, path: string[], topField: CmsField, value: string): { set: Doc; previous: unknown } | null {
  const top = path[0];
  const list = doc[top];
  if (topField.type === "array" && path.length > 1 && (!Array.isArray(list) || list.length === 0)) {
    const seeded = seedList(type, topField);
    if (!seeded) return null;
    const working = { ...doc, [top]: seeded };
    const next = setPath(working, path, value);
    return next ? { set: { [top]: next[top] }, previous: getPath(working, path) } : null;
  }
  if (!setPath(doc, path, value)) return null;
  return { set: { [patchPath(path)]: value }, previous: getPath(doc, path) };
}

export async function POST(request: Request) {
  const staff = await adminFromRequest(request, "content");
  if (!staff) return Response.json({ error: "Editing the website needs the Content permission." }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { type?: string; id?: string; path?: string; value?: unknown };
  const { type = "", id = "", path = "" } = body;
  const schema = CMS_TYPES[type];
  if (!schema || HIDDEN_TYPES.has(type) || !PATH_RE.test(path) || typeof body.value !== "string") {
    return Response.json({ error: "That text cannot be edited here." }, { status: 400 });
  }
  const parts = path.split(".");
  const field = fieldAt(schema.fields, parts);
  const topField = schema.fields.find((item) => item.name === parts[0]);
  if (!field || !topField || !TEXT.has(field.type) || field.list || field.hidden) {
    return Response.json({ error: "Only plain text can be edited on the page. Open it in the workspace for this one." }, { status: 400 });
  }
  const value = body.value
    .replace(/ /g, " ")
    .replace(field.type === "string" ? /\s+/g : /[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (field.required && !value) return Response.json({ error: `${field.title} cannot be empty.` }, { status: 400 });
  const max = field.max ?? field.maxLength;
  if (max && value.length > max) return Response.json({ error: `${field.title} is limited to ${max} characters.` }, { status: 400 });

  try {
    const singleton = SINGLETONS.has(type);
    const docId = singleton ? type : id;
    const { published, draft } = await getDocument(type, docId);
    if (!published && !singleton) return Response.json({ error: "This is not published yet. Open it in the workspace to edit it." }, { status: 409 });

    const live = changeFor(type, (published as Doc | null) ?? {}, parts, topField, value);
    if (!live) return Response.json({ error: "This item is not saved in the workspace yet. Open the page there once, then edit here." }, { status: 409 });

    const client = sanityWriter();
    let transaction = client.transaction();
    if (published) transaction = transaction.patch(docId, (patch) => patch.ifRevisionId(published._rev!).set(live.set));
    else transaction = transaction.createIfNotExists({ _id: docId, _type: type }).patch(docId, (patch) => patch.set(live.set));
    // Keep an open draft in step, so publishing it later does not put the old text back.
    const inDraft = draft ? changeFor(type, draft as Doc, parts, topField, value) : null;
    if (draft && inDraft) transaction = transaction.patch(draft._id, (patch) => patch.ifRevisionId(draft._rev!).set(inDraft.set));
    await transaction.commit();

    await audit(staff.email, "content.inline_publish", `${type}:${docId}`, { path });
    const previous = typeof live.previous === "string" ? live.previous : null;
    return Response.json({ ok: true, published: true, value, previous });
  } catch (error) {
    if (error instanceof CmsError) return Response.json({ error: error.message }, { status: error.status });
    const status = (error as { statusCode?: number })?.statusCode;
    if (status === 409) return Response.json({ error: "Someone changed this page a moment ago. Reload it and try again." }, { status: 409 });
    console.error("Inline edit failed:", error);
    return Response.json({ error: "The change could not be saved." }, { status: 500 });
  }
}
