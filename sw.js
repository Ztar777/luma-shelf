"use strict";

const CACHE_NAME = "lumashelf-tube-v1";
const CACHE_PREFIX = "lumashelf-";

const PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
];

function scopeUrl(relativePath) {
  return new URL(relativePath, self.registration.scope).href;
}

self.addEventListener("install", (event) => {
  const isFirstInstall = !self.registration.active;
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll(
          PRECACHE_ASSETS.map((p) => new Request(scopeUrl(p), { cache: "reload" }))
        )
      )
      .then(() => (isFirstInstall ? self.skipWaiting() : undefined))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
      .then(() =>
        self.clients.matchAll({ type: "window", includeUncontrolled: false }).then((clients) => {
          for (const client of clients) {
            client.postMessage({ type: "OFFLINE_READY" });
          }
        })
      )
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  if (request.headers.has("range")) return;
  if (request.destination === "video" || request.destination === "audio") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  if (!url.href.startsWith(self.registration.scope)) return;

  if (request.mode === "navigate") {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        try {
          const res = await fetch(request);
          if (res && res.ok && res.type === "basic") {
            cache.put(scopeUrl("./index.html"), res.clone());
          }
          return res;
        } catch {
          return (
            (await cache.match(scopeUrl("./index.html"), { ignoreSearch: true })) ||
            (await cache.match(scopeUrl("./"), { ignoreSearch: true })) ||
            new Response("オフライン状態のためページを表示できませんでした。", {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" },
            })
          );
        }
      })
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached =
        (await cache.match(request, { ignoreSearch: true })) ||
        (await cache.match(url.href, { ignoreSearch: true }));
      if (cached) return cached;
      const res = await fetch(request);
      if (res && res.ok && res.type === "basic") {
        const p = url.pathname;
        if (p.endsWith(".html") || p.endsWith(".webmanifest") || p.endsWith(".svg") || p.endsWith(".png")) {
          cache.put(request, res.clone());
        }
      }
      return res;
    })
  );
});
