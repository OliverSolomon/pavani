/*
 * Pavani Workspace service worker, scoped to /admin/.
 *
 * - Share target: things shared from the phone arrive as a POST to /admin/share-target. The files
 *   are held in Cache Storage and the app opens /admin/shared?incoming=<id>, which uploads them and
 *   posts { type: "share-done", id } back so the held copies can go. Anything left over is swept
 *   after a day. (Contract agreed with the Shared inbox; app/admin/share-target/route.ts is the
 *   server fallback for a share that arrives before this worker is active.)
 * - Push: shows notifications, sets the app badge, and opens the right page when one is tapped.
 * - Offline: page loads go to the network first; with no network a small offline page shows.
 *
 * Caches are named pavani-admin-* so the public site's clean-up leaves them alone.
 */
const VERSION = "pavani-admin-v1";
const SHARE_CACHE = "pavani-admin-share";
const OFFLINE_URL = "/admin/offline";
const SHARE_PREFIX = "/admin/__share/";
const DAY = 24 * 60 * 60 * 1000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll([OFFLINE_URL, "/admin-icons/icon-192.png"]))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

/** Drops held shares older than a day, and file entries whose share has no meta. */
async function sweepShares() {
  const cache = await caches.open(SHARE_CACHE);
  const requests = await cache.keys();
  const byId = new Map();
  for (const request of requests) {
    const path = new URL(request.url).pathname;
    const id = path.slice(SHARE_PREFIX.length).split("/")[0];
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(request);
  }
  const now = Date.now();
  await Promise.all(
    [...byId.entries()].map(async ([id, entries]) => {
      const meta = await cache.match(`${SHARE_PREFIX}${id}/meta`);
      let at = 0;
      if (meta) at = Number((await meta.json().catch(() => ({}))).at) || 0;
      if (!meta || now - at > DAY) await Promise.all(entries.map((request) => cache.delete(request)));
    })
  );
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key.startsWith("pavani-admin-v") && key !== VERSION).map((key) => caches.delete(key)));
      await sweepShares().catch(() => undefined);
      await self.clients.claim();
    })()
  );
});

async function holdShare(request) {
  const form = await request.formData();
  await sweepShares().catch(() => undefined);
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8).padEnd(6, "0")}`;
  const cache = await caches.open(SHARE_CACHE);
  const files = form.getAll("files").filter((item) => item && typeof item === "object" && "size" in item && item.size > 0);
  const meta = {
    id,
    title: String(form.get("title") || ""),
    text: String(form.get("text") || ""),
    url: String(form.get("url") || ""),
    files: [],
    at: Date.now(),
  };
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    const key = `${SHARE_PREFIX}${id}/${index}`;
    const type = file.type || "application/octet-stream";
    meta.files.push({ key, name: file.name || `shared-${index + 1}`, type, size: file.size });
    await cache.put(key, new Response(file, { headers: { "content-type": type } }));
  }
  // Meta goes last: a share is only readable once every file is held.
  await cache.put(`${SHARE_PREFIX}${id}/meta`, new Response(JSON.stringify(meta), { headers: { "content-type": "application/json" } }));
  return Response.redirect(`/admin/shared?incoming=${id}`, 303);
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (event.request.method === "POST" && url.pathname === "/admin/share-target") {
    event.respondWith(holdShare(event.request).catch(() => Response.redirect("/admin/shared?incoming=failed", 303)));
    return;
  }

  if (event.request.method === "GET" && url.pathname.startsWith(SHARE_PREFIX)) {
    event.respondWith(
      caches
        .open(SHARE_CACHE)
        .then((cache) => cache.match(url.pathname))
        .then((hit) => hit || new Response("Gone", { status: 404, headers: { "content-type": "text/plain" } }))
    );
    return;
  }

  if (event.request.mode === "navigate" && url.pathname.startsWith("/admin")) {
    event.respondWith(
      fetch(event.request).catch(
        async () => (await caches.match(OFFLINE_URL)) || new Response("You are offline.", { headers: { "content-type": "text/plain" } })
      )
    );
  }
});

self.addEventListener("message", (event) => {
  // The page tells us when it has uploaded a share, so the held files can go.
  const data = event.data;
  if (data && data.type === "share-done" && typeof data.id === "string") {
    event.waitUntil(
      caches.open(SHARE_CACHE).then(async (cache) => {
        const keys = await cache.keys();
        await Promise.all(
          keys.filter((request) => new URL(request.url).pathname.startsWith(`${SHARE_PREFIX}${data.id}/`)).map((request) => cache.delete(request))
        );
      })
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Pavani", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Pavani";
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, {
        body: data.body || "",
        icon: "/admin-icons/icon-192.png",
        badge: "/admin-icons/badge-96.png",
        tag: data.tag || undefined,
        renotify: Boolean(data.tag),
        data: { url: data.url || "/admin/notifications", id: data.id || null },
      });
      // Let open windows refresh their bell.
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      clients.forEach((client) => client.postMessage({ type: "notification", id: data.id || null }));
      // The home-screen badge shows the unread count the server sent (a dot when it sent none).
      if ("setAppBadge" in self.navigator) {
        const count = Number(data.badge);
        await self.navigator.setAppBadge(count > 0 ? count : undefined).catch(() => undefined);
      }
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Only same-origin admin pages; anything else opens the notifications list.
  let target = new URL("/admin/notifications", self.location.origin);
  try {
    const wanted = new URL((event.notification.data && event.notification.data.url) || "/admin/notifications", self.location.origin);
    if (wanted.origin === self.location.origin && wanted.pathname.startsWith("/admin")) target = wanted;
  } catch {
    // keep the default
  }
  event.waitUntil(
    (async () => {
      const id = event.notification.data && event.notification.data.id;
      if (id) {
        // Mark it read so the bell and badge agree with what was tapped.
        fetch("/api/admin/notifications", {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ op: "read", ids: [Number(id)] }),
        }).catch(() => undefined);
      }
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = clients.find((client) => new URL(client.url).pathname.startsWith("/admin"));
      if (open) {
        await open.focus();
        if ("navigate" in open) return open.navigate(target.href).catch(() => self.clients.openWindow(target.href));
        return undefined;
      }
      return self.clients.openWindow(target.href);
    })()
  );
});
