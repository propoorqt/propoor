/* Offline app shell. Pages and scripts: network first (updates arrive), cache when there is no
   network. Personal data (/api/...) is never cached here: offline.js keeps it encrypted instead. */
"use strict";

const CACHE = "mcnv-shell-v177";
const SHELL = [
  "/", "/login",
  "/static/i18n.js", "/static/app.js", "/static/map-pro.js", "/static/calculator-money.js", "/static/validation-alerts.js", "/static/photo-logs.js", "/static/operations-suite.js", "/static/propoor-blocks.js", "/static/mn-kindergarten.js", "/static/ho-plans.js", "/static/forms.js", "/static/safety-ui.js", "/static/offline.js", "/static/fix-center.js",
  "/static/ai/ai-copilot.css", "/static/ai/ai-copilot.js", "/static/ai/ai-knowledge.js", "/static/ai/mcnv-ai.js",
  "/static/vendor/leaflet.css", "/static/vendor/leaflet.js", "/static/vendor/MarkerCluster.css",
  "/static/vendor/MarkerCluster.Default.css", "/static/vendor/leaflet.markercluster.js", "/static/vendor/chart.umd.js",
  "/static/mcnv_logo.png", "/static/icon-192.png", "/static/icon-512.png", "/static/manifest.webmanifest"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.allSettled(SHELL.map(u => c.add(u).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/downloads/")) return;
  event.respondWith(
    fetch(event.request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then(c => c.put(url.pathname, copy));
      }
      return response;
    }).catch(() => caches.match(url.pathname).then(hit => hit || Response.error()))
  );
});
