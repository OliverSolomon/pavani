"use client";

import { firstUrl, kindOf, makePreview, putFile } from "@/lib/clientMedia";

export async function api<T = Record<string, unknown>>(body: object): Promise<T> {
  const response = await fetch("/api/admin/inbox", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "That did not work.");
  return data as T;
}

export interface Pending {
  title?: string;
  text?: string;
  url?: string;
  files: File[];
}

interface SignedUpload {
  key: string;
  uploadUrl: string;
  type: string;
  thumbKey?: string;
  thumbUploadUrl?: string;
}

/** PDFs, Word files, videos and large photos get a preview drawn in the browser. */
const wantsPreview = (file: File) =>
  file.type === "application/pdf" || /\.(pdf|docx)$/i.test(file.name) || ["video", "image"].includes(kindOf(file.type, file.name));

/**
 * Uploads files straight to storage and saves the items. Shared by the phone's share sheet,
 * drag and drop and the Add sheet. Each file is signed just before it goes up, so a long
 * batch never outlives the 15-minute upload links.
 */
export async function saveAll(pending: Pending, collectionId: string | null, storage: boolean, onProgress: (text: string) => void) {
  const items: Record<string, unknown>[] = [];
  const text = pending.text?.trim() ?? "";
  const link = pending.url?.trim() || firstUrl(text);
  if (link) items.push({ kind: "link", url: link, title: pending.title || null, text: text && text !== link ? text : null });
  else if (text) items.push({ kind: "text", title: pending.title || null, text });

  if (pending.files.length && !storage) {
    if (!items.length) throw new Error("File storage is not set up yet, so only links and notes can be saved.");
  } else {
    for (let index = 0; index < pending.files.length; index += 1) {
      const file = pending.files[index];
      const label = pending.files.length > 1 ? `${index + 1} of ${pending.files.length}` : file.name;
      onProgress(`Preparing ${label}`);
      const [{ uploads: [upload] }, preview] = await Promise.all([
        api<{ uploads: SignedUpload[] }>({ op: "sign", files: [{ name: file.name, type: file.type, size: file.size }] }),
        wantsPreview(file) ? makePreview(file) : Promise.resolve({ thumb: null } as Awaited<ReturnType<typeof makePreview>>),
      ]);
      await putFile(upload.uploadUrl, file, upload.type, (fraction) => onProgress(`Uploading ${label} · ${Math.round(fraction * 100)}%`));
      let thumbKey: string | null = null;
      if (preview.thumb && upload.thumbUploadUrl && upload.thumbKey) {
        // A missing preview never fails the save; the grid falls back to an icon.
        await putFile(upload.thumbUploadUrl, preview.thumb, "image/jpeg").then(() => { thumbKey = upload.thumbKey!; }).catch(() => undefined);
      }
      items.push({
        kind: kindOf(file.type, file.name),
        title: pending.files.length === 1 && pending.title ? pending.title : file.name,
        fileKey: upload.key,
        fileName: file.name,
        mime: upload.type,
        size: file.size,
        thumbKey,
        preview: { pages: preview.pages, excerpt: preview.excerpt },
      });
    }
  }
  if (!items.length) return 0;
  onProgress("Saving");
  await api({ op: "create", items, collectionId });
  if (pending.files.length && !storage) throw new Error("Saved the link or note. Files need storage, which is not set up yet.");
  return items.length;
}

interface ShareMeta {
  id: string;
  title?: string;
  text?: string;
  url?: string;
  files: { key: string; name: string; type: string; size: number }[];
}

/**
 * Reads a share the service worker is holding at /admin/__share/<id>/. Without the worker
 * the request reaches the server, which may answer with the login page as 200 HTML, so
 * anything that is not a JSON answer from the worker counts as gone.
 */
export async function readIncoming(id: string): Promise<Pending | null> {
  if (!/^[a-z0-9]{6,40}$/i.test(id)) return null;
  const response = await fetch(`/admin/__share/${id}/meta`, { cache: "no-store" }).catch(() => null);
  if (!response || !response.ok || response.redirected || !(response.headers.get("content-type") ?? "").includes("json")) return null;
  const meta = (await response.json().catch(() => null)) as ShareMeta | null;
  if (!meta || !Array.isArray(meta.files)) return null;
  const files: File[] = [];
  for (const entry of meta.files) {
    if (!entry.key.startsWith(`/admin/__share/${id}/`)) continue;
    const file = await fetch(entry.key).then((answer) => (answer.ok ? answer.blob() : null)).catch(() => null);
    if (file) files.push(new File([file], entry.name || "shared file", { type: entry.type || file.type }));
  }
  return { title: meta.title || undefined, text: meta.text || undefined, url: meta.url || undefined, files };
}

/** Tells the service worker it can drop the held files. */
export async function releaseIncoming(id: string) {
  const message = { type: "share-done", id };
  const controller = navigator.serviceWorker?.controller;
  if (controller) return controller.postMessage(message);
  if (!navigator.serviceWorker) return;
  // `ready` never settles when no worker is registered, so it gets two seconds.
  const registration = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000))]).catch(() => null);
  registration?.active?.postMessage(message);
}
