"use client";

/** Browser-side helpers for the Shared inbox: kind guesses, previews and direct uploads to the media edge. */

export type InboxKindGuess = "image" | "video" | "audio" | "document";

export function kindOf(type: string, name: string): InboxKindGuess {
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  if (type.startsWith("audio/")) return "audio";
  if (/\.(jpe?g|png|webp|gif|heic|heif|avif)$/i.test(name)) return "image";
  if (/\.(mp4|mov|webm|m4v|3gp)$/i.test(name)) return "video";
  if (/\.(mp3|m4a|aac|ogg|opus|wav)$/i.test(name)) return "audio";
  return "document";
}

export interface FilePreview {
  /** A small JPEG: the first page of a PDF, a video frame, or a shrunk photo. */
  thumb: Blob | null;
  pages?: number;
  excerpt?: string;
}

/**
 * Previews need pdf.js and mammoth, so they load only when a file is actually added.
 * clientPreview starts pdf.js's worker with `new Worker(...)`; keeping that module behind
 * this dynamic import is what stops Turbopack running the worker on every admin page.
 */
export async function makePreview(file: File): Promise<FilePreview> {
  const { makePreview: run } = await import("./clientPreview");
  return run(file);
}

/** PUT to a signed URL, reporting progress from 0 to 1. */
export function putFile(url: string, body: Blob, type: string, onProgress?: (fraction: number) => void, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", type);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(xhr.status === 413 ? "That file is too large." : xhr.status === 403 ? "The upload link expired. Try again." : "The upload failed."));
    xhr.onerror = () => reject(new Error("The upload failed. Check your connection."));
    xhr.onabort = () => reject(new DOMException("Upload cancelled", "AbortError"));
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(body);
  });
}

export const formatBytes = (size: number | null | undefined) => {
  if (!size) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / 1024 / 1024).toFixed(size < 10 * 1024 * 1024 ? 1 : 0)} MB`;
};

/** Android often puts a shared link inside the text rather than the url field. */
export const firstUrl = (text: string) => text.match(/https?:\/\/[^\s<>"']+/i)?.[0]?.replace(/[).,;!?]+$/, "") ?? null;
