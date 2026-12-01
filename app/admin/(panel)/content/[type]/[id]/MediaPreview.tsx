"use client";
/* eslint-disable @next/next/no-img-element -- previews come from the media edge and external hosts. */

import { PiArrowSquareOut, PiFile, PiFilePdf, PiImage, PiVideoCamera } from "react-icons/pi";
import { driveEmbedUrl, edgeUrl, fileRefExtension, fileRefUrl, imageRefUrl, isVideoRef } from "@/lib/media";

const VIDEO_FILE = /\.(mp4|mov|webm|m4v)(\?|#|$)/i;
const IMAGE_FILE = /\.(jpe?g|png|webp|gif|avif)(\?|#|$)/i;

function youTubeEmbed(url: string) {
  const id = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/)?.[1];
  return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
}

function vimeoEmbed(url: string) {
  const id = url.match(/vimeo\.com\/(?:video\/)?(\d+)/)?.[1];
  return id ? `https://player.vimeo.com/video/${id}` : null;
}

/** What is actually stored: an uploaded image or file reference, or a link to one. */
export default function MediaPreview({ assetRef, url, kind, size = "md" }: { assetRef?: string | null; url?: string | null; kind?: "image" | "file" | "video" | "link"; size?: "sm" | "md" }) {
  const frame = size === "sm" ? "h-20 w-28" : "aspect-video w-full max-w-md";

  if (assetRef?.startsWith("image-")) {
    const src = imageRefUrl(assetRef, size === "sm" ? "w=224&h=160&fit=crop&auto=format" : "w=900&auto=format");
    return (
      <a href={imageRefUrl(assetRef) ?? "#"} target="_blank" rel="noopener noreferrer" className={`group relative block overflow-hidden bg-white/5 ${frame}`} title="Open full size">
        <img src={src ?? ""} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
        {size !== "sm" && <span className="absolute bottom-2 left-2 bg-[#1c1714]/80 px-1.5 py-0.5 text-[10px] text-white/70">{assetRef.match(/-(\d+x\d+)-/)?.[1]?.replace("x", " × ")}</span>}
      </a>
    );
  }

  if (assetRef?.startsWith("file-")) {
    const src = fileRefUrl(assetRef);
    const extension = fileRefExtension(assetRef)?.toUpperCase();
    if (isVideoRef(assetRef)) {
      return (
        <div className={size === "sm" ? frame : "w-full max-w-md"}>
          <video src={src ?? undefined} controls preload="metadata" playsInline className={`w-full bg-black ${size === "sm" ? "h-full object-cover" : "aspect-video"}`} />
          {size !== "sm" && <p className="mt-1 flex items-center gap-1.5 text-[11px] text-white/45"><PiVideoCamera size={12} aria-hidden="true" /> Uploaded video · {extension}</p>}
        </div>
      );
    }
    return (
      <a href={src ?? "#"} target="_blank" rel="noopener noreferrer" className={`flex items-center gap-3 border border-white/10 bg-white/[0.03] px-3 py-2 text-sm hover:border-white/25 ${size === "sm" ? frame : ""}`}>
        {extension === "PDF" ? <PiFilePdf size={22} aria-hidden="true" className="text-[#f0a08a]" /> : <PiFile size={22} aria-hidden="true" className="text-[#cea8aa]" />}
        <span className="min-w-0"><span className="block">{extension} file</span><span className="block text-xs text-white/45">Open to view</span></span>
        <PiArrowSquareOut size={14} aria-hidden="true" className="ml-auto text-white/40" />
      </a>
    );
  }

  if (url) {
    const embed = driveEmbedUrl(url) ?? youTubeEmbed(url) ?? vimeoEmbed(url);
    if (embed) {
      return (
        <div className="w-full max-w-md">
          <iframe src={embed} title="Video preview" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen loading="lazy" className="aspect-video w-full border-0 bg-black" />
          <p className="mt-1 text-[11px] text-white/45">{driveEmbedUrl(url) ? "Google Drive preview. Drive streams a compressed copy; uploading the file gives better quality." : "Linked video"}</p>
        </div>
      );
    }
    if (kind === "video" || VIDEO_FILE.test(url) || /\/video\/upload\//.test(url)) {
      return <video src={edgeUrl(url) ?? url} controls preload="metadata" playsInline className="aspect-video w-full max-w-md bg-black" />;
    }
    if (kind === "image" || IMAGE_FILE.test(url) || /\/image\/upload\//.test(url) || url.includes("cdn.sanity.io/images")) {
      return <img src={edgeUrl(url) ?? url} alt="" loading="lazy" className={`bg-white/5 object-cover ${frame}`} />;
    }
  }

  return (
    <div className={`flex items-center justify-center bg-white/5 text-white/30 ${frame}`}>
      {kind === "video" ? <PiVideoCamera size={22} aria-hidden="true" /> : kind === "file" ? <PiFile size={22} aria-hidden="true" /> : <PiImage size={22} aria-hidden="true" />}
    </div>
  );
}
