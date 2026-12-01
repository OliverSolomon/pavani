"use client";

/**
 * Phone push for this device. A placeholder until the PWA work lands: it replaces this file with the
 * service-worker subscription flow (same three exports) and adds push_subscriptions in migration 0005.
 */
export async function pushState(): Promise<"unsupported" | "denied" | "on" | "off"> {
  return "unsupported";
}

export async function enablePush(): Promise<void> {
  throw new Error("Phone notifications are not available yet.");
}

export async function disablePush(): Promise<void> {}
