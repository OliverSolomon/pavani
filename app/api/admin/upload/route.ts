import { audit } from "@/lib/auth/admin";
import { uploaderFromRequest } from "@/lib/auth/shares";
import { sanityWriter } from "@/lib/sanityAdmin";

export const maxDuration = 30;

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const WORD_TYPES: Record<string, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
};
const FILE_TYPES = new Set(["application/pdf", ...Object.values(WORD_TYPES), ...IMAGE_TYPES]);
const MAX_BYTES = 4 * 1024 * 1024;

export async function POST(request: Request) {
  const admin = await uploaderFromRequest(request);
  if (!admin) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const form = await request.formData();
  const file = form.get("file");
  const kind = form.get("kind") === "file" ? "file" : "image";
  if (!(file instanceof File)) return Response.json({ error: "Choose a file." }, { status: 400 });
  if (file.size > MAX_BYTES) {
    const error = kind === "image" ? "Photos must be under 4 MB. Export a smaller JPEG or WebP and try again." : "Files must be under 4 MB. Save a smaller copy (for a PDF, use reduced size) and try again.";
    return Response.json({ error }, { status: 413 });
  }
  // Some browsers send Word files with no type or a generic one; the extension decides then.
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const contentType = kind === "file" && (!file.type || file.type === "application/octet-stream") && WORD_TYPES[extension] ? WORD_TYPES[extension] : file.type;
  if (!(kind === "image" ? IMAGE_TYPES : FILE_TYPES).has(contentType)) {
    return Response.json({ error: "That file type is not supported. Use a photo, a PDF or a Word file." }, { status: 415 });
  }
  try {
    const asset = await sanityWriter().assets.upload(kind, Buffer.from(await file.arrayBuffer()), {
      filename: file.name.replace(/[^\w.-]+/g, "-").slice(0, 120),
      contentType,
    });
    await audit(admin.email, "asset.uploaded", asset._id, { filename: file.name.slice(0, 120) });
    return Response.json({ assetId: asset._id, url: asset.url, name: asset.originalFilename });
  } catch (error) {
    console.error("Upload failed:", error);
    return Response.json({ error: "The upload failed." }, { status: 502 });
  }
}
