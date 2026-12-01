"use client";

import { useEffect } from "react";

/**
 * Removes the old video-caching service worker from visitors' browsers.
 *
 * It broke video playback on iPhone and could serve stale files after a
 * deploy. Nothing is registered any more; any existing registration and its
 * caches are cleared. public/sw.js is a self-destroying stub that does the
 * same for browsers that update the worker before this code runs.
 *
 * The staff app registers its own worker under /admin/ and keeps its caches
 * under pavani-admin-*. Both are left alone, or every visit to the public site
 * would uninstall the staff app's offline page and phone shares.
 */
const isAdminScope = (scope: string) => new URL(scope).pathname.startsWith("/admin");
const isAdminCache = (key: string) => key.startsWith("pavani-admin-");

export default function ServiceWorkerRegistration() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => Promise.all(registrations.filter((r) => !isAdminScope(r.scope)).map((r) => r.unregister())))
      .catch(() => {});

    if ("caches" in window) {
      caches
        .keys()
        .then((keys) => Promise.all(keys.filter((key) => !isAdminCache(key)).map((key) => caches.delete(key))))
        .catch(() => {});
    }
  }, []);

  return null;
}
