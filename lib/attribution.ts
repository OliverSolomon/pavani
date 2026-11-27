import type { Attribution } from "@/lib/leadTypes";

const KEY = "pavani.attribution";
const REF_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/** Remembers how this browser first arrived. Holds no identifier and is only sent on an action. */
export function captureAttribution() {
  try {
    if (window.localStorage.getItem(KEY)) return;
    const params = new URLSearchParams(window.location.search);
    let referrer: string | undefined;
    if (document.referrer) {
      const url = new URL(document.referrer);
      if (url.host !== window.location.host) referrer = url.host;
    }
    const value: Attribution = {
      landingPath: window.location.pathname,
      referrer,
      utmSource: params.get("utm_source") ?? undefined,
      utmMedium: params.get("utm_medium") ?? undefined,
      utmCampaign: params.get("utm_campaign") ?? undefined,
    };
    window.localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Storage can be blocked. Lead capture still works without attribution.
  }
}

export function readAttribution(): Attribution {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) || "{}") as Attribution;
  } catch {
    return {};
  }
}

function createRef() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `PV-${Array.from(bytes, (byte) => REF_ALPHABET[byte % REF_ALPHABET.length]).join("")}`;
}

/** The property a page is about, from /properties/<slug>. */
export function listingSlugFromPath(pathname: string) {
  const match = pathname.match(/^\/properties\/([^/?#]+)/);
  if (!match) return undefined;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return undefined;
  }
}

/**
 * Adds a reference to a wa.me link's message at click time and records the tap, so staff can
 * match the chat that arrives to the page it came from. Never blocks opening the chat.
 */
export function tagWhatsAppLink(anchor: HTMLAnchorElement, placement: string) {
  let url: URL;
  try {
    url = new URL(anchor.href);
  } catch {
    return;
  }
  if (url.hostname !== "wa.me" && url.hostname !== "api.whatsapp.com") return;
  const ref = createRef();
  const text = (url.searchParams.get("text") || "").replace(/\n*Ref: PV-[2-9A-HJ-NP-Z]{6}$/, "");
  // Rebuilt by hand: URLSearchParams writes spaces as "+", which WhatsApp can show literally.
  url.searchParams.delete("text");
  const rest = url.searchParams.toString();
  url.search = `${rest ? `${rest}&` : ""}text=${encodeURIComponent(`${text}${text ? "\n\n" : ""}Ref: ${ref}`)}`;
  anchor.href = url.toString();
  try {
    navigator.sendBeacon(
      "/api/track",
      new Blob(
        [
          JSON.stringify({
            ref,
            path: window.location.pathname,
            placement,
            listingSlug: listingSlugFromPath(window.location.pathname),
            attribution: readAttribution(),
          }),
        ],
        { type: "application/json" }
      )
    );
  } catch {
    // Tracking must never get in the way of opening the chat.
  }
}
