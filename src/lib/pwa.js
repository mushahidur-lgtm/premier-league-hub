// @ts-check
/**
 * The installable, offline-capable side of the site: registering the service worker (public/… built from
 * src/sw/sw.js), telling the page when a new build is waiting, the install prompt, and clearing saved copies.
 *
 * Everything degrades to a plain website: with no service worker support (or in dev) nothing here does anything,
 * and every function resolves instead of throwing.
 *
 * Saved copies vs preferences. Clearing removes only what can be fetched again: Cache Storage entries named
 * `plh-*` (the app shell and its files) and the last-good copy of provider data (`plh-cache-v<N>` in localStorage).
 * It never touches any other `plh-` localStorage key (club, follows, pins, alerts, theme, Fantasy squads, scenarios,
 * chips, snapshots), and never a cache or key that does not start `plh-`, because other projects on this origin
 * (mushahidur.gitlab.io) share both stores.
 */
import { useSyncExternalStore } from "react";
import { ANY_CACHE_VERSION } from "./data.js";
import { clearMemo } from "./net.js";
import { BUILD_ID } from "./version.js";

const BASE_URL = import.meta.env?.BASE_URL ?? "/";
/** The build this page is running (set at registration; the real one comes from the bundle). @type {string | null} */
let runningBuild = BUILD_ID;

/**
 * @typedef {{ supported: boolean, registered: boolean, controlled: boolean, updateWaiting: boolean,
 *   canInstall: boolean, standalone: boolean, ios: boolean }} PwaState
 */

/** @type {PwaState} */
let state = {
  supported: false,
  registered: false,
  controlled: false,
  updateWaiting: false,
  canInstall: false,
  standalone: false,
  ios: false,
};
const subs = new Set();
/** @param {Partial<PwaState>} patch */
function set(patch) {
  const next = { ...state, ...patch };
  if (JSON.stringify(next) === JSON.stringify(state)) return;
  state = next;
  subs.forEach((fn) => fn());
}

/** @type {ServiceWorkerRegistration | null} */
let registration = null;
/** @type {any} */
let installEvent = null;
let reloadOnChange = false;

export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches === true ||
    /** @type {any} */ (navigator).standalone === true);

const isIos = () =>
  typeof navigator !== "undefined" &&
  (/iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

/**
 * The build id a worker was made for, asked over a message channel; null if it doesn't answer in time.
 * @param {ServiceWorker} worker
 * @param {number} [ms]
 * @returns {Promise<string | null>}
 */
function workerBuild(worker, ms = 1500) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), ms);
    channel.port1.onmessage = (e) => {
      clearTimeout(timer);
      resolve(typeof e.data?.build === "string" ? e.data.build : null);
    };
    try {
      worker.postMessage({ type: "VERSION" }, [channel.port2]);
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

/** @param {ServiceWorkerRegistration} reg */
function track(reg) {
  registration = reg;
  const sw = navigator.serviceWorker;
  const waiting = async () => {
    const next = reg.waiting;
    if (!next || !sw.controller) return set({ updateWaiting: false });
    // Pages are fetched network first, so a visitor's first load after a deploy already runs the new build while the
    // old worker still controls it, and the new worker waits behind it. Announcing "a new version" there would be
    // false: when the waiting worker is this page's own build, let it take over quietly (nothing reloads).
    if (runningBuild && (await workerBuild(next)) === runningBuild) {
      next.postMessage({ type: "SKIP_WAITING" });
      return set({ updateWaiting: false });
    }
    set({ updateWaiting: true });
  };
  void waiting();
  reg.addEventListener("updatefound", () => {
    const next = reg.installing;
    next?.addEventListener("statechange", () => next.state === "installed" && void waiting());
  });
  sw.addEventListener("controllerchange", () => {
    set({ controlled: Boolean(sw.controller) });
    if (reloadOnChange) {
      reloadOnChange = false;
      window.location.reload();
    }
  });
  set({ registered: true, controlled: Boolean(sw.controller) });
}

/**
 * Registers `<base>sw.js` with the base as scope. Resolves with the registration, or null when this browser has no
 * service workers, the file is missing or registration is refused.
 * @param {{ build?: string | null }} [opts] the build this page is running
 * @returns {Promise<ServiceWorkerRegistration | null>}
 */
export async function registerServiceWorker({ build = BUILD_ID } = {}) {
  runningBuild = build;
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register(`${BASE_URL}sw.js`, {
      scope: BASE_URL,
      updateViaCache: "none",
    });
    // A browser that blocks workers (or a policy) can resolve with nothing instead of refusing.
    if (!reg) return null;
    track(reg);
    return reg;
  } catch {
    return null;
  }
}

