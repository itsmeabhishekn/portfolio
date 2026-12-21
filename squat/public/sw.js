// Present so the app stays installable. It deliberately has no fetch handler:
// a pass-through one only added a service-worker hop to every request.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
