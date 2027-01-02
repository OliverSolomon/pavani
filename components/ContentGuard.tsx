"use client";

import { useEffect } from "react";

/**
 * Form fields and contact links stay usable: visitors still need to type enquiries and copy a phone number or email.
 * Text a signed-in editor is changing in place (.cms-active, components/SiteEditor.tsx) can be selected and copied too.
 */
const ALLOWED = 'input, textarea, select, [contenteditable="true"], .cms-active, a[href^="mailto:"], a[href^="tel:"], [data-allow-copy]';

const allowed = (node: EventTarget | Node | null | undefined) => {
  const element = node instanceof Element ? node : node instanceof Node ? node.parentElement : null;
  return Boolean(element?.closest(ALLOWED));
};

/**
 * Discourages copying text and saving photos on the public site: no selecting, copying, right-click, dragging images,
 * long-press save on phones, or Ctrl/Cmd+S, U and P. Anything a browser shows can still be captured
 * (screenshots, developer tools), so this stops casual copying, not a determined person.
 */
export default function ContentGuard() {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("guarded");

    const onCopy = (event: ClipboardEvent) => {
      const selection = document.getSelection();
      if (allowed(event.target) || (selection && !selection.isCollapsed && allowed(selection.anchorNode) && allowed(selection.focusNode))) return;
      event.preventDefault();
    };
    const onContextMenu = (event: MouseEvent) => {
      if (!allowed(event.target)) event.preventDefault();
    };
    const onDragStart = (event: DragEvent) => {
      if (event.target instanceof HTMLImageElement || event.target instanceof HTMLPictureElement) event.preventDefault();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === "s" || key === "u" || key === "p") event.preventDefault();
    };

    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCopy);
    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("dragstart", onDragStart);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      root.classList.remove("guarded");
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCopy);
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("dragstart", onDragStart);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return null;
}
