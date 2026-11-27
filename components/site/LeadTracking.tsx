"use client";

import { useEffect } from "react";
import { captureAttribution, tagWhatsAppLink } from "@/lib/attribution";

/**
 * Site-wide, invisible. Remembers how the visitor first arrived, and tags every WhatsApp link
 * with a reference when it is tapped, wherever the link lives. Nothing identifies the visitor;
 * their number is only known if they choose to send the message.
 */
export default function LeadTracking() {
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
  return null;
}
