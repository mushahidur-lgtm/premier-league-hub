// @ts-check
/**
 * Pinned matches: a visitor's own short list, kept in this browser only (localStorage, no account).
 *
 * Storage: key `plh-pinned-matches-v1`, value `{ version: 1, pins: Pin[] }`. A pin keeps just enough to be listed
 * without any request when its match is not on screen (names, kick-off, gameweek), plus the provider ids it is
 * matched by. Anything unreadable, of another version or the wrong shape is treated as "no pins".
 *
 * Expiry (all from the first time this browser saw the match in that state, since ESPN's scoreboard carries no
 * completion time):
 *   upcoming, live              never expire (an upcoming match is not dropped because its kick-off has passed)
 *   completed, postponed, cancelled   expire 7 days after that state was first recorded; the stamp is never
 *                                     reset by later visits, and cleared if the match is upcoming or live again
 *   not in the data right now   left alone: a missing match is not a reason to delete a pin
 */
import { classifyMatch } from "./matchday.js";
import { readJSON, STORAGE_PREFIX, writeJSON } from "./storage.js";

export const PINS_KEY = `${STORAGE_PREFIX}pinned-matches-v1`;
export const PINS_VERSION = 1;
/** Most pins kept; pinning beyond it drops the oldest pin. */
export const MAX_PINS = 50;
export const EXPIRY_MS = 7 * 86400e3;

/**
 * @typedef {"completed" | "postponed" | "cancelled"} EndedStatus
 * @typedef {{ id: string | null, fplId: number | null, home: string, away: string, gw: number | null,
 *   kickoff: number | null, pinnedAt: number, ended: { status: EndedStatus, at: number } | null }} Pin
 */

const isObj = (/** @type {unknown} */ v) => v !== null && typeof v === "object" && !Array.isArray(v);
const finite = (/** @type {unknown} */ v) => typeof v === "number" && Number.isFinite(v);
const ENDED = new Set(["completed", "postponed", "cancelled"]);

/** One stored pin, checked field by field; null when it cannot be used. @param {unknown} p @returns {Pin | null} */
function parsePin(p) {
  if (!isObj(p)) return null;
  const r = /** @type {Record<string, any>} */ (p);
  const id = typeof r.id === "string" && r.id ? r.id : null;
  const fplId = Number.isInteger(r.fplId) ? r.fplId : null;
  if (id == null && fplId == null) return null;
  if (typeof r.home !== "string" || typeof r.away !== "string") return null;
  const ended =
    isObj(r.ended) && ENDED.has(r.ended.status) && finite(r.ended.at)
      ? { status: /** @type {EndedStatus} */ (r.ended.status), at: r.ended.at }
      : null;
  return {
    id,
    fplId,
    home: r.home.slice(0, 40),
    away: r.away.slice(0, 40),
    gw: Number.isInteger(r.gw) ? r.gw : null,
    kickoff: finite(r.kickoff) ? r.kickoff : null,
    pinnedAt: finite(r.pinnedAt) ? r.pinnedAt : 0,
    ended,
  };
}

