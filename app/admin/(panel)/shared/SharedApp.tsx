"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  PiArrowLeft,
  PiBuildings,
  PiCheck,
  PiCheckSquare,
  PiFolderSimple,
  PiFolderSimplePlus,
  PiHandshake,
  PiMagnifyingGlass,
  PiPaperPlaneTilt,
  PiPlus,
  PiShareNetwork,
  PiSignOut,
  PiTrash,
  PiX,
} from "react-icons/pi";
import { Avatar, AvatarStack, type AvatarPerson } from "@/components/admin/Avatars";
import { confirmDialog } from "@/components/admin/Dialogs";
import type { PersonOption } from "@/components/admin/Pickers";
import { formatBytes } from "@/lib/clientMedia";
import type { InboxCollection, InboxItem } from "@/lib/inbox";
import { AddSheet, GroupSheet, ShareSheet, primaryButton, quietButton, type GroupChoice } from "./sheets";
import Thumb, { domainOf, titleOf } from "./Thumb";
import { api, readIncoming, releaseIncoming, saveAll, type Pending } from "./upload";
import Viewer from "./Viewer";

type Filter = "all" | "link" | "media" | "document" | "text";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "link", label: "Links" },
  { id: "media", label: "Photos & video" },
  { id: "document", label: "Documents" },
  { id: "text", label: "Notes" },
];

const GroupIcon = ({ kind, size }: { kind: InboxCollection["kind"]; size: number }) =>
  kind === "property" ? <PiBuildings size={size} aria-hidden="true" /> : kind === "deal" ? <PiHandshake size={size} aria-hidden="true" /> : <PiFolderSimple size={size} aria-hidden="true" />;

