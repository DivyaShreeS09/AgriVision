// Keeps the page shell usable offline. API answers and private images are never stored here.
const CACHE = "agrivision-shell-v2",
  OFFLINE = "/offline.html";
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([OFFLINE, "/brand/logo-dark.webp"]))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("agrivision-") && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (event) => {
  const { request } = event,
    url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/socket.io")
  )
    return;
  const save = (response) => {
    if (response.ok && !response.redirected) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then((cache) => cache.put(url.pathname, copy)));
    }
    return response;
  };
  // Built files have content hashes, so a saved copy is always the right one.
  if (url.pathname.startsWith("/_next/static/"))
    event.respondWith(caches.match(url.pathname).then((hit) => hit || fetch(request).then(save)));
  // Pages carry no account data; records arrive later through the API.
  else if (request.mode === "navigate")
    event.respondWith(
      fetch(request)
        .then((response) =>
          ["/reset-password", "/verify-email"].includes(url.pathname) ? response : save(response),
        )
        .catch(() => caches.match(url.pathname).then((hit) => hit || caches.match(OFFLINE))),
    );
});
