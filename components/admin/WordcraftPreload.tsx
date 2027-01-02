"use client";

import { useEffect } from "react";

let started = false;

/**
 * Starts downloading the Word editor (its code and the large WebAssembly file) in the background once the page is
 * idle, so "Open Word editor" opens at once. Skipped on data-saver or very slow connections; the editor still loads
 * when it is opened.
 */
export function preloadWordEditor() {
  if (started || typeof window === "undefined") return;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? "")) return;
  started = true;
  void import("@gamine/wordcraft-react/core")
    .then((module) => module.preloadWordcraft())
    .catch(() => {
      started = false;
    });
  void import("@/app/admin/(panel)/content/[type]/[id]/WordEditorDialog").catch(() => {});
}

export default function WordcraftPreload() {
  useEffect(() => {
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) {
      const id = idle(preloadWordEditor, { timeout: 4000 });
      return () => window.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(preloadWordEditor, 1500);
    return () => window.clearTimeout(timer);
  }, []);
  return null;
}
