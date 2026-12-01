"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { captureAttribution, listingSlugFromPath, tagWhatsAppLink } from "@/lib/attribution";

/**
 * Site-wide, invisible. Remembers how the visitor first arrived, tags every WhatsApp link with a
 * reference when it is tapped, and counts one view per listing per browser session. Nothing
 * identifies the visitor; their number is only known if they choose to send the message.
 *
 * A page that wants the fresh view total listens for the "pavani:views" event
 * (detail: { slug, count }).
 */
export default function LeadTracking() {
  const pathname = usePathname();

  useEffect(() => {
    captureAttribution();
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (!/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(anchor.href)) return;
      const placement = anchor.dataset.waPlacement || (anchor.closest(".wa-fab, [data-wa-floating]") ? "floating" : "page");
      tagWhatsAppLink(anchor, placement);
    };
    // Capture phase, so the link is tagged before the browser follows it.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    const slug = listingSlugFromPath(pathname || "");
    if (!slug) return;
    const key = `pavani:viewed:${slug}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Storage blocked: count the view rather than silently dropping it.
    }
    fetch("/api/views", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug }) })
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => {
        if (body && typeof body.count === "number") window.dispatchEvent(new CustomEvent("pavani:views", { detail: { slug, count: body.count } }));
      })
      .catch(() => {});
  }, [pathname]);

  return null;
}
