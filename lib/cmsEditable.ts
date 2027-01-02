/**
 * Marks text on the public website with the Studio field it comes from, so staff who are signed in can click it and
 * change it in place (components/SiteEditor.tsx). Visitors never see a difference: it is only a data attribute.
 * Only plain text fields qualify; the server checks the field type again before saving (app/api/admin/inline).
 *
 * `path` is the field inside the document, dotted, with numbers for list items: "heroTitle", "coreValues.2.body",
 * "storyParagraphs.0". Singletons (pages and settings) use their type as the id, as Studio does.
 */
export type CmsRef = { type: string; id?: string | null };

export function editable(ref: CmsRef | null | undefined, path: string | null | undefined) {
  if (!ref || !path) return {};
  const id = (ref.id ?? ref.type).replace(/^drafts\./, "");
  return { "data-cms": `${ref.type}|${id}|${path}` } as Record<string, string>;
}

/** Tells the signed-in bar which workspace page edits the whole document (photos, lists, rich text). */
export function cmsPage(ref: CmsRef | null | undefined) {
  if (!ref) return {};
  const id = (ref.id ?? ref.type).replace(/^drafts\./, "");
  return { "data-cms-page": `${ref.type}|${id}` } as Record<string, string>;
}

/** Set in a browser that has opened the workspace, so only there does the public site ask who is signed in. */
export const STAFF_FLAG = "pavani-staff";
