"use client";

/**
 * Phone push for this device: the admin service worker's push subscription, saved on the
 * server (push_subscriptions) so lib/notify.ts can reach it.
 */
const SCOPE = "/admin/";
const WORKER = "/admin-sw.js";

const urlBase64ToUint8Array = (base64: string) => {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
};

export const registerWorker = () => navigator.serviceWorker.register(WORKER, { scope: SCOPE, updateViaCache: "none" });

export async function pushState(): Promise<"unsupported" | "denied" | "on" | "off"> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const registration = await navigator.serviceWorker.getRegistration(SCOPE);
  const subscription = await registration?.pushManager.getSubscription();
  return subscription ? "on" : "off";
}

export async function enablePush(): Promise<void> {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!key) throw new Error("Phone notifications are not set up on the server yet.");
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    throw new Error("This browser cannot show notifications. On iPhone, add Pavani to your home screen first.");
  }
  // Must be called straight from a tap: Safari refuses a permission request that isn't.
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notifications were not allowed. You can allow them in your browser's site settings.");
  const registration = (await navigator.serviceWorker.getRegistration(SCOPE)) ?? (await registerWorker());
  await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) }));
  const response = await fetch("/api/admin/notifications", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ op: "subscribe", subscription: subscription.toJSON() }),
  });
  if (!response.ok) throw new Error("This device could not be registered for notifications.");
}

export async function disablePush(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration(SCOPE);
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  await fetch("/api/admin/notifications", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ op: "unsubscribe", endpoint: subscription.endpoint }),
  }).catch(() => undefined);
  await subscription.unsubscribe();
}
