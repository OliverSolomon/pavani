"use client";

import { useEffect } from "react";
import { registerWorker } from "./push";
import { STAFF_FLAG } from "@/lib/cmsEditable";

export type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

declare global {
  interface Window {
    __pavaniInstall?: InstallPrompt | null;
  }
}

/**
 * Signed-in pages only: registers the /admin/ service worker, keeps the browser's install prompt
 * for the welcome flow and the Account page, passes worker messages on, and clears the app badge
 * whenever the app is in front.
 */
export default function PwaClient() {
  useEffect(() => {
    // Lets the public website ask for the signed-in bar (components/SiteEditor.tsx) in this browser only.
    try {
      localStorage.setItem(STAFF_FLAG, "1");
    } catch {}
    const onPrompt = (event: Event) => {
      event.preventDefault();
      window.__pavaniInstall = event as InstallPrompt;
      window.dispatchEvent(new CustomEvent("pavani:installable"));
    };
    const onInstalled = () => {
      window.__pavaniInstall = null;
      window.dispatchEvent(new CustomEvent("pavani:installable"));
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    const clearBadge = () => {
      if (document.visibilityState !== "visible" || !("clearAppBadge" in navigator)) return;
      (navigator as Navigator & { clearAppBadge: () => Promise<void> }).clearAppBadge().catch(() => undefined);
    };
    clearBadge();
    document.addEventListener("visibilitychange", clearBadge);

    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "notification") window.dispatchEvent(new CustomEvent("pavani:notification"));
    };
    if ("serviceWorker" in navigator) {
      registerWorker().catch((error) => console.warn("Service worker failed:", error));
      navigator.serviceWorker.addEventListener("message", onMessage);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      document.removeEventListener("visibilitychange", clearBadge);
      if ("serviceWorker" in navigator) navigator.serviceWorker.removeEventListener("message", onMessage);
    };
  }, []);
  return null;
}
