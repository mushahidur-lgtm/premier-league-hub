// @ts-check
/**
 * Opt-in alerts for followed and pinned matches: the visitor's choices, which alerts have been given, and what
 * is new since the last look. No page text is stored.
 *
 *   plh-notify-v1    { version: 1, on, browser, followed, pinned, goal, red, yellow, fulltime }
 *   plh-notified-v1  { version: 1, seen: { [key]: time } }, kept 48 hours, at most `MAX_SEEN`
 *
 * Detection reuses the celebration tracker (celebrate.js) for goals and full time, in its own instance, and adds
 * cards. The first look at a match is always silent, so a reload never replays it. A key is built from the match,
 * kind, side and number, never from a provider's event id, so the scoreboard and the match centre agree.
 */
import { announcement, createCelebrationTracker, GAP_MS } from "./celebrate.js";
import { resetPrefs } from "./notify-prefs.js";
import { readJSON, STORAGE_PREFIX, writeJSON } from "./storage.js";

export * from "./notify-prefs.js";

export const SEEN_KEY = `${STORAGE_PREFIX}notified-v1`;
export const KEEP_MS = 48 * 3600e3;
export const MAX_SEEN = 500;

/* ───────────────────────── Given once ───────────────────────── */

/** Used when storage is unavailable, so one tab still never repeats itself. @type {Record<string, number>} */
let seenMemory = {};

/** @param {number} now @returns {Record<string, number>} */
function readSeen(now) {
  const raw = /** @type {any} */ (readJSON(SEEN_KEY, null));
  const stored = raw?.version === 1 && raw.seen && typeof raw.seen === "object" ? raw.seen : {};
  const out = /** @type {Record<string, number>} */ ({});
  for (const [k, t] of Object.entries({ ...seenMemory, ...stored }))
    if (typeof t === "number" && now - t < KEEP_MS) out[k] = t;
  return out;
}

/**
 * Takes the right to give one alert: false when it has been given already, in this tab or another. Storage is read
 * at the moment of claiming; two tabs claiming within the same instant could still both succeed (the browser
 * notification's `tag` then keeps them as one).
 * @param {{ key: string, base?: string }} alert `base` is the key without the scorer's name @param {number} [now]
 */
export function claim({ key, base }, now = Date.now()) {
  const seen = readSeen(now);
  if (key in seen) return false;
  // The same goal seen with a name in one place and without it in another.
  if (base && (key === base ? Object.keys(seen).some((k) => k.startsWith(base)) : base in seen)) return false;
  // The newest others, and always the one just claimed.
  const kept = Object.fromEntries([
    ...Object.entries(seen)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_SEEN - 1),
    [key, now],
  ]);
  seenMemory = kept;
  writeJSON(SEEN_KEY, { version: 1, seen: kept });
  return true;
}

/* ───────────────────────── What is new ───────────────────────── */

/** @typedef {{ key: string, base?: string, type: "goal" | "red" | "yellow" | "fulltime", matchId: string,
 *   title: string, body: string }} Alert */

const cardList = (/** @type {any} */ m) => [
  ...(m.details ?? []).filter((/** @type {any} */ d) => d.kind === "red"),
  ...(m.bookings ?? []),
];
/** Identity of one card: player, else minute, plus which of identical ones it is. @param {any[]} list */
function cardKeys(list) {
  /** @type {Map<string, number>} */
  const count = new Map();
  return list.map((d) => {
    const base = `${d.kind}|${d.teamId}|${d.playerId ?? d.name ?? d.minute}`;
    const n = count.get(base) ?? 0;
    count.set(base, n + 1);
    return `${base}|${n}`;
  });
}

export function createAlertTracker() {
  const goals = createCelebrationTracker();
  /** @type {Map<string, { at: number, cards: Set<string> }>} */
  const cards = new Map();

  /**
   * @param {any[]} matches @param {{ at?: number }} [opts] when the data was produced
   * @returns {Alert[]}
   */
  function observe(matches, { at = Date.now() } = {}) {
    /** @type {Alert[]} */
    const out = [];
    for (const c of goals.observe(matches, { at })) {
      const title = `${c.home.short} ${c.home.score}–${c.away.score} ${c.away.short}`;
      if (c.type === "fulltime") {
        out.push({ key: `${c.matchId}|fulltime`, type: "fulltime", matchId: c.matchId, title, body: announcement(c) });
        continue;
      }
      const n = c.side === "home" ? c.home.score : c.away.score;
      const base = `${c.matchId}|goal|${c.side}|${n}|`;
      // The scorer is part of the key, so a goal after one ruled out by VAR is still told.
      out.push({
        key: `${base}${c.scorer?.name ?? ""}`,
        base,
        type: "goal",
        matchId: c.matchId,
        title,
        body: announcement(c),
      });
    }
    for (const m of matches ?? []) {
      if (typeof m?.id !== "string" || m.source === "fpl") continue;
      const prev = cards.get(m.id);
      if (prev && at < prev.at) continue;
      const list = cardList(m);
      const keys = cardKeys(list);
      const known = new Set(prev?.cards);
      if (prev && at - prev.at <= GAP_MS) {
        list.forEach((d, i) => {
          if (known.has(keys[i])) return;
          const team = String(d.teamId) === String(m.home?.id) ? m.home : m.away;
          const word = d.kind === "red" ? "Red card" : "Yellow card";
          out.push({
            key: `${m.id}|${keys[i]}`,
            type: d.kind,
            matchId: m.id,
            title: `${m.home?.short} v ${m.away?.short}`,
            body: `${word} for ${team?.short}. ${[d.name, d.minute].filter(Boolean).join(" ")}`.trim(),
          });
        });
      }
      for (const k of keys) known.add(k);
      cards.set(m.id, { at, cards: known });
    }
    return out;
  }

  return { observe };
}

/* ───────────────────────── Browser notifications ───────────────────────── */

/** @returns {"unsupported" | "default" | "granted" | "denied"} */
export function browserPermission() {
  return typeof Notification === "function" ? Notification.permission : "unsupported";
}

/**
 * Shows a browser notification. Through the service worker's registration where there is one: that is the only way
 * most phones allow (they throw from `new Notification`), and a tap then opens the match (sw.js). Otherwise the
 * plain constructor, as on a desktop without a worker. False when neither works.
 * @param {{ title: string, body: string, key: string, matchId?: string }} alert
 * @returns {Promise<boolean>}
 */
export async function showBrowserNotification({ title, body, key, matchId }) {
  if (browserPermission() !== "granted") return false;
  try {
    const sw = navigator.serviceWorker;
    let reg = await sw?.getRegistration?.(import.meta.env?.BASE_URL ?? "/");
    // Early in a first visit the worker is still installing: wait a moment for it rather than fall back to a
    // constructor that phones refuse.
    if (reg && !reg.active) {
      let timer;
      reg = await Promise.race([
        sw.ready,
        new Promise((resolve) => (timer = setTimeout(() => resolve(null), 3000))),
      ]).finally(() => clearTimeout(timer));
    }
    if (reg?.active && typeof reg.showNotification === "function") {
      await reg.showNotification(title, { body, tag: key, data: { matchId: matchId ?? null } });
      return true;
    }
  } catch {
    /* fall back to the constructor */
  }
  try {
    new Notification(title, { body, tag: key });
    return true;
  } catch {
    return false;
  }
}

/** Test helper. */
export function resetNotify() {
  resetPrefs();
  seenMemory = {};
}
