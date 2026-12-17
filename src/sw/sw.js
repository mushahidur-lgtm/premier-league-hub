/*
 * Premier League Hub service worker. Hand-written, no libraries. This file is a template: the build
 * (scripts/lib/sw-build.mjs, run from vite.config.js) fills in the three placeholders below and writes it to
 * <BASE>sw.js, so its bytes change with every build and the browser sees an update.
 *
 * What it does, and what it deliberately does not
 *   - Keeps the app shell (index.html, the scripts and styles of this build, the latin fonts, the manifest and
 *     one icon) so the site opens offline. The shell cache is named for the build; activation deletes the others.
 *   - Navigations: the network first (never the browser's 10-minute copy), a saved index.html after 5 seconds or
 *     when offline. Hash routing means one document serves every page.
 *   - Hashed files under assets/: saved on first use, served from the saved copy first. Bounded.
 *   - Everything else passes straight through, untouched: data/*.json (a saved copy here would look like a fresh
 *     answer to the app, which keeps its own labelled last-good copy), version.json, sw.js, every other origin
 *     (ESPN's data and crests: no unbounded copies), and anything that is not a GET.
 *   - Never takes over a page the visitor is using: a new worker waits until the visitor asks (SKIP_WAITING).
 *   - Every cache it makes is named plh-*, and it only ever deletes plh-* ones: other projects on this origin
 *     (mushahidur.gitlab.io) share Cache Storage.
 */
"use strict";

const BUILD = "__BUILD_ID__";
const ENTRY = "__ENTRY__";
/** Paths under the site base, saved at install. The first is the document itself. */
const PRECACHE = ["__PRECACHE__"];

const SHELL = `plh-shell-${BUILD}`;
const ASSETS = "plh-assets-v1";
const MAX_ASSETS = 120;
const NAVIGATE_TIMEOUT_MS = 5000;

const BASE = new URL("./", self.location.href).pathname;
const ORIGIN = self.location.origin;
const ROOT = ORIGIN + BASE;

/**
 * What to do with a request: "navigate", "asset", "static" or "pass" (leave it to the browser).
 * @param {{ url: string, method: string, mode?: string, headers?: { has?: (n: string) => boolean } }} req
 */
function decide(req) {
  if (req.method !== "GET") return "pass";
  if (req.headers && req.headers.has && req.headers.has("range")) return "pass";
  const url = new URL(req.url);
  if (url.origin !== ORIGIN || !url.pathname.startsWith(BASE)) return "pass";
  const rel = url.pathname.slice(BASE.length);
  if (rel === "sw.js" || rel === "version.json" || rel.startsWith("data/")) return "pass";
  if (req.mode === "navigate") return rel === "" || rel === "index.html" ? "navigate" : "pass";
  if (rel.startsWith("assets/")) return "asset";
  if (PRECACHE.includes(rel) && rel !== "") return "static";
  return "pass";
}

/** Saves the shell. The document is checked against this build's entry script, so a deploy in the middle of the
 *  install (new index.html, old scripts) fails the install and the old worker keeps running. */
async function precache() {
  const cache = await caches.open(SHELL);
  try {
    for (const rel of PRECACHE) {
      const url = ROOT + rel;
      // `reload`: past the browser's HTTP cache, which GitLab Pages lets hold a file for 10 minutes.
      const res = await fetch(new Request(url, { cache: "reload" }));
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      if (rel === "" && ENTRY && !(await res.clone().text()).includes(ENTRY))
        throw new Error("index.html is not this build");
      await cache.put(url, res);
    }
  } catch (err) {
    await caches.delete(SHELL);
    throw err;
  }
}

async function trimAssets(cache) {
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_ASSETS))) await cache.delete(k);
}

// ignoreVary: files were saved by address alone (no request headers), but the browser's request carries
// Accept-Encoding, and a response that says "Vary: Accept-Encoding" would otherwise never match.
async function fromAnyCache(request) {
  return (await caches.match(request, { ignoreVary: true })) || undefined;
}

async function navigate(request) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), NAVIGATE_TIMEOUT_MS);
  try {
    const res = await fetch(request.url, { cache: "no-cache", credentials: "same-origin", signal: ctrl.signal });
    if (res.ok) return res;
    throw new Error(String(res.status));
  } catch (err) {
    const saved =
      (await caches.open(SHELL).then((c) => c.match(ROOT, { ignoreVary: true }))) || (await fromAnyCache(ROOT));
    if (saved) return saved;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function asset(request) {
  const saved = await fromAnyCache(request);
  if (saved) return saved;
  const res = await fetch(request);
  if (res.ok) {
    const cache = await caches.open(ASSETS);
    await cache.put(request, res.clone());
    await trimAssets(cache);
  }
  return res;
}

/** The page a notification opens. Only digits are accepted for a match id. @param {unknown} id */
function targetUrl(id) {
  return `${ORIGIN}${BASE}${typeof id === "string" && /^\d{1,12}$/.test(id) ? `#/match/${id}` : ""}`;
}

self.addEventListener("install", (event) => {
  // No skipWaiting: a new build waits until the visitor chooses to reload (never mid-match).
  event.waitUntil(precache());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith("plh-") && name !== SHELL && name !== ASSETS) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const how = decide(event.request);
  if (how === "pass") return;
  if (how === "navigate") event.respondWith(navigate(event.request));
  else if (how === "asset") event.respondWith(asset(event.request));
  else event.respondWith(fromAnyCache(event.request).then((hit) => hit || fetch(event.request)));
});

// SKIP_WAITING: switch to this build now (the page asks only after the visitor pressed Reload). RESAVE: save the
// shell again after the visitor cleared the saved copies. VERSION: report the build id (diagnostics).
self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "SKIP_WAITING") self.skipWaiting();
  else if (data.type === "RESAVE") event.waitUntil(precache().catch(() => {}));
  else if (data.type === "VERSION" && event.ports && event.ports[0]) event.ports[0].postMessage({ build: BUILD });
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = targetUrl(event.notification.data && event.notification.data.matchId);
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const mine = open.find((c) => c.url.startsWith(ORIGIN + BASE));
      if (mine) {
        await mine.focus();
        if (mine.url !== target && "navigate" in mine) await mine.navigate(target).catch(() => {});
      } else await self.clients.openWindow(target);
    })(),
  );
});
