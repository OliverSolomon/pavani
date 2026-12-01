"use client";

import { useEffect, useState } from "react";

const KEY = "pavani.launched";

/**
 * A short brand moment when the app is opened (once per session, never on later navigation).
 * Logo settles in, then the overlay lifts while the workspace rises underneath.
 */
export default function LaunchSplash() {
  const [phase, setPhase] = useState<"show" | "leave" | "gone">("show");

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(KEY) === "done";
    } catch {
      // Private mode: show it, it is short.
    }
    if (seen) {
      const timer = setTimeout(() => setPhase("gone"), 0);
      return () => clearTimeout(timer);
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const root = document.documentElement;
    root.dataset.launch = "1";
    const leave = setTimeout(() => setPhase("leave"), reduced ? 250 : 700);
    const gone = setTimeout(() => {
      setPhase("gone");
      try { sessionStorage.setItem(KEY, "done"); } catch { /* ignore */ }
    }, reduced ? 450 : 1150);
    // The rise animation lasts about 1.2s; drop the flag after it so nothing animates later.
    const clear = setTimeout(() => { delete root.dataset.launch; }, 1600);
    return () => {
      // Always clean up the flag, including when React runs this effect twice in development.
      clearTimeout(leave);
      clearTimeout(gone);
      clearTimeout(clear);
      delete root.dataset.launch;
    };
  }, []);

  if (phase === "gone") return null;
  return (
    <div aria-hidden="true" className={`klaunch fixed inset-0 z-[120] flex items-center justify-center bg-[#1c1714] ${phase === "leave" ? "klaunch-leave" : ""}`}>
      <div className="klaunch-mark flex flex-col items-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- an SVG wordmark, shown once per session */}
        <img src="/logo-light.svg" alt="" className="h-28 w-auto" />
        <span className="-mt-4 h-px w-16 bg-[#cea8aa] klaunch-line" />
        <span className="mt-3 text-[10px] font-bold uppercase tracking-[0.32em] text-white/50">Workspace</span>
      </div>
    </div>
  );
}
