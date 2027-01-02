"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  PiArrowLeft,
  PiArrowSquareOut,
  PiArrowsClockwise,
  PiCheck,
  PiCopy,
  PiDownloadSimple,
  PiFilePdf,
  PiFileText,
  PiFolderSimple,
  PiHouseLine,
  PiMagnifyingGlass,
  PiPaintBrush,
  PiPlus,
  PiTrash,
  PiUploadSimple,
  PiX,
} from "react-icons/pi";
import { confirmDialog } from "@/components/admin/Dialogs";
import Select from "@/components/admin/Select";
import { uploadAsset } from "@/lib/cms/upload";
import { pagesFromImages, type DesignImage, type DesignLayout } from "@/lib/design/fromAssets";

export interface LibraryAsset {
  id: string;
  kind: string;
  url: string;
  name: string | null;
  mimeType: string | null;
  size: number | null;
  width?: number | null;
  height?: number | null;
  createdAt: string;
  uses: number;
}

export interface PropertyFolder {
  id: string;
  title: string | null;
  /** Pavani: the project status (Off-Plan, On-Going, Ready). */
  listingType: string | null;
  /** Pavani: the free-text details line, for example "3 BR | 2 BA". */
  bedrooms: string | null;
  location: string | null;
  district: string | null;
  assetIds: string[];
  /** Not published yet (only a draft exists). */
  draft?: boolean;
}

export interface DesignOption {
  id: string;
  name: string;
  width: number;
  height: number;
}

export interface DistrictOption {
  id: string;
  name: string;
  county: string | null;
}

export interface StreetOption {
  id: string;
  name: string;
  district: string | null;
}

const FILE_FILTERS = [
  { key: "all", label: "All" },
  { key: "image", label: "Images" },
  { key: "loose", label: "Not on a listing" },
  { key: "pdf", label: "PDFs" },
  { key: "unused", label: "Unused" },
] as const;
const TYPE_FILTERS = [
  { key: "all", label: "All" },
  { key: "Off-Plan", label: "Off-plan" },
  { key: "On-Going", label: "On-going" },
  { key: "Ready", label: "Ready" },
  { key: "draft", label: "Drafts" },
] as const;
const SIZES = [
  { label: "Instagram post", width: 1080, height: 1080 },
  { label: "Instagram portrait", width: 1080, height: 1350 },
  { label: "Story or WhatsApp status", width: 1080, height: 1920 },
  { label: "Facebook post", width: 1200, height: 630 },
  { label: "LinkedIn post", width: 1200, height: 627 },
  { label: "Property flyer (A4)", width: 2480, height: 3508 },
];
const MAX_SELECTED = 60;
const MAX_UPLOAD = 40;
const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,application/pdf,.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** One "New media" notification for a whole upload session (the server checks the files and each person's settings). */
async function announceUploads(ids: string[]) {
  if (!ids.length) return;
  await fetch("/api/admin/library", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "added", ids: ids.slice(0, 100) }) }).catch(() => undefined);
}
const CHIP = "min-h-11 shrink-0 border px-3 text-xs";
const PRIMARY = "press inline-flex min-h-11 items-center justify-center gap-2 border border-[#a8323c] bg-[#82000d] px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[#faf8f4] transition-colors hover:bg-[#9a0a18] disabled:opacity-50";
const SECONDARY = "press inline-flex min-h-11 items-center justify-center gap-2 border border-white/20 px-4 text-xs text-white/80 transition-colors hover:border-white/40 hover:text-white disabled:opacity-40";
const FIELD = "mt-1.5 min-h-11 w-full min-w-0 border border-white/15 bg-transparent px-3 text-base text-white outline-none placeholder:text-white/30 focus:border-[#a8323c] sm:text-sm";

const sizeLabel = (bytes: number | null) => (!bytes ? "" : bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const isPhoto = (asset: LibraryAsset) => asset.kind === "sanity.imageAsset";
const thumb = (asset: LibraryAsset, w = 360, h = 270) => `${asset.url}?w=${w}&h=${h}&fit=crop&auto=format`;
const folderTitle = (folder: PropertyFolder) => folder.title?.trim() || "Untitled property";
const folderDetail = (folder: PropertyFolder) =>
  [folder.draft ? "Draft" : null, folder.bedrooms, folder.location || folder.district, folder.listingType].filter(Boolean).join(" · ");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Deletes files; anything still used on the site is skipped and reported. */
async function deleteFiles(ids: string[]) {
  const response = await fetch("/api/admin/library", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "delete", ids }) });
  const body = (await response.json().catch(() => ({}))) as { deleted?: string[]; skipped?: { id: string; reason: string }[]; error?: string };
  if (!response.ok && !body.deleted) throw new Error(body.error || "The files could not be deleted.");
  return { deleted: body.deleted ?? [], skipped: body.skipped ?? [] };
}

export type Assigned = { listingId: string; title: string; status: string | null; draft: boolean; assetIds: string[]; isNew: boolean };

/**
 * The Library. Three things people do here, each in one place:
 * - Upload: a window to add files, watch them upload, drop the wrong ones, then assign the photos to a property.
 * - Select: tick any photos or files in the grid, then assign them to a property, use them in a design, or delete them.
 * - Browse: by property (drafts included), or every file, with "Not on a listing" for photos still to be placed.
 */
