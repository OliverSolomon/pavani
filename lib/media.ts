/**
 * Media URLs. Sanity images and files are served through the Cloudflare edge
 * (Worker "pavani-media", see cloudflare/media) when NEXT_PUBLIC_MEDIA_CDN_URL
 * is set, and straight from cdn.sanity.io otherwise. Files shared into the
 * admin live in the R2 bucket behind the same Worker.
 *
 * Safe to import on the client: nothing here holds a secret.
 */
const CDN = (process.env.NEXT_PUBLIC_MEDIA_CDN_URL || "").replace(/\/+$/, "");
const PROJECT = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID || "b9pxg5gg";
const DATASET = process.env.NEXT_PUBLIC_SANITY_DATASET || "production";
const SANITY_URL = /^https:\/\/cdn\.sanity\.io\/(images|files)\/([^/]+)\/([^/]+)\/(.+)$/;

export const mediaCdnEnabled = Boolean(CDN);

/** Rewrites a cdn.sanity.io URL for this project to the edge. Anything else passes through. */
export function edgeUrl(url: string): string;
export function edgeUrl(url: string | null | undefined): string | null;
export function edgeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (!CDN) return url;
  const match = url.match(SANITY_URL);
  if (!match || match[2] !== PROJECT || match[3] !== DATASET) return url;
  return `${CDN}/s/${match[1]}/${match[4]}`;
}

/**
 * Rewrites every Sanity asset URL inside a query result. Used on the way out of
 * the Sanity client, so pages never need to know where media is served from.
 */
export function withEdgeMedia<T>(value: T): T {
  if (!CDN) return value;
  if (typeof value === "string") return edgeUrl(value) as T;
  if (Array.isArray(value)) return value.map(withEdgeMedia) as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) out[key] = withEdgeMedia(item);
    return out as T;
  }
  return value;
}

/** image-<hash>-<w>x<h>-<ext>  →  URL, optionally resized with Sanity image params. */
export function imageRefUrl(ref: string | null | undefined, params?: string) {
  const match = ref?.match(/^image-([a-f0-9]+-\d+x\d+)-([a-z0-9]+)$/i);
  if (!match) return null;
  const file = `${match[1]}.${match[2]}`;
  const base = CDN
    ? `${CDN}/s/images/${file}`
    : `https://cdn.sanity.io/images/${PROJECT}/${DATASET}/${file}`;
  return params ? `${base}?${params}` : base;
}

/** file-<hash>-<ext>  →  URL, with the extension, for videos, PDFs and other files. */
export function fileRefUrl(ref: string | null | undefined) {
  const match = ref?.match(/^file-([a-f0-9]+)-([a-z0-9]+)$/i);
  if (!match) return null;
  const file = `${match[1]}.${match[2]}`;
  return CDN ? `${CDN}/s/files/${file}` : `https://cdn.sanity.io/files/${PROJECT}/${DATASET}/${file}`;
}

export const fileRefExtension = (ref: string | null | undefined) =>
  ref?.match(/^file-[a-f0-9]+-([a-z0-9]+)$/i)?.[1]?.toLowerCase() ?? null;

const VIDEO_EXT = new Set(["mp4", "mov", "webm", "m4v", "ogv"]);
export const isVideoRef = (ref: string | null | undefined) => VIDEO_EXT.has(fileRefExtension(ref) ?? "");

/** Public URL of a file in R2 by its key, or null when the edge is not configured. */
export function bucketUrl(key: string | null | undefined) {
  if (!key || !CDN) return null;
  return `${CDN}/r/${key.split("/").map(encodeURIComponent).join("/")}`;
}

/** Google Drive share links → a direct preview URL that an <iframe> can load. */
export function driveEmbedUrl(url: string | null | undefined) {
  const id = url?.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]{20,})/)?.[1];
  return id ? `https://drive.google.com/file/d/${id}/preview` : null;
}
