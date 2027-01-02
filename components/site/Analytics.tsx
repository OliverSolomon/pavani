"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { CONSENT_STORAGE_KEY, LEAD_EVENT, consentState, type ConsentChoice, type LeadDetail } from "@/lib/analytics";

type Gtag = (...args: unknown[]) => void;

/** The gtag stub defined inline in <head> (lib/analytics.ts), or a no-op if it is missing. */
function gtag(...args: unknown[]) {
  const fn = (window as typeof window & { gtag?: Gtag }).gtag;
  if (fn) fn(...args);
}

/** Banner components listening for a choice made in this tab. */
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** This page view's choice, for browsers that block storage (the banner still closes). */
let remembered: ConsentChoice | null = null;

function readChoice(): ConsentChoice | null {
  try {
    const v = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    return v === "granted" || v === "denied" ? v : remembered;
  } catch {
    return remembered;
  }
}

/**
 * The cookie banner and the GA4 events. The tag itself and the denied consent defaults are set in
 * <head> by the site layout, so nothing here runs before consent mode is in place.
 *
 * Events: generate_lead (a sent enquiry or form), whatsapp_tap and phone_tap.
 */
export default function Analytics() {
  // "pending" on the server and during hydration, so the banner only appears once storage is read.
  const choice = useSyncExternalStore(subscribe, readChoice, () => "pending" as const);

  useEffect(() => {
    const onLead = (event: Event) => {
      const detail = (event as CustomEvent<LeadDetail>).detail || { source: "enquiry_form" };
      gtag("event", "generate_lead", {
        lead_source: detail.source,
        intent: detail.intent || undefined,
        listing: detail.listing || undefined,
        form_name: detail.form || undefined,
      });
    };
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement)) return;
      const href = link.getAttribute("href") || "";
      if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(href)) {
        const placement = link.dataset.waPlacement || (link.closest(".wa-fab, [data-wa-floating]") ? "floating" : "page");
        gtag("event", "whatsapp_tap", { link_url: href.split("?")[0], placement, page: location.pathname });
      } else if (href.startsWith("tel:")) {
        gtag("event", "phone_tap", { page: location.pathname });
      }
    };
    window.addEventListener(LEAD_EVENT, onLead);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener(LEAD_EVENT, onLead);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  const decide = (next: ConsentChoice) => {
    remembered = next;
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, next);
    } catch {}
    gtag("consent", "update", consentState(next));
    listeners.forEach((listener) => listener());
  };

  if (choice !== null) return null;
  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Cookie choices"
      className="fixed z-[70] inset-x-4 bottom-4 mx-auto max-w-[760px] flex flex-wrap items-center justify-between gap-x-6 gap-y-4 bg-[#1C1714] text-[#FAF8F4] border border-[#C49027]/30 px-5 py-4 shadow-[0_18px_50px_rgba(0,0,0,0.35)] print:hidden"
      data-allow-copy
    >
      <p className="flex-[1_1_320px] m-0 text-[13px] leading-relaxed text-[#FAF8F4]/85">
        We use cookies to see which pages and listings help people find a home, so we can improve them. Nothing is stored until you choose.{" "}
        <Link href="/privacy" className="underline underline-offset-2 text-[#FAF8F4] hover:text-[#C49027] transition-colors">
          Privacy
        </Link>
      </p>
      <div className="flex gap-2.5">
        <button
          type="button"
          onClick={() => decide("denied")}
          className="min-h-11 px-5 text-[10px] font-bold tracking-[0.25em] uppercase border border-[#FAF8F4]/30 text-[#FAF8F4] hover:border-[#FAF8F4]/70 transition-colors"
        >
          Decline
        </button>
        <button
          type="button"
          onClick={() => decide("granted")}
          className="min-h-11 px-5 text-[10px] font-bold tracking-[0.25em] uppercase bg-[#82000D] text-[#FAF8F4] hover:bg-[#9a0010] transition-colors"
        >
          Accept
        </button>
      </div>
    </div>
  );
}
