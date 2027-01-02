"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { STAFF_FLAG } from "@/lib/cmsEditable";
import "./site-editor.css";

/**
 * Shown only to people signed in to the workspace while they browse the public website:
 * - a small bar saying they are signed in, with links back to the workspace and to this page's editor;
 * - with the Content permission, an "Edit text" switch (remembered per browser). When it is on, text marked with
 *   data-cms (lib/cmsEditable.ts) can be clicked and changed in place, and goes live at once;
 * - Undo, Redo (Ctrl+Z, Ctrl+Shift+Z) and a History of saved changes in this browser, to jump back or forward to any point.
 *
 * Visitors get nothing. The session is only asked for in a browser that has opened the workspace (the flag is set
 * by components/admin/PwaClient.tsx), so ordinary visitors never cost a server call.
 */
type Session = { signedIn: false } | { signedIn: true; name: string; email: string; canEdit: boolean; canPublish: boolean };
type Editing = { el: HTMLElement; type: string; id: string; path: string; original: string; multiline: boolean };
/** One saved change. `before` is the text as it was saved, so undo puts back exactly that. */
type Change = { key: string; type: string; id: string; path: string; before: string; after: string; at: number; page: string };
type History = { changes: Change[]; applied: number };

const MODE_KEY = "pavani-edit-text";
const HISTORY_KEY = "pavani-edit-history";
const HISTORY_MAX = 60;

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
}

function loadHistory(): History {
  try {
    const saved = JSON.parse(read(HISTORY_KEY) ?? "null") as History | null;
    if (saved && Array.isArray(saved.changes) && typeof saved.applied === "number") return { changes: saved.changes, applied: Math.max(0, Math.min(saved.applied, saved.changes.length)) };
  } catch {}
  return { changes: [], applied: 0 };
}

const short = (text: string, max = 48) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat ? (flat.length > max ? `${flat.slice(0, max - 1)}…` : flat) : "(empty)";
};
const clock = (at: number) => new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Shows the new text everywhere it appears on this page (the same field can be shown twice). */
function showOnPage(change: Pick<Change, "type" | "id" | "path">, value: string) {
  const selector = `[data-cms="${CSS.escape(`${change.type}|${change.id}|${change.path}`)}"]`;
  document.querySelectorAll<HTMLElement>(selector).forEach((el) => {
    el.innerText = value;
  });
}

/** True while Google's page translator shows the site in another language (context/LanguageContext.tsx). */
function translated() {
  return /(?:^|;\s*)googtrans=\/[^/]*\/(?!en\b)[^;]+/.test(document.cookie) || document.documentElement.classList.contains("translated-ltr") || document.documentElement.classList.contains("translated-rtl");
}

async function post(body: Record<string, string>) {
  const res = await fetch("/api/admin/inline", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; published?: boolean; value?: string; previous?: string | null; error?: string };
  if (!res.ok || !data.ok) throw new Error(data.error || "Not saved.");
  return data;
}