export default function LibraryApp({ initial, properties, designs, districts = [], streets = [], canDesign, canListing = false }: {
  initial: LibraryAsset[];
  properties: PropertyFolder[];
  designs: DesignOption[];
  districts?: DistrictOption[];
  streets?: StreetOption[];
  canDesign: boolean;
  /** Has Content too, so photos can be put on a listing (Pavani's Content holders may also publish). */
  canListing?: boolean;
}) {
  const [assets, setAssets] = useState(initial);
  const [folderList, setFolderList] = useState(properties);
  const [view, setView] = useState<"properties" | "files">("properties");
  const [openFolder, setOpenFolder] = useState<string | null>(null);
  const [fileFilter, setFileFilter] = useState<(typeof FILE_FILTERS)[number]["key"]>("all");
  const [typeFilter, setTypeFilter] = useState<(typeof TYPE_FILTERS)[number]["key"]>("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [showDesign, setShowDesign] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [assigning, setAssigning] = useState<string[] | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const byId = useMemo(() => new Map(assets.map((asset) => [asset.id, asset])), [assets]);
  const onListing = useMemo(() => new Set(folderList.flatMap((folder) => folder.assetIds)), [folderList]);
  const term = search.trim().toLowerCase();
  const folders = useMemo(
    () =>
      folderList
        .map((folder) => ({ ...folder, photos: folder.assetIds.map((id) => byId.get(id)).filter((asset): asset is LibraryAsset => Boolean(asset)) }))
        .filter((folder) => folder.photos.length > 0)
        .filter((folder) => typeFilter === "all" || (typeFilter === "draft" ? folder.draft : folder.listingType === typeFilter))
        .filter((folder) => !term || `${folderTitle(folder)} ${folderDetail(folder)}`.toLowerCase().includes(term)),
    [folderList, byId, typeFilter, term]
  );
  const activeFolder = openFolder ? folders.find((folder) => folder.id === openFolder) ?? null : null;
  const files = useMemo(
    () =>
      assets.filter((asset) => {
        if (term && !(asset.name ?? "").toLowerCase().includes(term)) return false;
        if (fileFilter === "image") return isPhoto(asset);
        if (fileFilter === "loose") return isPhoto(asset) && !onListing.has(asset.id);
        if (fileFilter === "pdf") return asset.mimeType === "application/pdf";
        if (fileFilter === "unused") return asset.uses === 0;
        return true;
      }),
    [assets, fileFilter, term, onListing]
  );
  const shown = view === "files" ? files : activeFolder?.photos ?? [];
  const allSelected = shown.length > 0 && shown.every((asset) => selected.includes(asset.id));
  const selectedAssets = selected.map((id) => byId.get(id)).filter((asset): asset is LibraryAsset => Boolean(asset));
  const selectedPhotos = selectedAssets.filter(isPhoto);

  function flash(text: string) {
    setStatus(text);
    window.setTimeout(() => setStatus((current) => (current === text ? "" : current)), 4000);
  }

  function toggle(id: string) {
    setError("");
    setSelected((items) => {
      if (items.includes(id)) return items.filter((item) => item !== id);
      if (items.length >= MAX_SELECTED) {
        setError(`Select up to ${MAX_SELECTED} files at a time.`);
        return items;
      }
      return [...items, id];
    });
  }

  function toggleAll() {
    const ids = shown.map((asset) => asset.id);
    if (allSelected) return setSelected((items) => items.filter((id) => !ids.includes(id)));
    const next = [...new Set([...selected, ...ids])];
    if (next.length > MAX_SELECTED) setError(`Only the first ${MAX_SELECTED} files were selected.`);
    setSelected(next.slice(0, MAX_SELECTED));
  }

  // Files uploaded while the upload window is open; the team hears about them once, when it closes.
  const sessionUploads = useRef<string[]>([]);
  const addUploaded = useCallback((asset: LibraryAsset) => {
    sessionUploads.current.push(asset.id);
    setAssets((items) => [asset, ...items.filter((item) => item.id !== asset.id)]);
  }, []);
  useEffect(() => {
    if (showUpload) return;
    const ids = sessionUploads.current;
    sessionUploads.current = [];
    if (ids.length) void announceUploads(ids);
  }, [showUpload]);
  // Leaving the page with the window still open announces what was uploaded too.
  useEffect(() => () => void announceUploads(sessionUploads.current), []);
  const dropDeleted = useCallback((ids: string[]) => {
    const gone = new Set(ids);
    sessionUploads.current = sessionUploads.current.filter((id) => !gone.has(id));
    setAssets((items) => items.filter((item) => !gone.has(item.id)));
    setSelected((items) => items.filter((id) => !gone.has(id)));
  }, []);

  /** After photos are assigned: the property shows them, their use counts go up, and the selection clears. */
  const assigned = useCallback((result: Assigned) => {
    setFolderList((list) => {
      const existing = list.find((folder) => folder.id === result.listingId);
      if (existing) return list.map((folder) => (folder.id === result.listingId ? { ...folder, draft: result.draft && folder.draft, assetIds: [...new Set([...folder.assetIds, ...result.assetIds])] } : folder));
      return [{ id: result.listingId, title: result.title, listingType: result.status, bedrooms: null, location: null, district: null, assetIds: result.assetIds, draft: result.draft }, ...list];
    });
    const ids = new Set(result.assetIds);
    setAssets((items) => items.map((item) => (ids.has(item.id) ? { ...item, uses: item.uses + 1 } : item)));
    setSelected([]);
  }, []);

  async function removeSelected() {
    const ids = selected;
    if (!ids.length) return;
    const used = selectedAssets.filter((asset) => asset.uses > 0).length;
    if (!(await confirmDialog({ title: `Delete ${plural(ids.length, "file")}?`, body: `${used ? `${plural(used, "file")} ${used === 1 ? "is" : "are"} used on the website and will be kept. ` : ""}The others are deleted for good.`, confirmLabel: "Delete", danger: true }))) return;
    setError("");
    try {
      const { deleted, skipped } = await deleteFiles(ids);
      dropDeleted(deleted);
      flash(`${plural(deleted.length, "file")} deleted.${skipped.length ? ` ${plural(skipped.length, "file")} kept: ${skipped[0].reason}.` : ""}`);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  async function removeOne(asset: LibraryAsset) {
    if (!(await confirmDialog({ title: "Delete this file?", body: `${asset.name ?? "This file"} will be deleted for good.`, confirmLabel: "Delete", danger: true }))) return;
    setError("");
    try {
      const { deleted, skipped } = await deleteFiles([asset.id]);
      dropDeleted(deleted);
      if (skipped.length) setError(`Not deleted: ${skipped[0].reason}.`);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  const selectedImages: DesignImage[] = selectedPhotos.filter((asset) => asset.width && asset.height).map((asset) => ({ url: asset.url, width: asset.width!, height: asset.height!, name: asset.name }));

  return (
    <div className={selected.length ? "pb-28" : ""}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl">Library</h1>
          <p className="mt-1 text-sm text-white/55">Photos by property, plus every file used across the site.{canListing ? " Select photos to assign them to a listing." : ""}</p>
        </div>
        <button type="button" onClick={() => setShowUpload(true)} className={PRIMARY}>
          <PiUploadSimple size={15} aria-hidden="true" />
          Upload
        </button>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div className="flex border border-white/15" role="group" aria-label="Library view">
          {(["properties", "files"] as const).map((item) => (
            <button key={item} type="button" aria-pressed={view === item} onClick={() => { setView(item); setOpenFolder(null); }} className={`min-h-11 px-4 text-[10px] font-bold uppercase tracking-[0.14em] ${view === item ? "bg-[#82000d]/30 text-white" : "text-white/55"}`}>
              {item === "properties" ? "By property" : "All files"}
            </button>
          ))}
        </div>
        <div className="flex min-w-48 flex-1 items-center gap-2 border border-white/15 px-3 focus-within:border-[#a8323c]">
          <PiMagnifyingGlass size={15} className="text-white/40" aria-hidden="true" />
          <input aria-label="Search library" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={view === "properties" ? "Search properties" : "Search files"} className="focus-inside min-h-11 w-full min-w-0 bg-transparent text-sm outline-none" />
        </div>
        <div className="no-scrollbar flex max-w-full gap-1 overflow-x-auto" role="group" aria-label="Filter">
          {view === "properties"
            ? TYPE_FILTERS.map((item) => <button key={item.key} type="button" aria-pressed={typeFilter === item.key} onClick={() => setTypeFilter(item.key)} className={`${CHIP} ${typeFilter === item.key ? "border-[#a8323c] bg-[#82000d]/25" : "border-white/15 text-white/55"}`}>{item.label}</button>)
            : FILE_FILTERS.map((item) => <button key={item.key} type="button" aria-pressed={fileFilter === item.key} onClick={() => setFileFilter(item.key)} className={`${CHIP} ${fileFilter === item.key ? "border-[#a8323c] bg-[#82000d]/25" : "border-white/15 text-white/55"}`}>{item.label}</button>)}
        </div>
      </div>

      {status && <p role="status" className="mt-3 text-sm text-[#cea8aa]">{status}</p>}
      {error && <p role="alert" className="mt-3 border border-[#f0a08a]/40 bg-[#f0a08a]/10 p-3 text-sm text-[#f0a08a]">{error}</p>}

      {view === "properties" && !activeFolder ? (
        folders.length === 0 ? (
          <div className="mt-4 border border-white/10 bg-[#251e1a] px-6 py-12 text-center text-sm text-white/55">
            <p>No properties with photos here.</p>
            <button type="button" onClick={() => setShowUpload(true)} className="mt-3 min-h-11 underline underline-offset-4">Upload photos</button>
          </div>
        ) : (
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
            {folders.map((folder) => {
              const picked = folder.photos.filter((asset) => selected.includes(asset.id)).length;
              return (
                <li key={folder.id} className="min-w-0">
                  <button type="button" onClick={() => setOpenFolder(folder.id)} className="press block w-full border border-white/10 bg-[#251e1a] text-left hover:border-[#a8323c]">
                    <span className="relative block aspect-[4/3] overflow-hidden bg-white/5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={thumb(folder.photos[0], 420, 315)} alt="" loading="lazy" className="h-full w-full object-cover" />
                      <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 bg-[#1c1714]/85 px-1.5 py-0.5 text-[11px] tabular-nums">
                        <PiFolderSimple size={12} aria-hidden="true" />
                        {folder.photos.length}
                      </span>
                      {folder.draft && <span className="absolute right-1.5 top-1.5 border border-[#d1b97e]/60 bg-[#1c1714]/85 px-1.5 py-0.5 text-[11px] text-[#d1b97e]">Draft</span>}
                      {picked > 0 && <span className="absolute left-1.5 top-1.5 bg-[#82000d] px-1.5 py-0.5 text-[11px] tabular-nums">{picked} selected</span>}
                    </span>
                    <span className="block p-2">
                      <span className="block truncate text-sm">{folderTitle(folder)}</span>
                      <span className="mt-0.5 block truncate text-[11px] text-white/45">{folderDetail(folder) || "Property"}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            {activeFolder ? (
              <div className="flex min-w-0 items-center gap-2">
                <button type="button" aria-label="Back to properties" onClick={() => setOpenFolder(null)} className="flex h-11 w-11 shrink-0 items-center justify-center border border-white/15"><PiArrowLeft size={15} /></button>
                <div className="min-w-0">
                  <h2 className="truncate font-serif text-xl">{folderTitle(activeFolder)}</h2>
                  <p className="truncate text-xs text-white/45">{folderDetail(activeFolder)}</p>
                </div>
                {canListing && <Link href={`/admin/content/property/${encodeURIComponent(activeFolder.id)}`} className={`${SECONDARY} ml-1 shrink-0`}><PiArrowSquareOut size={14} aria-hidden="true" /> Open listing</Link>}
              </div>
            ) : (
              <p className="text-xs text-white/45">{plural(shown.length, "file")} · tick files to act on them</p>
            )}
            {shown.length > 0 && <button type="button" onClick={toggleAll} className="min-h-11 border border-white/20 px-3 text-xs">{allSelected ? "Clear these" : "Select all"}</button>}
          </div>
          {shown.length === 0 ? (
            <p className="mt-3 border border-white/10 bg-[#251e1a] px-6 py-12 text-center text-sm text-white/55">No files here.</p>
          ) : (
            <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
              {shown.map((asset) => {
                const on = selected.includes(asset.id);
                const preview = isPhoto(asset) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumb(asset)} alt={asset.name ?? ""} loading="lazy" className="h-full w-full object-cover" />
                ) : asset.mimeType === "application/pdf" ? <PiFilePdf size={34} className="text-[#f0a08a]" aria-hidden="true" /> : <PiFileText size={34} className="text-white/40" aria-hidden="true" />;
                return (
                  <li key={asset.id} className={`relative min-w-0 border bg-[#251e1a] ${on ? "border-[#a8323c] ring-2 ring-[#a8323c]/40" : "border-white/10"}`}>
                    <button type="button" role="checkbox" aria-checked={on} aria-label={`Select ${asset.name ?? "file"}`} onClick={() => toggle(asset.id)} className="absolute left-0 top-0 z-10 flex h-11 w-11 items-center justify-center">
                      <span className={`flex h-6 w-6 items-center justify-center border ${on ? "border-[#cea8aa] bg-[#82000d] text-[#faf8f4]" : "border-white/70 bg-[#1c1714]/70"}`}>{on && <PiCheck size={14} />}</span>
                    </button>
                    <button type="button" aria-label={`${on ? "Unselect" : "Select"} ${asset.name ?? "file"}`} onClick={() => toggle(asset.id)} className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-white/5">{preview}</button>
                    {isPhoto(asset) && !onListing.has(asset.id) && <span className="pointer-events-none absolute right-1.5 top-1.5 bg-[#1c1714]/85 px-1.5 py-0.5 text-[10px] text-white/70">Not on a listing</span>}
                    <div className="p-2">
                      <p className="truncate text-xs" title={asset.name ?? ""}>{asset.name ?? "Untitled"}</p>
                      <p className="mt-0.5 text-[11px] text-white/45">{sizeLabel(asset.size)}{asset.uses ? ` · used ${asset.uses}×` : " · unused"}</p>
                      <div className="mt-1 flex">
                        <a aria-label={`Open ${asset.name ?? "file"}`} href={asset.url} target="_blank" rel="noopener noreferrer" className="flex h-9 w-9 items-center justify-center text-white/60 hover:text-white"><PiArrowSquareOut size={15} /></a>
                        <button type="button" aria-label={`Copy link to ${asset.name ?? "file"}`} onClick={() => { void navigator.clipboard.writeText(asset.url); flash("Link copied."); }} className="flex h-9 w-9 items-center justify-center text-white/60 hover:text-white"><PiCopy size={15} /></button>
                        <a aria-label={`Download ${asset.name ?? "file"}`} href={`${asset.url}?dl=`} className="flex h-9 w-9 items-center justify-center text-white/60 hover:text-white"><PiDownloadSimple size={15} /></a>
                        {asset.uses === 0 && <button type="button" aria-label={`Delete ${asset.name ?? "file"}`} onClick={() => void removeOne(asset)} className="ml-auto flex h-9 w-9 items-center justify-center text-[#f0a08a]"><PiTrash size={15} /></button>}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {selected.length > 0 && (
        <div className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] left-0 right-0 z-40 border-t border-[#a8323c]/50 bg-[#251e1a] px-4 py-3 lg:bottom-0 lg:left-60 lg:pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <button type="button" aria-label="Clear selection" onClick={() => setSelected([])} className="flex h-11 w-11 shrink-0 items-center justify-center border border-white/15"><PiX size={15} /></button>
              <span className="truncate text-sm">{plural(selected.length, "file")} selected{selectedPhotos.length !== selected.length ? ` (${plural(selectedPhotos.length, "photo")})` : ""}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void removeSelected()} className={`${SECONDARY} !text-[#f0a08a]`}>
                <PiTrash size={15} aria-hidden="true" /> Delete
              </button>
              {canDesign && selectedImages.length > 0 && (
                <button type="button" onClick={() => setShowDesign(true)} className={SECONDARY}>
                  <PiPaintBrush size={15} aria-hidden="true" /> Use in design
                </button>
              )}
              {canListing && selectedPhotos.length > 0 && (
                <button type="button" onClick={() => setAssigning(selectedPhotos.map((asset) => asset.id))} className={PRIMARY}>
                  <PiHouseLine size={15} aria-hidden="true" /> Assign to a property
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {showUpload && (
        <UploadDialog
          canListing={canListing}
          listings={folderList}
          districts={districts}
          streets={streets}
          onUploaded={addUploaded}
          onDeleted={dropDeleted}
          onAssigned={(result) => { assigned(result); setView("properties"); setOpenFolder(result.listingId); }}
          onClose={(count) => { setShowUpload(false); if (count) { setView("files"); setFileFilter("all"); setOpenFolder(null); flash(`${plural(count, "file")} added to the Library.`); } }}
        />
      )}
      {assigning && (
        <Modal label="Assign photos to a property" onClose={() => setAssigning(null)}>
          <AssignForm
            photos={assigning.map((id) => byId.get(id)).filter((asset): asset is LibraryAsset => Boolean(asset))}
            listings={folderList}
            districts={districts}
            streets={streets}
            onRemove={(id) => { setAssigning((ids) => (ids ?? []).filter((item) => item !== id)); setSelected((ids) => ids.filter((item) => item !== id)); }}
            onAssigned={assigned}
            onDone={(listingId) => { setAssigning(null); if (listingId) { setView("properties"); setOpenFolder(listingId); } }}
          />
        </Modal>
      )}
      {canDesign && showDesign && <UseInDesign images={selectedImages} designs={designs} onClose={() => setShowDesign(false)} />}
    </div>
  );
}

/** A dialog shell: full height on phones, centred on wide screens, closes on Escape. */
function Modal({ label, onClose, wide = false, children }: { label: string; onClose: () => void; wide?: boolean; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A confirmation on top handles its own Escape.
      if (event.key === "Escape" && !document.querySelector("[data-dialog-cancel]")) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={label}>
      <div className={`flex max-h-dvh w-full flex-col overflow-hidden border border-white/10 bg-[#251e1a] sm:max-h-[92dvh] ${wide ? "max-w-3xl" : "max-w-xl"}`}>{children}</div>
    </div>
  );
}

type Item = { key: string; file: File; preview: string | null; state: "queued" | "uploading" | "done" | "failed" | "removed"; progress: number; asset?: LibraryAsset; error?: string; picked: boolean };

/**
 * Upload, review, assign. Files start uploading as soon as they are added, and each shows its progress. A wrong file
 * is removed with its × (deleted from the Library if it had already uploaded). Ticked photos then go to a property in
 * the same window; closing instead keeps everything uploaded in the Library.
 */
function UploadDialog({ canListing, listings, districts, streets, onUploaded, onDeleted, onAssigned, onClose }: {
  canListing: boolean;
  listings: PropertyFolder[];
  districts: DistrictOption[];
  streets: StreetOption[];
  onUploaded: (asset: LibraryAsset) => void;
  onDeleted: (ids: string[]) => void;
  onAssigned: (result: Assigned) => void;
  onClose: (uploadedCount: number) => void;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [step, setStep] = useState<"files" | "assign">("files");
  const [dragging, setDragging] = useState(false);
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  const input = useRef<HTMLInputElement>(null);
  const running = useRef(0);

  const patch = useCallback((key: string, change: Partial<Item>) => setItems((list) => list.map((item) => (item.key === key ? { ...item, ...change } : item))), []);

  // Two uploads at a time, in the order the files were added.
  useEffect(() => {
    const next = items.filter((item) => item.state === "queued").slice(0, Math.max(0, 2 - running.current));
    for (const item of next) {
      running.current += 1;
      patch(item.key, { state: "uploading", progress: 0 });
      const kind = item.file.type.startsWith("image/") ? "image" : "file";
      void (async () => {
        try {
          const uploaded = await uploadAsset(item.file, kind, (progress) => patch(item.key, { progress }));
          const size = kind === "image" ? await imageSize(item.file) : null;
          const asset: LibraryAsset = { id: uploaded.assetId, kind: kind === "image" ? "sanity.imageAsset" : "sanity.fileAsset", url: uploaded.url, name: uploaded.name ?? item.file.name, mimeType: item.file.type, size: item.file.size, width: size?.width, height: size?.height, createdAt: new Date().toISOString(), uses: 0 };
          // Removed while it was uploading: take it straight back out.
          if (itemsRef.current.find((current) => current.key === item.key)?.state === "removed") {
            await deleteFiles([asset.id]).catch(() => undefined);
          } else {
            onUploaded(asset);
            patch(item.key, { state: "done", progress: 100, asset });
          }
        } catch (failure) {
          patch(item.key, { state: "failed", error: failure instanceof Error ? failure.message : "Upload failed" });
        } finally {
          running.current -= 1;
          setItems((list) => [...list]);
        }
      })();
    }
  }, [items, onUploaded, patch]);

  useEffect(() => () => itemsRef.current.forEach((item) => item.preview && URL.revokeObjectURL(item.preview)), []);

  function add(files: FileList | File[] | null) {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    setItems((current) => {
      const room = MAX_UPLOAD - current.filter((item) => item.state !== "removed").length;
      return [
        ...current,
        ...list.slice(0, Math.max(0, room)).map((file) => ({ key: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 8)}`, file, preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : null, state: "queued" as const, progress: 0, picked: file.type.startsWith("image/") })),
      ];
    });
  }

  async function remove(item: Item) {
    if (item.state === "done" && item.asset) {
      try {
        const { deleted, skipped } = await deleteFiles([item.asset.id]);
        if (skipped.length) return patch(item.key, { error: `Kept: ${skipped[0].reason}` });
        onDeleted(deleted);
      } catch (failure) {
        return patch(item.key, { error: (failure as Error).message });
      }
    }
    patch(item.key, { state: "removed", picked: false });
  }

  const live = items.filter((item) => item.state !== "removed");
  const busy = live.some((item) => item.state === "queued" || item.state === "uploading");
  const done = live.filter((item) => item.state === "done");
  const donePhotos = done.filter((item) => item.asset && isPhoto(item.asset));
  const picked = donePhotos.filter((item) => item.picked).map((item) => item.asset!);

  async function close() {
    if (busy && !(await confirmDialog({ title: "Stop uploading?", body: "Files still uploading are cancelled. Files already uploaded stay in the Library.", confirmLabel: "Stop", cancelLabel: "Keep uploading" }))) return;
    items.forEach((item) => (item.state === "queued" || item.state === "uploading") && patch(item.key, { state: "removed" }));
    onClose(done.length);
  }

  if (step === "assign") {
    return (
      <Modal label="Assign photos to a property" onClose={() => setStep("files")}>
        <AssignForm
          photos={picked}
          listings={listings}
          districts={districts}
          streets={streets}
          onBack={() => setStep("files")}
          onRemove={(id) => setItems((list) => list.map((item) => (item.asset?.id === id ? { ...item, picked: false } : item)))}
          onAssigned={onAssigned}
          onDone={() => onClose(0)}
        />
      </Modal>
    );
  }

  return (
    <Modal label="Upload to the Library" onClose={() => void close()} wide>
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
        <div>
          <h2 className="font-serif text-2xl">Upload</h2>
          <p className="text-xs text-white/55">Photos, PDFs and Word files, up to {MAX_UPLOAD} at a time.</p>
        </div>
        <button type="button" aria-label="Close" onClick={() => void close()} className="flex h-11 w-11 items-center justify-center text-white/70"><PiX size={18} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <div
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => { event.preventDefault(); setDragging(false); add(event.dataTransfer.files); }}
          className={`flex flex-col items-center justify-center gap-2 border-2 border-dashed px-4 text-center ${live.length ? "py-5" : "py-14"} ${dragging ? "border-[#a8323c] bg-[#82000d]/15" : "border-white/20"}`}
        >
          <PiUploadSimple size={26} className="text-[#cea8aa]" aria-hidden="true" />
          <p className="text-sm">Drag files here, or</p>
          <button type="button" onClick={() => input.current?.click()} className={SECONDARY}>{live.length ? "Add more files" : "Choose files"}</button>
          <input ref={input} type="file" multiple accept={ACCEPT} className="sr-only" tabIndex={-1} onChange={(event) => { add(event.target.files); event.target.value = ""; }} />
        </div>

        {live.length > 0 && (
          <>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-white/55">
              <span>{done.length} of {live.length} uploaded{busy ? "…" : ""}{canListing && donePhotos.length ? ` · ${plural(picked.length, "photo")} ticked to assign` : ""}</span>
              {canListing && donePhotos.length > 0 && (
                <button type="button" className="min-h-9 underline underline-offset-4" onClick={() => { const all = picked.length === donePhotos.length; setItems((list) => list.map((item) => (item.state === "done" && item.asset && isPhoto(item.asset) ? { ...item, picked: !all } : item))); }}>
                  {picked.length === donePhotos.length ? "Untick all" : "Tick all"}
                </button>
              )}
            </div>
            <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {live.map((item) => {
                const photo = item.asset ? isPhoto(item.asset) : item.file.type.startsWith("image/");
                const canPick = canListing && item.state === "done" && photo;
                return (
                  <li key={item.key} className={`relative border bg-[#1c1714] ${item.picked && canPick ? "border-[#a8323c] ring-2 ring-[#a8323c]/40" : "border-white/10"}`}>
                    <button type="button" disabled={!canPick} onClick={() => patch(item.key, { picked: !item.picked })} aria-pressed={canPick ? item.picked : undefined} aria-label={canPick ? `${item.picked ? "Untick" : "Tick"} ${item.file.name}` : item.file.name} className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-white/5">
                      {item.preview ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.preview} alt="" className={`h-full w-full object-cover ${item.state === "done" ? "" : "opacity-60"}`} />
                      ) : item.file.type === "application/pdf" ? <PiFilePdf size={30} className="text-[#f0a08a]" aria-hidden="true" /> : <PiFileText size={30} className="text-white/40" aria-hidden="true" />}
                      {canPick && <span className={`absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center border ${item.picked ? "border-[#cea8aa] bg-[#82000d] text-[#faf8f4]" : "border-white/70 bg-[#1c1714]/70"}`}>{item.picked && <PiCheck size={14} />}</span>}
                      {(item.state === "uploading" || item.state === "queued") && (
                        <span className="absolute inset-x-2 bottom-2 h-1.5 overflow-hidden bg-white/20"><span className="block h-full bg-[#cea8aa] transition-[width]" style={{ width: `${item.state === "queued" ? 0 : item.progress}%` }} /></span>
                      )}
                    </button>
                    <button type="button" aria-label={`Remove ${item.file.name}`} onClick={() => void remove(item)} className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-[#1c1714]/85 text-[#faf8f4] hover:bg-[#82000d]"><PiX size={14} /></button>
                    <div className="p-1.5">
                      <p className="truncate text-[11px]" title={item.file.name}>{item.file.name}</p>
                      <p className={`truncate text-[11px] ${item.state === "failed" || item.error ? "text-[#f0a08a]" : "text-white/55"}`}>
                        {item.error ?? (item.state === "queued" ? "Waiting…" : item.state === "uploading" ? `${item.progress}%` : item.state === "done" ? "Uploaded" : "Failed")}
                      </p>
                      {item.state === "failed" && (
                        <button type="button" onClick={() => patch(item.key, { state: "queued", error: undefined, progress: 0 })} className="mt-0.5 inline-flex min-h-8 items-center gap-1 text-[11px] underline underline-offset-2"><PiArrowsClockwise size={11} aria-hidden="true" /> Try again</button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <p className="text-xs text-white/55">{done.length ? "Uploaded files are already in the Library." : "Nothing uploaded yet."}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void close()} className={SECONDARY}>{done.length ? "Keep in Library" : "Cancel"}</button>
          {canListing && (
            <button type="button" disabled={busy || !picked.length} onClick={() => setStep("assign")} className={PRIMARY}>
              <PiHouseLine size={15} aria-hidden="true" /> {busy ? "Uploading…" : `Assign ${picked.length ? plural(picked.length, "photo") : "photos"} to a property`}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

function imageSize(file: File) {
  return new Promise<{ width: number; height: number } | null>((resolve) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => { resolve({ width: image.naturalWidth, height: image.naturalHeight }); URL.revokeObjectURL(url); };
    image.onerror = () => { resolve(null); URL.revokeObjectURL(url); };
    image.src = url;
  });
}

function UseInDesign({ images, designs, onClose }: { images: DesignImage[]; designs: DesignOption[]; onClose: () => void }) {
  const [target, setTarget] = useState<"new" | "existing">("new");
  const [size, setSize] = useState(0);
  const [designId, setDesignId] = useState(designs[0]?.id ?? "");
  const [layout, setLayout] = useState<DesignLayout>("pages");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    setBusy(true);
    setError("");
    try {
      if (target === "new") {
        const choice = SIZES[size];
        const response = await fetch("/api/admin/studio/designs", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: `${choice.label} from library`, width: choice.width, height: choice.height, source: "library", pages: pagesFromImages(images, choice.width, choice.height, layout) }),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        window.location.assign(`/design-studio/${body.id}`);
        return;
      }
      const current = await fetch(`/api/admin/studio/designs/${designId}`, { cache: "no-store" });
      const design = await current.json();
      if (!current.ok) throw new Error(design.error);
      const saved = await fetch(`/api/admin/studio/designs/${designId}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: design.name, baseUpdatedAt: design.updatedAt, pages: [...design.pages, ...pagesFromImages(images, design.width, design.height, layout)] }),
      });
      const body = await saved.json().catch(() => ({}));
      if (!saved.ok) throw new Error(body.error);
      window.location.assign(`/design-studio/${designId}`);
    } catch (failure) {
      setBusy(false);
      setError(failure instanceof Error && failure.message ? failure.message : "The design could not be created.");
    }
  }

  const choiceClass = (on: boolean) => `min-h-11 border px-3 text-sm ${on ? "border-[#a8323c] bg-[#82000d]/25" : "border-white/15 text-white/60"}`;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" role="dialog" aria-modal="true" aria-label="Use photos in a design">
      <div className="max-h-dvh w-full max-w-md overflow-y-auto border border-white/10 bg-[#251e1a] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-2xl">Use in design</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="flex h-11 w-11 items-center justify-center text-white/70"><PiX size={18} /></button>
        </div>
        <p className="mt-1 text-sm text-white/55">{plural(images.length, "photo")} selected</p>

        <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label="Destination">
          <button type="button" aria-pressed={target === "new"} onClick={() => setTarget("new")} className={choiceClass(target === "new")}>New design</button>
          <button type="button" aria-pressed={target === "existing"} disabled={!designs.length} onClick={() => setTarget("existing")} className={`${choiceClass(target === "existing")} disabled:opacity-40`}>Existing design</button>
        </div>

        <label className="mt-4 block text-xs text-white/55">
          {target === "new" ? "Size" : "Design"}
          {target === "new" ? (
            <div className="mt-1.5"><Select value={String(size)} onChange={(next) => setSize(Number(next))} label="Size" options={SIZES.map((item, index) => ({ value: String(index), label: item.label, hint: `${item.width} × ${item.height}` }))} /></div>
          ) : (
            <div className="mt-1.5"><Select value={designId} onChange={setDesignId} label="Design" options={designs.map((item) => ({ value: item.id, label: item.name }))} /></div>
          )}
        </label>

        {images.length > 1 && (
          <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label="Layout">
            <button type="button" aria-pressed={layout === "pages"} onClick={() => setLayout("pages")} className={choiceClass(layout === "pages")}>One per page</button>
            <button type="button" aria-pressed={layout === "grid"} onClick={() => setLayout("grid")} className={choiceClass(layout === "grid")}>All on one page</button>
          </div>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-[#f0a08a]">{error}</p>}
        <button type="button" disabled={busy || !images.length} onClick={submit} className="press mt-5 min-h-12 w-full border border-[#a8323c] bg-[#82000d] text-[10px] font-bold uppercase tracking-[0.16em] text-[#faf8f4] disabled:opacity-50">
          {busy ? "Opening" : "Open in design studio"}
        </button>
      </div>
    </div>
  );
}

/** Pavani's Studio lists (property.status and property.propertyType). */
const STATUSES = ["Off-Plan", "On-Going", "Ready"] as const;
const PROPERTY_TYPES = [
  { value: "apartment", label: "Apartment" },
  { value: "penthouse", label: "Penthouse" },
  { value: "villa", label: "Villa" },
  { value: "townhouse", label: "Townhouse" },
  { value: "commercial", label: "Commercial" },
  { value: "land", label: "Land" },
  { value: "ranch", label: "Ranch" },
  { value: "farm", label: "Farm" },
];
const NO_ROOMS = new Set(["land", "commercial", "ranch", "farm"]);
const CURRENCIES = ["KSh", "USD", "EUR", "GBP"];

/**
 * Puts photos on a property: an existing listing (added to its gallery) or a new one with its status and details.
 * Any photo can be taken out of the set first. The listing is saved as a draft (Listings → Drafts) unless the person
 * publishes it. Ends on a short summary with links, not a page jump.
 */
function AssignForm({ photos, listings, districts, streets, onRemove, onBack, onAssigned, onDone }: {
  photos: LibraryAsset[];
  listings: PropertyFolder[];
  districts: DistrictOption[];
  streets: StreetOption[];
  onRemove: (id: string) => void;
  onBack?: () => void;
  onAssigned: (result: Assigned) => void;
  onDone: (listingId: string | null) => void;
}) {
  const [target, setTarget] = useState<"new" | "existing">(listings.length ? "existing" : "new");
  const [listingId, setListingId] = useState(listings[0]?.id ?? "");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("Ready");
  const [propertyType, setPropertyType] = useState("apartment");
  const [beds, setBeds] = useState("3");
  const [baths, setBaths] = useState("3");
  const [district, setDistrict] = useState("");
  const [street, setStreet] = useState("");
  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("KSh");
  const [size, setSize] = useState("");
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState<"draft" | "publish" | null>(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ id: string; title: string; published: boolean; notPublished: string | null; slug: string | null; count: number; isNew: boolean } | null>(null);

  const rooms = !NO_ROOMS.has(propertyType);
  const districtName = districts.find((item) => item.id === district)?.name;
  const typeLabel = PROPERTY_TYPES.find((item) => item.value === propertyType)?.label ?? "Property";
  const suggested = `${rooms && Number(beds) > 0 ? `${beds}-bedroom ` : ""}${typeLabel.toLowerCase()}${districtName ? ` in ${districtName}` : ""}`.replace(/^./, (letter) => letter.toUpperCase());
  const finalTitle = titleTouched ? title : suggested;
  const altFor = (index: number) => `${finalTitle}${photos.length > 1 ? `, photo ${index + 1}` : ""}`;
  const existing = listings.find((item) => item.id === listingId);
  const already = existing ? photos.filter((photo) => existing.assetIds.includes(photo.id)).length : 0;
  const districtStreets = streets.filter((item) => item.district === district);

  async function save(publish: boolean) {
    if (!photos.length) return setError("Keep at least one photo.");
    if (target === "new" && !finalTitle.trim()) return setError("Give the listing a title.");
    const adding = target === "existing" ? photos.filter((photo) => !existing?.assetIds.includes(photo.id)) : photos;
    if (target === "existing" && !adding.length) return setError("These photos are already on that listing.");
    setBusy(publish ? "publish" : "draft");
    setError("");
    try {
      const response = await fetch("/api/admin/library/listing", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          target === "existing"
            ? { listingId, publish, photos: adding.map((photo) => ({ assetId: photo.id, alt: existing?.title ?? undefined })) }
            : { publish, status, propertyType, title: finalTitle, district, street, price, currency, beds: rooms ? beds : "", baths: rooms ? baths : "", size, summary, photos: photos.map((photo, index) => ({ assetId: photo.id, alt: altFor(index) })) }
        ),
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; id?: string; published?: boolean; notPublished?: string | null; slug?: string | null; error?: string };
      if (!response.ok || !body.ok || !body.id) throw new Error(body.error || "The photos could not be assigned.");
      const name = target === "existing" ? folderTitle(existing!) : finalTitle;
      onAssigned({ listingId: body.id, title: name, status: target === "existing" ? existing?.listingType ?? null : status, draft: !body.published, assetIds: adding.map((photo) => photo.id), isNew: target === "new" });
      setResult({ id: body.id, title: name, published: Boolean(body.published), notPublished: body.notPublished ?? null, slug: body.slug ?? null, count: adding.length, isNew: target === "new" });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The photos could not be assigned.");
    } finally {
      setBusy(null);
    }
  }

  const choice = (on: boolean) => `min-h-11 border px-3 text-sm ${on ? "border-[#a8323c] bg-[#82000d]/25 text-white" : "border-white/15 text-white/65"}`;
  const label = "block text-xs font-medium text-white/65";

  if (result) {
    return (
      <div className="p-6">
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#7fd0a0]/15 text-[#7fd0a0]"><PiCheck size={20} /></div>
        <h2 className="mt-3 font-serif text-2xl">{result.published ? "Published" : "Saved as a draft"}</h2>
        <p className="mt-1 text-sm text-white/70">
          {plural(result.count, "photo")} {result.isNew ? "in the new listing" : "added to"} “{result.title}”.
          {!result.published && " It is under Listings → Drafts until it is published."}
        </p>
        {result.notPublished && <p className="mt-2 border border-[#d1b97e]/50 bg-[#d1b97e]/10 p-3 text-sm text-[#e8d6a8]">Not published yet: {result.notPublished} Finish it in the listing editor, then publish.</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href={`/admin/content/property/${encodeURIComponent(result.id)}`} className={PRIMARY}><PiArrowSquareOut size={15} aria-hidden="true" /> Open the listing</Link>
          {result.published && result.slug && <a href={`/properties/${encodeURIComponent(result.slug)}`} target="_blank" rel="noopener" className={SECONDARY}>See it on the website</a>}
          {!result.published && <Link href="/admin/content/property?status=draft" className={SECONDARY}>See drafts</Link>}
          <button type="button" onClick={() => onDone(result.id)} className={SECONDARY}>Back to the Library</button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-5 py-3">
        <div className="flex min-w-0 items-center gap-2">
          {onBack && <button type="button" aria-label="Back to the uploads" onClick={onBack} className="flex h-10 w-10 shrink-0 items-center justify-center border border-white/15"><PiArrowLeft size={15} /></button>}
          <div className="min-w-0">
            <h2 className="truncate font-serif text-2xl">Assign to a property</h2>
            <p className="text-xs text-white/55">{plural(photos.length, "photo")}. Take out any that do not belong with ×.</p>
          </div>
        </div>
        <button type="button" aria-label="Close" onClick={() => onDone(null)} className="flex h-11 w-11 shrink-0 items-center justify-center text-white/70"><PiX size={18} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {photos.map((photo) => (
            <li key={photo.id} className="relative shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumb(photo, 200, 150)} alt="" className="h-20 w-[6.5rem] object-cover" />
              <button type="button" aria-label={`Take out ${photo.name ?? "photo"}`} onClick={() => onRemove(photo.id)} className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-[#1c1714]/85 text-[#faf8f4] hover:bg-[#82000d]"><PiX size={12} /></button>
            </li>
          ))}
          {!photos.length && <li className="text-sm text-[#f0a08a]">No photos left. Go back and tick some.</li>}
        </ul>

        <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label="Which property">
          <button type="button" aria-pressed={target === "existing"} disabled={!listings.length} onClick={() => setTarget("existing")} className={`${choice(target === "existing")} disabled:opacity-40`}>An existing listing</button>
          <button type="button" aria-pressed={target === "new"} onClick={() => setTarget("new")} className={choice(target === "new")}><PiPlus size={13} className="mr-1 inline" aria-hidden="true" />A new listing</button>
        </div>

        {target === "existing" ? (
          <div className="mt-4">
            <span className={label}>Listing</span>
            <div className="mt-1.5"><Select value={listingId} onChange={setListingId} label="Listing" options={listings.map((item) => ({ value: item.id, label: folderTitle(item), hint: folderDetail(item) }))} /></div>
            <p className="mt-2 text-xs text-white/55">
              The photos go after its current ones in the gallery{existing?.draft ? ". This listing is a draft" : ""}.{already ? ` ${plural(already, "photo")} ${already === 1 ? "is" : "are"} already on it and will be skipped.` : ""}
            </p>
          </div>
        ) : (
          <div className="mt-4 grid gap-4">
            <div>
              <span className={label}>Project status</span>
              <div className="mt-1.5 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Project status">
                {STATUSES.map((item) => (
                  <button key={item} type="button" role="radio" aria-checked={status === item} onClick={() => setStatus(item)} className={choice(status === item)}>{item}</button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className={label}>Type of property</span>
                <div className="mt-1.5"><Select value={propertyType} onChange={setPropertyType} label="Type of property" options={PROPERTY_TYPES} /></div>
              </div>
              <div>
                <span className={label}>District</span>
                <div className="mt-1.5"><Select value={district} onChange={(next) => { setDistrict(next); setStreet(""); }} label="District" options={[{ value: "", label: "Choose…" }, ...districts.map((item) => ({ value: item.id, label: item.name, hint: item.county ?? undefined }))]} /></div>
              </div>
            </div>
            {rooms && (
              <div className="grid grid-cols-2 gap-3">
                <label className={label}>Bedrooms<input inputMode="numeric" value={beds} onChange={(event) => setBeds(event.target.value.replace(/[^0-9]/g, "").slice(0, 2))} className={FIELD} /></label>
                <label className={label}>Bathrooms<input inputMode="numeric" value={baths} onChange={(event) => setBaths(event.target.value.replace(/[^0-9]/g, "").slice(0, 2))} className={FIELD} /></label>
              </div>
            )}
            <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
              <label className={label}>
                Price
                <input inputMode="numeric" value={price} onChange={(event) => setPrice(event.target.value.replace(/[^0-9,]/g, ""))} placeholder="For example 45,000,000" className={FIELD} />
              </label>
              <div>
                <span className={label}>Currency</span>
                <div className="mt-1.5"><Select value={currency} onChange={setCurrency} label="Currency" options={CURRENCIES.map((item) => ({ value: item, label: item }))} /></div>
              </div>
            </div>
            <label className={label}>
              Size (optional)
              <input value={size} maxLength={60} onChange={(event) => setSize(event.target.value)} placeholder="e.g. 2,500 sq. ft. or 0.5 Acres" className={FIELD} />
            </label>
            <label className={label}>
              Title
              <input value={finalTitle} maxLength={120} onChange={(event) => { setTitle(event.target.value); setTitleTouched(true); }} className={FIELD} />
            </label>
            {district && districtStreets.length > 0 && (
              <div>
                <span className={label}>Street (optional)</span>
                <div className="mt-1.5"><Select value={street} onChange={setStreet} label="Street" options={[{ value: "", label: "No street" }, ...districtStreets.map((item) => ({ value: item.id, label: item.name }))]} /></div>
              </div>
            )}
            <label className={label}>
              Short summary (optional)
              <textarea value={summary} maxLength={400} rows={2} onChange={(event) => setSummary(event.target.value)} className={`${FIELD} py-2`} />
            </label>
            <p className="text-xs text-white/55">The web address is made from the title, and the county follows the district. The first photo is the main image, and the photos are described as “{altFor(0)}” for search engines and screen readers.</p>
          </div>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-[#f0a08a]">{error}</p>}
      </div>
      <div className="border-t border-white/10 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <p className="mb-2 text-sm text-white/80">{target === "existing" ? "Save the listing with these photos as a draft, or publish it now?" : "Publish the new listing now, or keep it as a draft?"}</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={busy !== null || !photos.length} onClick={() => void save(false)} className={`${SECONDARY} min-h-12`}>{busy === "draft" ? "Saving…" : "Save as draft"}</button>
          <button type="button" disabled={busy !== null || !photos.length} onClick={() => void save(true)} className={`${PRIMARY} min-h-12`}>{busy === "publish" ? "Publishing…" : "Publish"}</button>
        </div>
        {target === "new" && !district && <p className="mt-2 text-xs text-white/55">Publishing needs a district. Without one it is saved as a draft to finish later.</p>}
      </div>
    </>
  );
}
