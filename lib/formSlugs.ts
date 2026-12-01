import "server-only";
import type { Pool, PoolClient } from "pg";
import { slugify } from "@/lib/forms";

type Db = Pool | PoolClient;

/** The base link name for a title: at least three characters, never empty. */
export function baseSlug(text: string) {
  const slug = slugify(text);
  return slug.length >= 3 ? slug : `${slug || "form"}-form`.replace(/^-/, "");
}

/**
 * The first free link name for this base: "westlands-viewing", then "-2", "-3"…
 * A name the same form used before is free for it again. Past names of other forms are not.
 */
async function candidates(db: Db, base: string, formId: string | null) {
  const { rows } = await db.query<{ slug: string; form_id: string }>(
    `SELECT slug, form_id::text FROM form_slugs WHERE slug = $1 OR slug ~ ('^' || $1 || '-[0-9]+$')`,
    [base]
  );
  const taken = new Set(rows.filter((row) => row.form_id !== formId).map((row) => row.slug));
  const names: string[] = [];
  for (let n = 1; names.length < 5; n += 1) {
    const name = n === 1 ? base : `${base.slice(0, 80 - String(n).length - 1)}-${n}`;
    if (!taken.has(name)) names.push(name);
  }
  return names;
}

/**
 * Claims a link name for a form inside the caller's transaction and returns it. The form_slugs
 * primary key is the final word: if someone else claims a name first, the next number is tried.
 */
export async function claimSlug(db: PoolClient, wanted: string, formId: string) {
  const base = baseSlug(wanted);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    for (const name of await candidates(db, base, formId)) {
      const { rows } = await db.query<{ slug: string }>(
        `INSERT INTO form_slugs (slug, form_id) VALUES ($1, $2)
         ON CONFLICT (slug) DO UPDATE SET form_id = form_slugs.form_id WHERE form_slugs.form_id = $2
         RETURNING slug`,
        [name, formId]
      );
      if (rows[0]) return rows[0].slug;
    }
  }
  throw new Error("No free link name was found. Try a different one.");
}

export interface ResolvedForm<T> {
  form: T;
  /** Set when the link was an older name: the current one to redirect to. */
  current: string | null;
}

/** Finds a form by its current or any past link name. */
export async function formBySlug<T extends { slug: string }>(db: Db, slug: string, columns: string): Promise<ResolvedForm<T> | null> {
  if (!/^[a-z0-9-]{3,80}$/.test(slug)) return null;
  const { rows } = await db.query<T>(
    `SELECT ${columns}, f.slug FROM forms f
      WHERE f.slug = $1 OR f.id = (SELECT form_id FROM form_slugs WHERE slug = $1)
      ORDER BY (f.slug = $1) DESC LIMIT 1`,
    [slug]
  );
  const form = rows[0];
  if (!form) return null;
  return { form, current: form.slug === slug ? null : form.slug };
}