export default function SiteEditor() {
  const [session, setSession] = useState<Session | null>(null);
  const [on, setOn] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [page, setPage] = useState<string | null>(null);
  const [box, setBox] = useState<{ top: number; left: number } | null>(null);
  const [history, setHistoryState] = useState<History>({ changes: [], applied: 0 });
  const [showHistory, setShowHistory] = useState(false);
  const [stepping, setStepping] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const editingRef = useRef<Editing | null>(null);
  const historyRef = useRef(history);
  useEffect(() => {
    editingRef.current = editing;
  }, [editing]);

  const setHistory = useCallback((next: History) => {
    historyRef.current = next;
    setHistoryState(next);
    write(HISTORY_KEY, JSON.stringify(next));
  }, []);

  useEffect(() => {
    if (read(STAFF_FLAG) !== "1") return;
    let live = true;
    fetch("/api/admin/session", { credentials: "same-origin", cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { signedIn: false }))
      .then((data: Session) => {
        if (!live) return;
        setSession(data);
        if (!data.signedIn) return write(STAFF_FLAG, null);
        const loaded = loadHistory();
        historyRef.current = loaded;
        setHistoryState(loaded);
        if (data.canEdit) setOn(read(MODE_KEY) !== "off");
      })
      .catch(() => live && setSession({ signedIn: false }));
    // Another tab edited the website: keep this tab's history in step.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== HISTORY_KEY) return;
      const next = loadHistory();
      historyRef.current = next;
      setHistoryState(next);
    };
    window.addEventListener("storage", onStorage);
    return () => {
      live = false;
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  // Which workspace page edits this document as a whole, and whether the page is being shown translated.
  useEffect(() => {
    if (!session?.signedIn) return;
    const check = () => {
      setPage(document.querySelector<HTMLElement>("[data-cms-page]")?.dataset.cmsPage ?? null);
      setBlocked(translated());
    };
    check();
    const timer = setInterval(check, 1500);
    return () => clearInterval(timer);
  }, [session]);

  const canEditHere = Boolean(session?.signedIn && session.canEdit && on);
  const active = canEditHere && !blocked;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("cms-edit", active);
    return () => root.classList.remove("cms-edit");
  }, [active]);

  const place = useCallback((el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setBox({ top: r.bottom + window.scrollY + 10, left: Math.max(12, Math.min(r.left + window.scrollX, window.scrollX + window.innerWidth - 320)) });
  }, []);

  const stop = useCallback((restore: boolean) => {
    const current = editingRef.current;
    if (!current) return;
    if (restore) current.el.innerText = current.original;
    current.el.removeAttribute("contenteditable");
    current.el.classList.remove("cms-active");
    editingRef.current = null;
    setEditing(null);
    setBox(null);
  }, []);

  const save = useCallback(async () => {
    const current = editingRef.current;
    if (!current) return;
    const value = current.el.innerText.trim();
    if (value === current.original.trim()) return stop(false);
    setBusy(true);
    setNote(null);
    try {
      const data = await post({ type: current.type, id: current.id, path: current.path, value });
      const saved = data.value ?? value;
      current.el.innerText = saved;
      // Recorded for History, Undo and Redo. A new change drops anything that was undone.
      const before = typeof data.previous === "string" ? data.previous : current.original.trim();
      const { changes, applied } = historyRef.current;
      const change: Change = { key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, type: current.type, id: current.id, path: current.path, before, after: saved, at: Date.now(), page: location.pathname };
      const kept = [...changes.slice(0, applied), change].slice(-HISTORY_MAX);
      setHistory({ changes: kept, applied: kept.length });
      showOnPage(change, saved);
      stop(false);
      setNote({ ok: true, text: "Live on the website. Visitors see it on their next visit." });
    } catch (error) {
      setNote({ ok: false, text: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }, [stop, setHistory]);

  /** Moves to the point in history where `target` changes are applied, undoing or redoing one step at a time. */
  const goTo = useCallback(
    async (target: number) => {
      if (editingRef.current) stop(true);
      const { changes } = historyRef.current;
      let { applied } = historyRef.current;
      target = Math.max(0, Math.min(target, changes.length));
      if (target === applied) return;
      setStepping(true);
      setNote(null);
      try {
        while (applied > target) {
          const change = changes[applied - 1];
          const data = await post({ type: change.type, id: change.id, path: change.path, value: change.before });
          showOnPage(change, data.value ?? change.before);
          applied -= 1;
          setHistory({ changes, applied });
        }
        while (applied < target) {
          const change = changes[applied];
          const data = await post({ type: change.type, id: change.id, path: change.path, value: change.after });
          showOnPage(change, data.value ?? change.after);
          applied += 1;
          setHistory({ changes, applied });
        }
        setNote({ ok: true, text: "Done. Visitors see it on their next visit." });
      } catch (error) {
        setNote({ ok: false, text: `Stopped: ${(error as Error).message}` });
      } finally {
        setStepping(false);
      }
    },
    [setHistory, stop]
  );

  // Click marked text to edit it.
  useEffect(() => {
    if (!active) return;
    const onClick = (event: MouseEvent) => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-cms]");
      if (!target || target.closest(".site-editor")) return;
      if (editingRef.current?.el === target) return;
      // Marked text inside a link or button edits instead of following it.
      event.preventDefault();
      event.stopPropagation();
      if (editingRef.current) stop(true);
      const [type, id, path] = (target.dataset.cms ?? "").split("|");
      if (!type || !id || !path) return;
      // Paragraph-like copy takes new lines (Ctrl+Enter saves); headings and short labels save on Enter.
      const multiline = ["P", "DD", "LI", "BLOCKQUOTE"].includes(target.tagName) || target.innerText.length > 90;
      target.setAttribute("contenteditable", "plaintext-only");
      if (target.contentEditable !== "plaintext-only") target.setAttribute("contenteditable", "true");
      target.classList.add("cms-active");
      target.focus();
      const range = document.createRange();
      range.selectNodeContents(target);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      setNote(null);
      const next = { el: target, type, id, path, original: target.innerText, multiline };
      editingRef.current = next;
      setEditing(next);
      place(target);
    };
    const onKey = (event: KeyboardEvent) => {
      const current = editingRef.current;
      // Ctrl+Z and Ctrl+Shift+Z (or Ctrl+Y) step through saved changes while no text is being typed.
      if (!current && (event.ctrlKey || event.metaKey) && !(event.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]")) {
        const key = event.key.toLowerCase();
        if (key === "z" || key === "y") {
          event.preventDefault();
          const { applied } = historyRef.current;
          void goTo(key === "y" || event.shiftKey ? applied + 1 : applied - 1);
        }
        return;
      }
      if (!current) return;
      if (event.key === "Escape") {
        event.preventDefault();
        stop(true);
      } else if (event.key === "Enter" && (!current.multiline || event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        void save();
      }
    };
    const onResize = () => editingRef.current && place(editingRef.current.el);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onResize);
    };
  }, [active, place, save, stop, goTo]);

  // Translation switched on mid-edit: put the text back, nothing is saved in another language.
  useEffect(() => {
    if (blocked) stop(true);
  }, [blocked, stop]);

  const toggle = () => {
    const next = !on;
    if (!next) stop(true);
    setOn(next);
    write(MODE_KEY, next ? "on" : "off");
  };

  if (!session?.signedIn) return null;
  const first = (session.name || session.email).split(/[\s@]/)[0];
  const [pageType, pageId] = (page ?? "").split("|");
  const pageHref = pageType ? `/admin/content/${pageType}/${encodeURIComponent(pageId || pageType)}` : null;

  return (
    <>
      <div className="site-editor notranslate" translate="no" role="region" aria-label="Workspace">
        {collapsed ? (
          <button type="button" className="site-editor__dot" onClick={() => setCollapsed(false)} aria-label={`Signed in as ${first}. Show the workspace bar`}>
            <span aria-hidden="true" />
          </button>
        ) : (
          <div className="site-editor__bar">
            <span className="site-editor__status">
              <span className="site-editor__live" aria-hidden="true" /> Signed in as {first}
            </span>
            <a href="/admin" className="site-editor__link">
              Workspace
            </a>
            {pageHref && session.canEdit && (
              <a href={pageHref} className="site-editor__link">
                Edit page in workspace
              </a>
            )}
            {session.canEdit && (
              <label className="site-editor__switch">
                <input type="checkbox" role="switch" checked={on} onChange={toggle} />
                <span aria-hidden="true" />
                Edit text
              </label>
            )}
            {session.canEdit && (
              <span className="site-editor__steps" role="group" aria-label="Changes">
                <button type="button" onClick={() => void goTo(history.applied - 1)} disabled={stepping || blocked || history.applied === 0} title="Undo (Ctrl+Z)" aria-label="Undo">
                  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
                <button type="button" onClick={() => void goTo(history.applied + 1)} disabled={stepping || blocked || history.applied >= history.changes.length} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
                  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
                <button type="button" onClick={() => setShowHistory((open) => !open)} aria-expanded={showHistory} disabled={!history.changes.length} className="is-text">
                  History{history.changes.length ? ` (${history.changes.length})` : ""}
                </button>
              </span>
            )}
            <button type="button" className="site-editor__hide" onClick={() => setCollapsed(true)} aria-label="Hide the workspace bar">
              ×
            </button>
            {on && blocked && <p className="site-editor__note">Switch the website to English to edit text.</p>}
            {on && !blocked && !editing && !note && !stepping && <p className="site-editor__note">Click any outlined text to change it.</p>}
            {stepping && <p className="site-editor__note">Saving…</p>}
            {note && !stepping && <p className={`site-editor__note ${note.ok ? "" : "is-error"}`} role={note.ok ? "status" : "alert"}>{note.text}</p>}
            {showHistory && history.changes.length > 0 && (
              <div className="site-editor__history">
                <div className="site-editor__history-head">
                  <strong>History</strong>
                  <span>Pick a point to go back or forward to it.</span>
                </div>
                <ol>
                  {history.changes
                    .map((change, index) => ({ change, index }))
                    .reverse()
                    .map(({ change, index }) => {
                      const state = index + 1 === history.applied ? "is-current" : index < history.applied ? "" : "is-undone";
                      return (
                        <li key={change.key}>
                          <button type="button" className={state} disabled={stepping || blocked} onClick={() => void goTo(index + 1)} aria-current={index + 1 === history.applied ? "step" : undefined}>
                            <span className="site-editor__history-text">
                              “{short(change.before, 28)}” → “{short(change.after, 36)}”
                            </span>
                            <span className="site-editor__history-meta">
                              {clock(change.at)} · {change.page === "/" ? "Home" : change.page}
                              {index >= history.applied ? " · undone" : ""}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  <li>
                    <button type="button" className={history.applied === 0 ? "is-current" : ""} disabled={stepping || blocked} onClick={() => void goTo(0)}>
                      <span className="site-editor__history-text">Before these changes</span>
                      <span className="site-editor__history-meta">Undo everything in this list</span>
                    </button>
                  </li>
                </ol>
                <button
                  type="button"
                  className="site-editor__history-clear"
                  disabled={stepping}
                  onClick={() => {
                    setHistory({ changes: [], applied: 0 });
                    setShowHistory(false);
                  }}
                >
                  Clear history (keeps the website as it is)
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {editing && box && (
        <div className="site-editor__tools notranslate" translate="no" style={{ top: box.top, left: box.left }} role="toolbar" aria-label="Edit text">
          <button type="button" onClick={() => void save()} disabled={busy} className="is-primary">
            {busy ? "Saving…" : "Publish"}
          </button>
          <button type="button" onClick={() => stop(true)} disabled={busy}>
            Cancel
          </button>
          <span>{editing.multiline ? "Ctrl+Enter saves · Esc cancels" : "Enter saves · Esc cancels"}</span>
        </div>
      )}
    </>
  );
}
