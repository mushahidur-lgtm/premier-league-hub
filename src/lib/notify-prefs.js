// @ts-check
/**
 * The visitor's alert choices, in their own module so the app shell can ask "are alerts on?" without loading
 * the alert code.
 *
 *   plh-notify-v1  { version: 1, on, browser, followed, pinned, goal, red, yellow, fulltime }
 */
import { useSyncExternalStore } from "react";
import { readJSON, STORAGE_PREFIX } from "./storage.js";

export const PREFS_KEY = `${STORAGE_PREFIX}notify-v1`;
export const ALERT_TYPES = /** @type {const} */ ([
  ["goal", "Goals"],
  ["red", "Red cards"],
  ["yellow", "Yellow cards"],
  ["fulltime", "Full time"],
]);

/** @typedef {{ on: boolean, browser: boolean, followed: boolean, pinned: boolean, goal: boolean, red: boolean,
 *   yellow: boolean, fulltime: boolean }} Prefs */

/** @type {Prefs} */
export const DEFAULT_PREFS = Object.freeze({
  on: false,
  browser: false,
  followed: true,
  pinned: true,
  goal: true,
  red: true,
  yellow: false,
  fulltime: true,
});

/** Choices from whatever was stored, field by field; never throws. @param {any} raw @returns {Prefs} */
export function parsePrefs(raw) {
  if (!raw || typeof raw !== "object" || raw.version !== 1) return DEFAULT_PREFS;
  const out = { ...DEFAULT_PREFS };
  for (const k of /** @type {(keyof Prefs)[]} */ (Object.keys(DEFAULT_PREFS)))
    if (typeof raw[k] === "boolean") out[k] = raw[k];
  return out;
}

/* ───────────────────────── The choices, shared across tabs ───────────────────────── */

/** @type {{ raw: string | null, prefs: Prefs }} */
let copy = { raw: null, prefs: DEFAULT_PREFS };
/** Set when storage refused a write: the in-memory choices are then the only ones. */
let memory = /** @type {Prefs | null} */ (null);
const subscribers = new Set();

/** @returns {Prefs} */
export function getPrefs() {
  if (memory) return memory;
  let raw = null;
  try {
    raw = localStorage.getItem(PREFS_KEY);
  } catch {
    return copy.prefs;
  }
  if (raw !== copy.raw) copy = { raw, prefs: parsePrefs(readJSON(PREFS_KEY, null)) };
  return copy.prefs;
}

/** @param {Partial<Prefs>} patch */
export function setPrefs(patch) {
  const next = { ...getPrefs(), ...patch };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ version: 1, ...next }));
    memory = null;
  } catch {
    memory = next;
  }
  subscribers.forEach((fn) => fn());
}

/** @param {() => void} notify */
export function subscribePrefs(notify) {
  subscribers.add(notify);
  const onStorage = (/** @type {StorageEvent} */ e) => {
    if (e.key === PREFS_KEY || e.key === null) notify();
  };
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    subscribers.delete(notify);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

export const useAlertPrefs = () => useSyncExternalStore(subscribePrefs, getPrefs, () => DEFAULT_PREFS);

/** Test helper. */
export function resetPrefs() {
  copy = { raw: null, prefs: DEFAULT_PREFS };
  memory = null;
}
