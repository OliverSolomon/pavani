import schemaJson from "./schema.json";

export interface CmsField {
  name: string;
  title: string;
  type: string;
  description?: string;
  required?: boolean;
  max?: number;
  hidden?: boolean;
  showFor?: string[];
  /** Shown only when a sibling field has one of these values, for example a video type. */
  showWhen?: { field: string; values: string[] };
  initialValue?: unknown;
  rows?: number;
  list?: { title: string; value: string; group?: string }[];
  layout?: string;
  source?: string;
  maxLength?: number;
  to?: string[];
  fields?: CmsField[];
  of?: CmsField[];
  styles?: { title: string; value: string }[];
}

export interface CmsDocumentType {
  name: string;
  title: string;
  fields: CmsField[];
}

export const CMS_TYPES = (schemaJson as unknown as { documents: Record<string, CmsDocumentType> }).documents;

/** Page-level documents with exactly one copy, as in Studio. */
export const SINGLETONS = new Set([
  "heroSection", "propertiesSection", "aboutPage", "contactPage", "insightsPage",
  "generalSettings", "brandSettings", "contactSettings", "socialSettings",
]);

/**
 * Home sections Studio no longer shows (the site stopped rendering them) stay
 * out of the editor too, so the two menus match.
 */
export const HIDDEN_TYPES = new Set(["secondarySection", "experienceSection", "spotlightSection", "closingSection"]);

export interface CmsNode {
  id: string;
  label: string;
  type?: string;
  /** Unused on Pavani (properties have no buy/sell/stay type); kept so the menu code matches KAARA's. */
  listing?: string;
  href?: string;
  children?: (CmsNode | "divider")[];
}

const page = (label: string, type: string): CmsNode => ({ id: type, label, type, href: `/admin/content/${type}/${type}` });
const list = (id: string, label: string, type: string): CmsNode => ({ id, label, type, href: `/admin/content/${type}` });

/** Word for word the Studio menu (sanity/structure.ts), so an editor who knows one knows the other. */
export const CMS_STRUCTURE: (CmsNode | "divider")[] = [
  {
    id: "pages",
    label: "Pages",
    children: [
      {
        id: "home",
        label: "Home Page",
        children: [page("1 · Hero Video (background)", "heroSection"), page("2 · Featured Properties", "propertiesSection")],
      },
      page("About Page", "aboutPage"),
      page("Contact Page", "contactPage"),
      page("Insights Page", "insightsPage"),
    ],
  },
  list("insights", "Insights / Journal", "post"),
  "divider",
  list("properties", "Properties", "property"),
  {
    id: "neighbourhoods",
    label: "Neighbourhoods",
    children: [list("districts", "Districts", "district"), list("streets", "Streets", "street"), list("counties", "Counties", "county")],
  },
  list("testimonials", "Testimonials", "testimonial"),
  list("events", "Events", "event"),
  list("comments", "Article Comments", "comment"),
  "divider",
  {
    id: "settings",
    label: "Settings",
    children: [
      page("General (site name, SEO, currency)", "generalSettings"),
      page("Brand Assets (logos, favicon)", "brandSettings"),
      page("Contact Details (phone, email, address)", "contactSettings"),
      page("Social Links (WhatsApp, LinkedIn, YouTube…)", "socialSettings"),
    ],
  },
];

/** `parent` is the object the field sits in (the document itself for top-level fields). */
export function fieldVisible(field: CmsField, document: Record<string, unknown>, parent: Record<string, unknown> = document) {
  if (field.hidden) return false;
  if (field.showFor && !field.showFor.includes(String(document.listingType ?? ""))) return false;
  if (field.showWhen) {
    const current = parent?.[field.showWhen.field] ?? document?.[field.showWhen.field];
    if (!field.showWhen.values.includes(String(current ?? ""))) return false;
  }
  return true;
}
