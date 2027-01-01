/* eslint-disable @next/next/no-img-element -- previews come from many sites and the media edge. */
import { PiFileDoc, PiFilePdf, PiFileText, PiLink, PiMusicNote, PiNote, PiPlayFill } from "react-icons/pi";
import type { InboxItem } from "@/lib/inbox";

export const domainOf = (url: string | null) => {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
};

export const titleOf = (item: InboxItem) =>
  item.title || item.preview.title || item.fileName || (item.kind === "text" ? "Note" : domainOf(item.url) || "Shared item");

export const isPdf = (item: InboxItem) => item.mime === "application/pdf" || /\.pdf$/i.test(item.fileName ?? "");

export function DocIcon({ item, size = 28 }: { item: InboxItem; size?: number }) {
  const name = item.fileName ?? "";
  if (isPdf(item)) return <PiFilePdf size={size} className="text-[#f0a08a]" aria-hidden="true" />;
  if (/\.(docx?|odt|rtf)$/i.test(name)) return <PiFileDoc size={size} className="text-[#9db8e0]" aria-hidden="true" />;
  if (item.kind === "audio") return <PiMusicNote size={size} className="text-[#d1b97e]" aria-hidden="true" />;
  return <PiFileText size={size} className="text-white/60" aria-hidden="true" />;
}

/** Hides a site icon that fails to load instead of showing a broken image. */
const hideBroken = (event: React.SyntheticEvent<HTMLImageElement>) => {
  event.currentTarget.style.display = "none";
};

const zoom = "transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100";

/** The picture at the top of a card: like a WhatsApp link card, a document's first page, a video frame. */
export default function Thumb({ item }: { item: InboxItem }) {
  const frame = "relative aspect-[4/3] w-full overflow-hidden bg-[#15110f]";

  if (item.kind === "link") {
    return (
      <div className={frame}>
        {item.preview.image ? (
          <img src={item.preview.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={hideBroken} className={`h-full w-full object-cover ${zoom}`} />
        ) : (
          <div className="flex h-full items-center justify-center bg-gradient-to-br from-[#2c2420] to-[#1c1714]">
            <PiLink size={30} className="text-white/25" aria-hidden="true" />
          </div>
        )}
        <span className="absolute bottom-2 left-2 inline-flex max-w-[85%] items-center gap-1.5 bg-[#1c1714]/85 px-2 py-1 text-[10px] text-white/80 backdrop-blur">
          {item.preview.icon && <img src={item.preview.icon} alt="" referrerPolicy="no-referrer" className="h-3 w-3 shrink-0" onError={hideBroken} />}
          <span className="truncate">{item.preview.siteName || domainOf(item.url)}</span>
        </span>
      </div>
    );
  }

  if (item.kind === "image") {
    return (
      <div className={frame}>
        <img src={item.thumbUrl ?? item.fileUrl ?? ""} alt="" loading="lazy" className={`h-full w-full object-cover ${zoom}`} />
      </div>
    );
  }

  if (item.kind === "video") {
    return (
      <div className={frame}>
        {item.thumbUrl ? (
          <img src={item.thumbUrl} alt="" loading="lazy" className={`h-full w-full object-cover ${zoom}`} />
        ) : item.fileUrl ? (
          <video src={`${item.fileUrl}#t=0.5`} preload="metadata" muted playsInline className="h-full w-full object-cover" />
        ) : null}
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 backdrop-blur">
            <PiPlayFill size={18} className="ml-0.5 text-white" aria-hidden="true" />
          </span>
        </span>
      </div>
    );
  }

  if (item.kind === "document" || item.kind === "audio") {
    return (
      <div className={`${frame} flex items-end justify-center pt-4`}>
        {item.thumbUrl ? (
          // The first page, sitting on the card like paper.
          <img src={item.thumbUrl} alt="" loading="lazy" className="h-full w-auto max-w-[78%] bg-white object-cover object-top shadow-[0_10px_30px_rgba(0,0,0,0.5)] transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:-translate-y-1 motion-reduce:transition-none" />
        ) : item.preview.excerpt ? (
          <div className="site-preview h-full w-[72%] overflow-hidden bg-[#faf8f4] p-3 text-[7px] leading-[1.45] text-[#3a2f2a] shadow-[0_10px_30px_rgba(0,0,0,0.5)]">{item.preview.excerpt}</div>
        ) : (
          <span className="flex h-full items-center pb-4">
            <DocIcon item={item} size={40} />
          </span>
        )}
        {item.preview.pages ? (
          <span className="absolute bottom-2 right-2 bg-[#1c1714]/85 px-1.5 py-0.5 text-[10px] tabular-nums text-white/70">
            {item.preview.pages} page{item.preview.pages === 1 ? "" : "s"}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div className={`${frame} p-4`}>
      <PiNote size={18} className="text-[#d1b97e]" aria-hidden="true" />
      <p className="mt-2 line-clamp-5 whitespace-pre-wrap break-words text-sm leading-relaxed text-white/75">{item.text}</p>
    </div>
  );
}
