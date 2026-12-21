// Lets Squat open with no signal. It caches the app itself (the page and its
// files), never API data: workout data lives on the device, see src/lib/sync.
const BASE = "/squat/";
const SHELL_KEY = `${BASE}index.html`;
const SHELL = "squat-shell-v1";
const FILES = "squat-files-v1";
const ASSETS = "squat-assets-v1";
const KEEP = [SHELL, FILES, ASSETS];
const MAX_ASSETS = 160;
const NETWORK_WAIT_MS = 4000;

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("squat-") && !KEEP.includes(name)) {
          await caches.delete(name);
        }
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") {
    return;
  }
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(page(request));
  } else if (url.pathname.startsWith(`${BASE}assets/`)) {
    // Hashed file names: a cached copy is never out of date.
    event.respondWith(assets(request));
  } else {
    event.respondWith(refresh(request));
  }
});

/** Every route is the same page. Online gets the newest; slow or offline gets the saved one. */
async function page(request) {
  const cache = await caches.open(SHELL);
  const network = fetch(request).then(async (response) => {
    if (response.ok && response.headers.get("content-type")?.includes("text/html")) {
      await cache.put(SHELL_KEY, response.clone());
    }
    return response;
  });
  network.catch(() => undefined);
  const timeout = new Promise((resolve) =>
    setTimeout(() => resolve(null), NETWORK_WAIT_MS),
  );

  try {
    const first = await Promise.race([network, timeout]);
    if (first) {
      return first;
    }
    // Slow connection: show the saved page if there is one, else keep waiting.
    return (await cache.match(SHELL_KEY)) ?? (await network);
  } catch {
    return (await cache.match(SHELL_KEY)) ?? Response.error();
  }
}

async function assets(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request);
  if (hit) {
    return hit;
  }
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
    const keys = await cache.keys();
    for (const key of keys.slice(0, Math.max(0, keys.length - MAX_ASSETS))) {
      await cache.delete(key);
    }
  }
  return response;
}

/** Icons, manifest: show what is saved, update it for next time. */
async function refresh(request) {
  const cache = await caches.open(FILES);
  const hit = await cache.match(request);
  const network = fetch(request)
    .then(async (response) => {
      if (response.ok) {
        await cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => null);
  return hit ?? (await network) ?? Response.error();
}