/** Sheet titles stay to two lines on a phone. */
const clipTitle = (text: string) => (text.length > 60 ? `${text.slice(0, 57).trimEnd()}…` : text);

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** coEdits: the server-rendered "Invited to edit" list, shown under the grid on the main view. */
export default function SharedApp({ coEdits }: { coEdits?: React.ReactNode }) {
  const router = useRouter();
  const params = useSearchParams();
  const [items, setItems] = useState<InboxItem[]>([]);
  const [collections, setCollections] = useState<InboxCollection[]>([]);
  const [people, setPeople] = useState<PersonOption[]>([]);
  const [me, setMe] = useState("");
  const [storage, setStorage] = useState(false);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [progress, setProgress] = useState("");
  const [adding, setAdding] = useState(false);
  const [sharing, setSharing] = useState<{ itemIds?: string[]; collectionId?: string } | null>(null);
  const [grouping, setGrouping] = useState<{ itemIds: string[]; edit?: InboxCollection } | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const handledIncoming = useRef<string | null>(null);
  const handledItem = useRef<string | null>(null);

  const groupId = params.get("group");
  const group = collections.find((item) => item.id === groupId) ?? null;
  const viewing = items.find((item) => item.id === viewingId) ?? null;

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/inbox", { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();
      setItems(data.items);
      setCollections(data.collections);
      setPeople(data.people);
      setMe(data.me);
      setStorage(Boolean(data.storage));
      setState("ready");
    } catch {
      setState((current) => (current === "ready" ? current : "failed"));
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [load]);

  const byEmail = useMemo(() => new Map(people.map((person) => [person.email, person])), [people]);
  const personFor = useCallback((email: string): AvatarPerson => byEmail.get(email) ?? { email, name: email.split("@")[0] }, [byEmail]);

  const run = useCallback(
    async (pending: Pending, collectionId: string | null) => {
      const id = toast.loading("Saving to Shared");
      try {
        const count = await saveAll(pending, collectionId, storage, (text) => {
          setProgress(text);
          toast.loading(text, { id });
        });
        toast.success(count === 1 ? "Saved to Shared" : `${count} items saved to Shared`, { id });
        await load();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "That could not be saved.", { id });
        await load();
        throw error;
      } finally {
        setProgress("");
      }
    },
    [load, storage]
  );

  // Things shared from the phone arrive through the service worker (or the server fallback).
  useEffect(() => {
    const incoming = params.get("incoming");
    if (!incoming || state !== "ready" || handledIncoming.current === incoming) return;
    handledIncoming.current = incoming;
    const clear = () => router.replace("/admin/shared", { scroll: false });
    if (incoming === "failed") {
      toast.error("Some of that share could not be received. Share it again.");
      clear();
      return;
    }
    if (incoming === "saved") {
      toast.success("Saved to Shared");
      clear();
      return;
    }
    (async () => {
      try {
        const pending = await readIncoming(incoming);
        if (!pending) {
          toast.message("That share was already saved.");
          return;
        }
        await run(pending, null);
        await releaseIncoming(incoming);
      } catch {
        // run() has shown why; the worker keeps the files for a retry until its daily sweep.
      } finally {
        clear();
      }
    })();
  }, [params, router, run, state]);

  // A notification links to /admin/shared?item=<id>: open that item once it has loaded.
  useEffect(() => {
    const id = params.get("item");
    if (!id || state !== "ready" || handledItem.current === id) return;
    handledItem.current = id;
    const timer = setTimeout(() => {
      if (items.some((item) => item.id === id)) setViewingId(id);
      else toast.message("That item is no longer shared with you.");
    }, 0);
    return () => clearTimeout(timer);
  }, [params, state, items]);

  const closeViewer = () => {
    setViewingId(null);
    if (params.get("item")) router.replace(groupId ? `/admin/shared?group=${groupId}` : "/admin/shared", { scroll: false });
  };

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return items.filter((item) => {
      if (groupId && item.collectionId !== groupId) return false;
      if (filter === "media" && !["image", "video"].includes(item.kind)) return false;
      if (filter === "document" && !["document", "audio"].includes(item.kind)) return false;
      if ((filter === "link" || filter === "text") && item.kind !== filter) return false;
      if (!term) return true;
      return [item.title, item.text, item.url, item.fileName, item.preview.title, item.preview.description, item.preview.siteName].some((value) => value?.toLowerCase().includes(term));
    });
  }, [items, filter, query, groupId]);

  const toggle = (id: string) => setSelected((list) => (list.includes(id) ? list.filter((one) => one !== id) : [...list, id]));
  const stopSelecting = useCallback(() => {
    setSelecting(false);
    setSelected([]);
  }, []);

  useEffect(() => {
    if (!selecting) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("[role=dialog]")) stopSelecting();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selecting, stopSelecting]);

  /** Only the person who added something can share, group or delete it. */
  const ownedOf = (ids: string[], verb: string) => {
    const mine = ids.filter((id) => items.find((item) => item.id === id)?.owner === me);
    if (!mine.length) toast.error(`You can only ${verb} things you added.`);
    else if (mine.length < ids.length) toast.message(`${plural(ids.length - mine.length, "item")} added by others ${ids.length - mine.length === 1 ? "was" : "were"} left out.`);
    return mine;
  };

  async function remove(ids: string[]) {
    const mine = ownedOf(ids, "delete");
    if (!mine.length) return;
    const ok = await confirmDialog({
      title: mine.length === 1 ? "Delete this item?" : `Delete ${mine.length} items?`,
      body: "It is removed for everyone it was shared with.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await api({ op: "delete", ids: mine });
      toast.success(mine.length === 1 ? "Deleted" : `${mine.length} items deleted`);
      setViewingId(null);
      stopSelecting();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That could not be deleted.");
    }
    await load();
  }

  async function leave(target: { itemId?: string; collectionId?: string }, label: string) {
    const ok = await confirmDialog({ title: `Remove ${label} from your Shared?`, body: "The owner keeps it. They can share it with you again.", confirmLabel: "Remove" });
    if (!ok) return;
    try {
      await api({ op: "unshare", email: me, ...target });
      toast.success("Removed from your Shared");
      setViewingId(null);
      if (target.collectionId) router.push("/admin/shared");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That did not work.");
    }
    await load();
  }

  const startShare = (ids: string[]) => {
    const mine = ownedOf(ids, "share");
    if (mine.length) setSharing({ itemIds: mine });
  };
  const startGroup = (ids: string[]) => {
    const mine = ownedOf(ids, "group");
    if (mine.length) setGrouping({ itemIds: mine });
  };

  async function saveGroup(choice: GroupChoice) {
    if (!grouping) return;
    if (choice.existingId) {
      await api({ op: "move", ids: grouping.itemIds, collectionId: choice.existingId });
      toast.success(`Added to ${collections.find((one) => one.id === choice.existingId)?.name ?? "the group"}`);
    } else {
      const { id } = await api<{ id: string }>({ op: "collection.save", ...choice.fields, id: grouping.edit?.id, itemIds: grouping.itemIds });
      toast.success(grouping.edit ? "Group updated" : "Group created");
      if (!grouping.edit) router.push(`/admin/shared?group=${id}`);
    }
    setGrouping(null);
    stopSelecting();
    await load();
  }

  const shareCurrent = sharing?.collectionId ? group?.sharedWith ?? [] : sharing?.itemIds?.length === 1 ? items.find((item) => item.id === sharing.itemIds![0])?.sharedWith ?? [] : [];
  const shareWhat = sharing?.collectionId
    ? `“${clipTitle(group?.name ?? "this group")}”`
    : sharing?.itemIds?.length === 1
      ? `“${clipTitle(titleOf(items.find((item) => item.id === sharing.itemIds![0]) ?? ({ preview: {}, kind: "text" } as InboxItem)))}”`
      : plural(sharing?.itemIds?.length ?? 0, "item");

  const filesFrom = (event: React.DragEvent) => event.dataTransfer.types.includes("Files");

  return (
    <div
      className="relative"
      onDragEnter={(event) => {
        if (!filesFrom(event)) return;
        event.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (filesFrom(event)) event.preventDefault();
      }}
      onDragLeave={(event) => {
        if (!filesFrom(event)) return;
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) setDragging(false);
      }}
      onDrop={(event) => {
        dragDepth.current = 0;
        setDragging(false);
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        if (!storage) {
          toast.error("File storage is not set up yet, so files cannot be saved.");
          return;
        }
        void run({ files: [...event.dataTransfer.files] }, groupId).catch(() => undefined);
      }}
    >
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center border-2 border-dashed border-[#cea8aa] bg-[#1c1714]/85">
          <p className="font-serif text-2xl">{storage ? `Drop to save${group ? ` to ${group.name}` : " to Shared"}` : "File storage is not set up yet"}</p>
        </div>
      )}

      {group ? (
        <header>
          <Link href="/admin/shared" className="press inline-flex min-h-11 items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#cea8aa]">
            <PiArrowLeft size={13} aria-hidden="true" /> All shared
          </Link>
          <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="inline-flex max-w-full items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">
                <GroupIcon kind={group.kind} size={13} />
                <span className="truncate">
                  {group.kind === "property" ? "Property" : group.kind === "deal" ? "Deal" : "Group"}
                  {group.propertyTitle && group.propertyTitle !== group.name ? ` · ${group.propertyTitle}` : ""}
                  {group.dealRef && group.dealRef !== group.name ? ` · ${group.dealRef}` : ""}
                </span>
              </p>
              <h1 className="mt-1 break-words font-serif text-3xl">{group.name}</h1>
              <p className="mt-1 text-sm text-white/55">
                {plural(group.count, "item")}
                {group.owner !== me ? ` · from ${personFor(group.owner).name}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {group.sharedWith.length > 0 && <AvatarStack people={group.sharedWith.map(personFor)} />}
              {group.owner === me ? (
                <>
                  <button type="button" onClick={() => setSharing({ collectionId: group.id })} className={primaryButton}>
                    <PiShareNetwork size={15} aria-hidden="true" /> Share
                  </button>
                  <button type="button" onClick={() => setGrouping({ itemIds: [], edit: group })} className={quietButton}>
                    Edit
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => void leave({ collectionId: group.id }, "this group")} className={quietButton}>
                  <PiSignOut size={15} aria-hidden="true" /> Leave
                </button>
              )}
            </div>
          </div>
        </header>
      ) : (
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-serif text-3xl">Shared</h1>
            <p className="mt-1 max-w-xl text-sm text-white/55">Links, photos and documents you share from your phone, grouped by property or deal.</p>
          </div>
          <button type="button" onClick={() => setAdding(true)} className={`${primaryButton} max-sm:hidden`}>
            <PiPlus size={15} aria-hidden="true" /> Add
          </button>
        </header>
      )}

      {!group && groupId && state === "ready" && (
        <p className="mt-4 border border-white/10 px-3 py-2.5 text-sm text-white/60">That group is not shared with you any more.</p>
      )}

      {!group && collections.length > 0 && (
        <section aria-label="Groups" className="mt-6">
          <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1 lg:mx-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0 xl:grid-cols-4">
            {collections.map((item) => (
              <li key={item.id} className="w-60 shrink-0 snap-start lg:w-auto">
                <Link href={`/admin/shared?group=${item.id}`} className="press group flex h-full flex-col justify-between gap-3 border border-white/10 bg-[#251e1a] p-4 transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-white/25 motion-reduce:hover:translate-y-0">
                  <span className="flex items-center justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center bg-white/[0.06] text-[#cea8aa]">
                      <GroupIcon kind={item.kind} size={18} />
                    </span>
                    {item.sharedWith.length > 0 && <AvatarStack people={item.sharedWith.map(personFor)} max={3} size={22} />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{item.name}</span>
                    <span className="block truncate text-xs text-white/45">
                      {plural(item.count, "item")}
                      {item.propertyTitle && item.propertyTitle !== item.name ? ` · ${item.propertyTitle}` : ""}
                      {item.owner !== me ? ` · ${personFor(item.owner).name}` : ""}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 -mx-4 mt-5 border-b border-white/5 bg-[#1c1714]/92 px-4 py-2 backdrop-blur-md lg:top-0 lg:mx-0 lg:px-0">
        <div className="flex items-center gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 border border-white/15 px-3 focus-within:border-[#a8323c]">
            <PiMagnifyingGlass size={15} aria-hidden="true" className="shrink-0 text-white/40" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search titles, sites and notes"
              aria-label="Search shared items"
              enterKeyHint="search"
              className="min-h-11 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-white/30 sm:text-sm"
            />
          </label>
          <button
            type="button"
            aria-pressed={selecting}
            onClick={() => (selecting ? stopSelecting() : setSelecting(true))}
            className={`press inline-flex min-h-11 shrink-0 items-center gap-2 border px-3 text-[10px] font-bold uppercase tracking-[0.14em] transition-colors ${selecting ? "border-[#cea8aa] text-[#cea8aa]" : "border-white/15 text-white/70 hover:text-white"}`}
          >
            <PiCheckSquare size={15} aria-hidden="true" /> {selecting ? "Done" : "Select"}
          </button>
        </div>
        <nav aria-label="Filter shared items" className="no-scrollbar -mx-4 mt-2 flex gap-1.5 overflow-x-auto overscroll-x-contain px-4 lg:mx-0 lg:px-0">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
              className={`min-h-9 shrink-0 border px-3 text-[10px] font-bold uppercase tracking-[0.14em] transition-colors ${filter === item.id ? "border-[#a8323c] bg-[#82000d]/25 text-white" : "border-white/12 text-white/50 hover:text-white/80"}`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>

      {progress && (
        <p role="status" className="mt-4 border border-[#a8323c]/40 bg-[#82000d]/10 px-3 py-2 text-sm tabular-nums text-[#cea8aa]">
          {progress}
        </p>
      )}

      {state === "loading" ? (
        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4" aria-hidden="true">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className="aspect-[4/5] animate-pulse bg-white/[0.04] motion-reduce:animate-none" />
          ))}
        </div>
      ) : state === "failed" ? (
        <div className="mt-5 border border-dashed border-white/15 px-6 py-14 text-center">
          <h2 className="font-serif text-2xl">Shared could not be loaded</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-white/55">Check your connection, then try again.</p>
          <button type="button" onClick={() => { setState("loading"); void load(); }} className={`${quietButton} mt-5`}>
            Try again
          </button>
        </div>
      ) : visible.length === 0 ? (
        <div className="mt-5 border border-dashed border-white/15 px-6 py-14 text-center">
          <PiShareNetwork size={30} aria-hidden="true" className="mx-auto text-[#cea8aa]" />
          <h2 className="mt-3 font-serif text-2xl">{items.length && (query || filter !== "all") ? "Nothing matches" : group ? "This group is empty" : "Share anything to Pavani"}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-white/55">
            {items.length && (query || filter !== "all")
              ? "Try another filter or search."
              : group
                ? "Add links, photos or documents, or drop files here."
                : "Install Pavani Workspace on your phone, then use Share in any app and pick Pavani. Links, photos, videos and documents land here with a preview. You can also drop files on this page."}
          </p>
          <button type="button" onClick={() => setAdding(true)} className={`${quietButton} mt-5`}>
            <PiPlus size={14} aria-hidden="true" /> Add something
          </button>
        </div>
      ) : (
        <ul className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {visible.map((item) => {
            const on = selected.includes(item.id);
            const owner = personFor(item.owner);
            const title = titleOf(item);
            return (
              <li key={item.id} className="min-w-0">
                <article className={`group relative flex h-full flex-col border bg-[#251e1a] transition-[border-color,transform] duration-200 ${on ? "border-[#cea8aa]" : "border-white/10 hover:-translate-y-0.5 hover:border-white/25 motion-reduce:hover:translate-y-0"}`}>
                  <button
                    type="button"
                    onClick={() => (selecting ? toggle(item.id) : setViewingId(item.id))}
                    aria-pressed={selecting ? on : undefined}
                    aria-label={selecting ? `Select ${title}` : `Open ${title}`}
                    className="press block text-left after:absolute after:inset-0 after:content-['']"
                  >
                    <Thumb item={item} />
                  </button>
                  {selecting && (
                    <span aria-hidden="true" className={`pointer-events-none absolute left-2 top-2 flex h-6 w-6 items-center justify-center border transition-colors ${on ? "border-[#cea8aa] bg-[#82000d] text-white" : "border-white/60 bg-[#1c1714]/70"}`}>
                      {on && <PiCheck size={14} />}
                    </span>
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-1 p-3">
                    {/* An untitled note already shows its text above; a "Note" label would only repeat it. */}
                    {!(item.kind === "text" && !item.title) && <p className="line-clamp-2 break-words text-sm font-medium leading-snug">{title}</p>}
                    {item.kind === "link" && item.preview.description && <p className="line-clamp-2 text-xs leading-relaxed text-white/45">{item.preview.description}</p>}
                    {item.kind === "link" && !item.preview.description && !item.preview.title && <p className="truncate text-xs text-white/45">{domainOf(item.url)}</p>}
                    {item.kind !== "link" && item.kind !== "text" && item.size ? <p className="text-xs tabular-nums text-white/40">{formatBytes(item.size)}</p> : null}
                    <div className="mt-auto flex items-center justify-between gap-2 pt-2">
                      <span className="flex min-w-0 items-center gap-1.5 text-[10px] uppercase tracking-[0.1em] text-white/35">
                        {item.owner !== me && <Avatar person={owner} size={16} ring={false} />}
                        <span className="truncate">{item.owner !== me ? owner.name : new Date(item.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                      </span>
                      {item.sharedWith.length > 0 && <AvatarStack people={item.sharedWith.map(personFor)} max={3} size={20} />}
                    </div>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}

      {!group && coEdits ? <div className="mt-10">{coEdits}</div> : null}

      {/* Floating add on phones, above the bottom navigation. */}
      {!selecting && (
        <button
          type="button"
          onClick={() => setAdding(true)}
          aria-label="Add to Shared"
          className="press fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-[#82000d] text-white shadow-[0_12px_30px_-6px_rgba(130,0,13,0.7)] sm:hidden"
        >
          <PiPlus size={24} aria-hidden="true" />
        </button>
      )}

      {selecting && (
        <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 px-3 lg:bottom-6 lg:left-auto lg:right-8">
          <div role="toolbar" aria-label="Selected items" className="mx-auto flex max-w-xl items-center gap-0.5 border border-white/15 bg-[#2c2420]/95 p-1.5 shadow-[0_18px_50px_-12px_rgba(0,0,0,0.7)] backdrop-blur-xl">
            <span className="whitespace-nowrap px-2 text-sm tabular-nums" aria-live="polite">{selected.length} selected</span>
            <span className="flex-1" />
            <button type="button" disabled={!selected.length} onClick={() => startGroup(selected)} className="press inline-flex min-h-11 items-center gap-1.5 px-2.5 text-xs disabled:opacity-40 sm:px-3">
              <PiFolderSimplePlus size={16} aria-hidden="true" /> Group
            </button>
            <button type="button" disabled={!selected.length} onClick={() => startShare(selected)} className="press inline-flex min-h-11 items-center gap-1.5 px-2.5 text-xs disabled:opacity-40 sm:px-3">
              <PiPaperPlaneTilt size={16} aria-hidden="true" /> Share
            </button>
            <button type="button" disabled={!selected.length} onClick={() => void remove(selected)} aria-label="Delete selected" className="press inline-flex min-h-11 min-w-11 items-center justify-center text-[#f0a08a] disabled:opacity-40">
              <PiTrash size={16} aria-hidden="true" />
            </button>
            <button type="button" onClick={stopSelecting} aria-label="Cancel selection" className="press inline-flex min-h-11 min-w-11 items-center justify-center text-white/60">
              <PiX size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <AddSheet open={adding} onOpenChange={setAdding} storage={storage} onSave={(pending) => run(pending, groupId)} />

      {sharing && (
        <ShareSheet
          people={people}
          me={me}
          current={shareCurrent}
          what={shareWhat}
          onClose={() => setSharing(null)}
          onShare={async (emails, note) => {
            const { added } = await api<{ added: number }>({ op: "share", emails, note, ...sharing });
            toast.success(added ? `Shared with ${emails.length === 1 ? personFor(emails[0]).name : `${emails.length} people`}` : "They already had it");
            setSharing(null);
            stopSelecting();
            await load();
          }}
          onRemove={async (email) => {
            const target = sharing.collectionId ? { collectionId: sharing.collectionId } : { itemId: sharing.itemIds?.[0] };
            await api({ op: "unshare", email, ...target });
            toast.success(`Stopped sharing with ${personFor(email).name}`);
            await load();
          }}
        />
      )}

      {grouping && (
        <GroupSheet
          collections={collections}
          edit={grouping.edit}
          onClose={() => setGrouping(null)}
          onSave={saveGroup}
          onDelete={
            grouping.edit
              ? async () => {
                  const ok = await confirmDialog({ title: "Delete this group?", body: "Everything in it stays in Shared; only the group goes.", confirmLabel: "Delete group", danger: true });
                  if (!ok) return;
                  try {
                    await api({ op: "collection.delete", id: grouping.edit!.id });
                    toast.success("Group deleted");
                    setGrouping(null);
                    router.push("/admin/shared");
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "That did not work.");
                  }
                  await load();
                }
              : undefined
          }
        />
      )}

      <Viewer
        item={viewing}
        me={me}
        personFor={personFor}
        collections={collections}
        onClose={closeViewer}
        onShare={(item) => {
          closeViewer();
          setSharing({ itemIds: [item.id] });
        }}
        onGroup={(item) => {
          closeViewer();
          setGrouping({ itemIds: [item.id] });
        }}
        onDelete={(item) => void remove([item.id])}
        onLeave={(item) => void leave({ itemId: item.id }, "this item")}
      />
    </div>
  );
}
