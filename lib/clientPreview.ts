"use client";

/**
 * Heavy preview work. Only ever load this through `import("./clientPreview")` (see
 * clientMedia.makePreview): it creates pdf.js's worker, and a static import would put
 * that on every page that touches the inbox.
 */
import { kindOf, type FilePreview } from "./clientMedia";

/** The media Worker signs thumb slots for image/jpeg up to 2 MB. */
const THUMB_TYPE = "image/jpeg";
const THUMB_MAX = 2 * 1024 * 1024;

async function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  for (const quality of [0.82, 0.65, 0.5]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, THUMB_TYPE, quality));
    if (!blob || blob.size <= THUMB_MAX) return blob;
  }
  return null;
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext("2d")!;
  // JPEG has no transparency; white reads as paper for documents and logos.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

let pdfWorker: Worker | null = null;

/** The first page of a PDF, drawn 480px wide. */
async function pdfThumb(file: Blob): Promise<{ blob: Blob | null; pages: number }> {
  const pdfjs = await import("pdfjs-dist");
  // A real module worker, so pdf.js never falls back to running its worker code on the page.
  pdfWorker ??= new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
  pdfjs.GlobalWorkerOptions.workerPort ??= pdfWorker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  try {
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 480 / base.width });
    const { canvas, context } = canvasOf(viewport.width, viewport.height);
    await page.render({ canvasContext: context, viewport }).promise;
    return { blob: await canvasBlob(canvas), pages: doc.numPages };
  } finally {
    void doc.destroy();
  }
}

/** A frame one second in, or a tenth of the way through a short clip. */
function videoThumb(file: Blob): Promise<Blob | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let settled = false;
    const done = (blob: Blob | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(blob);
    };
    const timer = setTimeout(() => done(null), 8000);
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(1, (video.duration || 1) / 10);
    };
    video.onseeked = async () => {
      const scale = Math.min(1, 640 / (video.videoWidth || 640));
      const { canvas, context } = canvasOf((video.videoWidth || 640) * scale, (video.videoHeight || 360) * scale);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      done(await canvasBlob(canvas));
    };
    video.onerror = () => done(null);
    video.src = url;
  });
}

/** Phone photos are often 5–12 MB; the grid shows a 640px JPEG instead. Small images skip this. */
async function imageThumb(file: Blob): Promise<Blob | null> {
  if (file.size < 300 * 1024 || typeof createImageBitmap !== "function") return null;
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
    const { canvas, context } = canvasOf(bitmap.width * scale, bitmap.height * scale);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await canvasBlob(canvas);
  } finally {
    bitmap.close();
  }
}

/** A short excerpt from the start of a Word document. */
async function docxExcerpt(file: Blob) {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return value.replace(/\s+/g, " ").trim().slice(0, 600);
}

export async function makePreview(file: File): Promise<FilePreview> {
  try {
    if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
      const { blob, pages } = await pdfThumb(file);
      return { thumb: blob, pages };
    }
    const kind = kindOf(file.type, file.name);
    if (kind === "video") return { thumb: await videoThumb(file) };
    if (kind === "image") return { thumb: await imageThumb(file) };
    if (/\.docx$/i.test(file.name) || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
      return { thumb: null, excerpt: await docxExcerpt(file) };
    }
  } catch (error) {
    console.warn("Preview failed:", error);
  }
  return { thumb: null };
}
