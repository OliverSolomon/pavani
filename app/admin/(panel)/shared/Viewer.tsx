"use client";
/* eslint-disable @next/next/no-img-element -- previews come from many sites and the media edge. */

import { PiArrowSquareOut, PiFolderSimplePlus, PiPaperPlaneTilt, PiSignOut, PiTrash } from "react-icons/pi";
import { AvatarStack, type AvatarPerson } from "@/components/admin/Avatars";
import Sheet from "@/components/admin/Sheet";
import { formatBytes } from "@/lib/clientMedia";
import type { InboxCollection, InboxItem } from "@/lib/inbox";
import { DocIcon, domainOf, isPdf, titleOf } from "./Thumb";
import { primaryButton, quietButton } from "./sheets";

export default function Viewer({
  item,
  me,
  personFor,
  collections,
  onClose,
  onShare,
  onGroup,
  onDelete,
  onLeave,
}: {
  item: InboxItem | null;
  me: string;
  personFor: (email: string) => AvatarPerson;
  collections: InboxCollection[];
  onClose: () => void;
  onShare: (item: InboxItem) => void;
  onGroup: (item: InboxItem) => void;
  onDelete: (item: InboxItem) => void;
  onLeave: (item: InboxItem) => void;
}) {
  if (!item) return null;
  const title = titleOf(item);
  const mine = item.owner === me;
  const group = collections.find((one) => one.id === item.collectionId);
  const openHref = item.url ?? item.fileUrl;
  const meta = [mine ? null : `From ${personFor(item.owner).name}`, group ? `In ${group.name}` : null, formatBytes(item.size) || null, new Date(item.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })]
    .filter(Boolean)
    .join(" · ");

  return (
    <Sheet
      open
      wide
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      description={meta}
      footer={
        <div className="flex flex-wrap gap-2">
          {mine && (
            <button type="button" onClick={() => onShare(item)} className={`${primaryButton} flex-1`}>
              <PiPaperPlaneTilt size={15} aria-hidden="true" /> Share
            </button>
          )}
          {mine && (
            <button type="button" onClick={() => onGroup(item)} className={quietButton}>
              <PiFolderSimplePlus size={15} aria-hidden="true" /> Group
            </button>
          )}
          {openHref && (
            <a href={openHref} target="_blank" rel="noopener noreferrer" className={`${mine ? quietButton : `${primaryButton} flex-1`}`}>
              <PiArrowSquareOut size={15} aria-hidden="true" /> {item.url ? "Open link" : "Open file"}
            </a>
          )}
          {!mine && item.sharedWith.includes(me) && (
            <button type="button" onClick={() => onLeave(item)} className={quietButton}>
              <PiSignOut size={15} aria-hidden="true" /> Remove from my Shared
            </button>
          )}
          {mine && (
            <button type="button" onClick={() => onDelete(item)} aria-label="Delete" className="press inline-flex min-h-11 items-center border border-[#f0a08a]/40 px-3 text-[#f0a08a] transition-colors hover:border-[#f0a08a]">
              <PiTrash size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      }
    >
      {item.kind === "image" && item.fileUrl && <img src={item.fileUrl} alt={title} className="mx-auto max-h-[60dvh] w-auto max-w-full object-contain" />}
      {item.kind === "video" && item.fileUrl && <video src={item.fileUrl} poster={item.thumbUrl ?? undefined} controls playsInline preload="metadata" className="max-h-[60dvh] w-full bg-black" />}
      {item.kind === "audio" && item.fileUrl && <audio src={item.fileUrl} controls className="w-full" />}

      {item.kind === "document" &&
        (isPdf(item) && item.fileUrl ? (
          <div>
            {/* Phones open PDFs in their own viewer; the first page stands in here. */}
            {item.thumbUrl ? (
              <img src={item.thumbUrl} alt="First page" className="mx-auto max-h-[55dvh] w-auto bg-white shadow-xl sm:hidden" />
            ) : (
              <div className="flex justify-center py-6 sm:hidden"><DocIcon item={item} size={56} /></div>
            )}
            <iframe src={`${item.fileUrl}#view=FitH`} title={title} className="hidden h-[62dvh] w-full bg-white sm:block" />
            {item.preview.pages ? <p className="mt-2 text-center text-xs text-white/45 sm:text-left">{item.preview.pages} page{item.preview.pages === 1 ? "" : "s"}</p> : null}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 py-4">
            {item.preview.excerpt ? (
              <div className="max-h-[45dvh] w-full max-w-md overflow-y-auto overscroll-contain bg-[#faf8f4] p-5 site-preview text-sm leading-relaxed text-[#3a2f2a]">{item.preview.excerpt}…</div>
            ) : item.thumbUrl ? (
              <img src={item.thumbUrl} alt="" className="max-h-[50dvh] w-auto bg-white shadow-xl" />
            ) : (
              <DocIcon item={item} size={56} />
            )}
            <p className="max-w-full break-words text-sm text-white/60">{item.fileName}</p>
          </div>
        ))}

      {item.kind === "link" && (
        <a href={item.url ?? "#"} target="_blank" rel="noopener noreferrer" className="group block border border-white/10 bg-white/[0.03] transition-colors hover:border-white/25">
          {item.preview.image && (
            <span className="block aspect-[1.91/1] w-full overflow-hidden">
              <img src={item.preview.image} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-[1.02] motion-reduce:transition-none" />
            </span>
          )}
          <span className="block p-4">
            <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.1em] text-white/45">
              {item.preview.icon && (
                <img
                  src={item.preview.icon}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-3.5 w-3.5"
                  onError={(event) => {
                    event.currentTarget.style.display = "none";
                  }}
                />
              )}
              <span className="truncate">{item.preview.siteName || domainOf(item.url)}</span>
            </span>
            <span className="mt-1.5 block break-words font-medium leading-snug">{item.preview.title || item.url}</span>
            {item.preview.description && <span className="mt-1.5 block text-sm leading-relaxed text-white/55">{item.preview.description}</span>}
          </span>
        </a>
      )}

      {item.text && item.kind !== "text" && <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-relaxed text-white/70">{item.text}</p>}
      {item.kind === "text" && <p className="whitespace-pre-wrap break-words text-base leading-relaxed">{item.text}</p>}

      {item.sharedWith.length > 0 && (
        <div className="mt-5 flex items-center gap-3 border-t border-white/10 pt-4">
          <AvatarStack people={item.sharedWith.map(personFor)} max={6} size={28} />
          <p className="min-w-0 text-xs text-white/50">Shared with {item.sharedWith.map((email) => personFor(email).name).join(", ")}</p>
        </div>
      )}
    </Sheet>
  );
}