/** Call once from the entry file. Production only: in dev there is no sw.js. */
export function initPwa() {
  if (typeof window === "undefined") return;
  set({ supported: "serviceWorker" in navigator, standalone: isStandalone(), ios: isIos() });
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installEvent = e;
    set({ canInstall: true });
  });
  window.addEventListener("appinstalled", () => {
    installEvent = null;
    set({ canInstall: false, standalone: true });
  });
  if (!import.meta.env?.PROD || !("serviceWorker" in navigator)) return;
  const go = () => {
    registerServiceWorker();
    // An installed site can stay open for days: look for a new build when the visitor comes back, at most hourly.
    let last = Date.now();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 3600e3) return;
      last = Date.now();
      registration?.update().catch(() => {});
    });
  };
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
}

/** Asks the browser's own install dialog. False when there is none to ask. */
export async function promptInstall() {
  if (!installEvent) return false;
  const e = installEvent;
  installEvent = null;
  set({ canInstall: false });
  try {
    await e.prompt();
    return (await e.userChoice)?.outcome === "accepted";
  } catch {
    return false;
  }
}

/**
 * Switches to the build that is waiting, then reloads once it has taken over. Only ever called from a button the
 * visitor pressed, so a page is never replaced under them. False when nothing was waiting.
 */
export function applyUpdate() {
  const waiting = registration?.waiting;
  if (!waiting) return false;
  reloadOnChange = true;
  waiting.postMessage({ type: "SKIP_WAITING" });
  return true;
}

/** @returns {PwaState} */
export const usePwa = () =>
  useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => state,
    () => state,
  );

/** Test helper. */
export function resetPwa() {
  registration = null;
  installEvent = null;
  reloadOnChange = false;
  state = { ...state, registered: false, controlled: false, updateWaiting: false, canInstall: false };
}

/* ───────────────────────── Saved copies ───────────────────────── */

/** @param {string} name */
const ours = (name) => name.startsWith("plh-");

/**
 * What is saved for offline use: files in the site's own caches, and provider answers kept for instant paint.
 * @returns {Promise<{ files: number, copies: number }>}
 */
export async function describeSavedCopies() {
  let files = 0;
  try {
    if (typeof caches !== "undefined")
      for (const name of await caches.keys()) if (ours(name)) files += (await (await caches.open(name)).keys()).length;
  } catch {
    /* Cache Storage refused: report what we know */
  }
  let copies = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && ANY_CACHE_VERSION.test(k)) copies++;
    }
  } catch {
    /* storage blocked */
  }
  return { files, copies };
}

/**
 * Deletes the saved copies (see the note at the top for exactly which), then asks the worker to save a fresh app
 * shell. Needs a connection for that last step: the caller should not offer it offline.
 * @returns {Promise<{ files: number, copies: number }>} what was removed
 */
export async function clearSavedCopies() {
  const removed = await describeSavedCopies();
  try {
    if (typeof caches !== "undefined")
      for (const name of await caches.keys()) if (ours(name)) await caches.delete(name);
  } catch {
    /* nothing more to do */
  }
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && ANY_CACHE_VERSION.test(k)) localStorage.removeItem(k);
    }
  } catch {
    /* storage blocked */
  }
  clearMemo();
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    try {
      // Ask the running worker to save the shell again (registering the same file again would change nothing).
      const reg = await navigator.serviceWorker.getRegistration(BASE_URL);
      reg?.active?.postMessage({ type: "RESAVE" });
    } catch {
      /* the page keeps working without a worker */
    }
  }
  return removed;
}
