// Minimal service worker so the app can be installed on iPhone, Android, tablets and computers.
// It does not cache pages (data must always be live); it only lets the app open full-screen.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
