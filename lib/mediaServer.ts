import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { bucketUrl } from "@/lib/media";

const CDN = (process.env.NEXT_PUBLIC_MEDIA_CDN_URL || "").replace(/\/+$/, "");

/** True when uploads to R2 can be signed: the edge URL and the shared secret are both set. */
export const bucketReady = () => Boolean(CDN && process.env.MEDIA_UPLOAD_SECRET);

export const MAX_SHARED_FILE = 200 * 1024 * 1024;
const MAX_THUMB = 2 * 1024 * 1024;
const UPLOAD_WINDOW_SECONDS = 15 * 60;

const extensionOf = (name: string) => name.match(/\.([a-z0-9]{1,8})$/i)?.[1]?.toLowerCase() ?? "bin";

function signedPut(secret: string, key: string, type: string, max: number, name: string) {
  const exp = Math.floor(Date.now() / 1000) + UPLOAD_WINDOW_SECONDS;
  // The Worker rebuilds exactly this string, so the URL only works for this key, type and size.
  const sig = createHmac("sha256", secret).update(`${key}\n${exp}\n${type}\n${max}`).digest("hex");
  const query = new URLSearchParams({ exp: String(exp), sig, type, max: String(max), name: name.slice(0, 150) });
  return `${CDN}/r/${key}?${query}`;
}

/**
 * Every key one owner uploads starts with this. APIs that accept a key from the
 * browser must check it starts with the caller's own prefix, or anyone could
 * attach another person's file.
 */
export function uploadPrefix(owner: string, folder = "inbox") {
  const secret = process.env.MEDIA_UPLOAD_SECRET;
  if (!secret) throw new Error("File storage is not configured.");
  if (!/^[a-z0-9][a-z0-9_-]{0,40}$/i.test(folder)) throw new Error("Unknown folder.");
  const ownerSlug = createHmac("sha256", secret).update(owner.trim().toLowerCase()).digest("hex").slice(0, 12);
  return `${folder}/${ownerSlug}/`;
}

export interface SignedUpload {
  key: string;
  /** PUT the file body here, with the same content-type, within 15 minutes. */
  uploadUrl: string;
  /** Public URL once uploaded. */
  url: string;
  type: string;
  /** Images, videos and PDFs also get a slot for a small JPEG preview the browser can make. */
  thumbKey?: string;
  thumbUploadUrl?: string;
  thumbUrl?: string;
}

/**
 * A short-lived URL the browser PUTs one file to, straight to R2 through the
 * Worker, so large files skip Vercel's 4.5 MB request limit. The key starts
 * with the folder and a slug derived from the owner, then the month.
 */
export function signUpload(owner: string, fileName: string, type: string, size: number, folder = "inbox"): SignedUpload {
  const secret = process.env.MEDIA_UPLOAD_SECRET;
  if (!CDN || !secret) throw new Error("File storage is not configured.");
  if (!Number.isFinite(size) || size <= 0) throw new Error("The file is empty.");
  if (size > MAX_SHARED_FILE) throw new Error("Files can be up to 200 MB.");

  const safeType = /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type : "application/octet-stream";
  const stem = `${uploadPrefix(owner, folder)}${new Date().toISOString().slice(0, 7)}/${randomBytes(16).toString("hex")}`;
  const key = `${stem}.${extensionOf(fileName)}`;

  const upload: SignedUpload = {
    key,
    uploadUrl: signedPut(secret, key, safeType, size + 1024, fileName),
    url: bucketUrl(key)!,
    type: safeType,
  };

  if (/^(image|video)\/|^application\/pdf$/.test(safeType)) {
    const thumbKey = `${stem}.thumb.jpg`;
    upload.thumbKey = thumbKey;
    upload.thumbUploadUrl = signedPut(secret, thumbKey, "image/jpeg", MAX_THUMB, "preview.jpg");
    upload.thumbUrl = bucketUrl(thumbKey)!;
  }
  return upload;
}