/** Saved pins from whatever was in storage; never throws. @param {unknown} raw @returns {Pin[]} */
export function parsePins(raw) {
  if (!isObj(raw) || /** @type {any} */ (raw).version !== PINS_VERSION || !Array.isArray(/** @type {any} */ (raw).pins))
    return [];
  const seen = new Set();
  /** @type {Pin[]} */
  const out = [];
  for (const item of /** @type {any} */ (raw).pins) {
    const p = parsePin(item);
    if (!p) continue;
    const key = pinKey(p);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out.slice(-MAX_PINS);
}

/** @param {{ id?: string | null, fplId?: number | null }} x */
export const pinKey = (x) => x.id ?? `fpl-${x.fplId}`;

/** Does this pin stand for this match? Either provider id is enough. @param {Pin} pin @param {any} m */
export function pinMatches(pin, m) {
  if (!m) return false;
  if (pin.id != null && m.id != null && pin.id === m.id) return true;
  return pin.fplId != null && m.fplId != null && pin.fplId === m.fplId;
}

/** @param {Pin[]} pins @param {any} m */
export const isPinned = (pins, m) => pins.some((p) => pinMatches(p, m));

/** @param {any} m @returns {number | null} */
const kickoffOf = (m) => (m?.date instanceof Date && Number.isFinite(m.date.getTime()) ? m.date.getTime() : null);

/**
 * The state of a match for expiry: one of the three that end a pin's life, "active" when it is upcoming or live
 * again, or null when nothing certain can be said (abandoned, unknown).
 * @param {any} m @param {number} now @returns {EndedStatus | "active" | null}
 */
function endState(m, now) {
  const s = classifyMatch(m, now);
  if (s === "completed" || s === "postponed" || s === "cancelled") return s;
  return s === "live" || s === "upcoming" || s === "awaiting" ? "active" : null;
}

/**
 * Adds a pin for `m`, or returns `pins` unchanged when it is already pinned or has no usable id.
 * @param {Pin[]} pins @param {any} m @param {{ gw?: number | null, now?: number }} [opts]
 * @returns {Pin[]}
 */
export function addPin(pins, m, { gw = null, now = Date.now() } = {}) {
  const id = typeof m?.id === "string" && m.id ? m.id : null;
  const fplId = Number.isInteger(m?.fplId) ? m.fplId : null;
  if ((id == null && fplId == null) || isPinned(pins, m)) return pins;
  const state = endState(m, now);
  /** @type {Pin} */
  const pin = {
    id,
    fplId,
    home: String(m.home?.short ?? m.home?.name ?? "Home").slice(0, 40),
    away: String(m.away?.short ?? m.away?.name ?? "Away").slice(0, 40),
    gw,
    kickoff: kickoffOf(m),
    pinnedAt: now,
    ended: state && state !== "active" ? { status: state, at: now } : null,
  };
  return [...pins, pin].slice(-MAX_PINS);
}

/** @param {Pin[]} pins @param {any} m */
export function removePin(pins, m) {
  const next = pins.filter((p) => !pinMatches(p, m));
  return next.length === pins.length ? pins : next;
}

/** @param {Pin[]} pins @param {Pin} pin */
export const removeStoredPin = (pins, pin) => pins.filter((p) => p !== pin);

/**
 * Brings pins up to date with the matches now on screen and drops expired ones. Returns `pins` itself when
 * nothing changed, so callers can skip a write.
 * @param {Pin[]} pins
 * @param {any[]} matches
 * @param {{ gw?: number | null, now?: number }} [opts]
 * @returns {Pin[]}
 */
export function syncPins(pins, matches, { gw = null, now = Date.now() } = {}) {
  let changed = false;
  /** @type {Pin[]} */
  const next = [];
  for (const pin of pins) {
    let p = pin;
    const m = (matches ?? []).find((x) => pinMatches(pin, x));
    if (m) {
      const state = endState(m, now);
      /** @type {Partial<Pin>} */
      const patch = {};
      if (pin.id == null && typeof m.id === "string" && m.id) patch.id = m.id;
      if (pin.fplId == null && Number.isInteger(m.fplId)) patch.fplId = m.fplId;
      if (gw != null && pin.gw !== gw) patch.gw = gw;
      const k = kickoffOf(m);
      if (k != null && pin.kickoff !== k) patch.kickoff = k;
      if (state === "active") {
        if (pin.ended) patch.ended = null;
      } else if (state && pin.ended?.status !== state) {
        patch.ended = { status: state, at: now };
      }
      if (Object.keys(patch).length) {
        p = { ...pin, ...patch };
        changed = true;
      }
    }
    if (p.ended && now - p.ended.at >= EXPIRY_MS) {
      changed = true;
      continue;
    }
    next.push(p);
  }
  return changed ? next : pins;
}

/**
 * Splits pins into those whose match is among `matches` and the rest.
 * @param {Pin[]} pins @param {any[]} matches
 */
export function splitPins(pins, matches) {
  /** @type {Pin[]} */
  const elsewhere = [];
  let here = 0;
  for (const p of pins) {
    if ((matches ?? []).some((m) => pinMatches(p, m))) here++;
    else elsewhere.push(p);
  }
  return { here, elsewhere: elsewhere.sort((a, b) => (a.kickoff ?? Infinity) - (b.kickoff ?? Infinity)) };
}

/* ───────────────────────── The shared store ───────────────────────── */

/** @type {Pin[] | null} */
let current = null;
const subscribers = new Set();
/** @type {Pin[]} */
const NONE = [];

function read() {
  if (current == null) current = parsePins(readJSON(PINS_KEY, null));
  return current;
}

/** @param {Pin[]} next */
function commit(next) {
  if (next === current) return;
  current = next;
  writeJSON(PINS_KEY, { version: PINS_VERSION, pins: next });
  subscribers.forEach((fn) => fn());
}

/** @param {() => void} notify */
export function subscribePins(notify) {
  subscribers.add(notify);
  const onStorage = (/** @type {StorageEvent} */ e) => {
    if (e.key !== PINS_KEY && e.key !== null) return;
    current = null;
    notify();
  };
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    subscribers.delete(notify);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

export const getPins = () => read();
export const getServerPins = () => NONE;

/** Pins or unpins `m`. @param {any} m @param {number | null} [gw] */
export function togglePin(m, gw = null) {
  const pins = read();
  commit(isPinned(pins, m) ? removePin(pins, m) : addPin(pins, m, { gw }));
}

/** @param {Pin} pin */
export function unpinStored(pin) {
  commit(removeStoredPin(read(), pin));
}

/** Records states and drops expired pins for the matches on screen. @param {any[]} matches @param {number | null} [gw] */
export function syncStoredPins(matches, gw = null, now = Date.now()) {
  commit(syncPins(read(), matches, { gw, now }));
}

/** Test helper: forget the in-memory copy so the next read comes from storage. */
export function resetPins() {
  current = null;
}
