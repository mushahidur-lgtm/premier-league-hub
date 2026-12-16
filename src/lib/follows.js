// @ts-check
/**
 * Followed clubs and players: a visitor's own lists, kept in this browser only (localStorage, no account).
 *
 * Storage: key `plh-follows-v1`, value `{ version: 1, clubs: slug[], players: FollowedPlayer[], homeMode }`.
 * `homeMode` is null until the visitor picks a home page view. A player's `name` and `club` are only the labels
 * last seen, so a player who has left the data can still be named and unfollowed.
 *
 * The primary club (`plh-my-club-v1`, lib/storage.js) counts as followed without being stored here: see
 * `followedClubs`. A stored slug that is no longer in clubs.js is kept and reported as unavailable.
 *
 * Unlike pins, a full list refuses the new follow rather than dropping the oldest one.
 */
import { useSyncExternalStore } from "react";
import { clubBySlug } from "../config/clubs.js";
import { readJSON, STORAGE_PREFIX } from "./storage.js";

export const FOLLOWS_KEY = `${STORAGE_PREFIX}follows-v1`;
export const FOLLOWS_VERSION = 1;
export const MAX_CLUBS = 20;
export const MAX_PLAYERS = 50;

const SLUG = /^[a-z0-9-]{1,40}$/;
const PLAYER_ID = /^[0-9]{1,12}$/;
const MAX_NAME = 60;

/**
 * @typedef {{ id: string, name: string, club: string | null }} FollowedPlayer
 * @typedef {"mine" | "league"} HomeMode
 * @typedef {{ clubs: string[], players: FollowedPlayer[], homeMode: HomeMode | null }} Follows
 */

/** @type {Follows} */
export const EMPTY_FOLLOWS = Object.freeze({ clubs: [], players: [], homeMode: null });

const isObj = (/** @type {unknown} */ v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isSlug = (/** @type {unknown} */ v) => typeof v === "string" && SLUG.test(v);
const isHomeMode = (/** @type {unknown} */ v) => v === "mine" || v === "league";

/** One stored player, checked field by field; null when it cannot be used. @param {any} p @returns {FollowedPlayer | null} */
function parsePlayer(p) {
  if (!isObj(p) || typeof p.id !== "string" || !PLAYER_ID.test(p.id)) return null;
  if (typeof p.name !== "string" || !p.name.trim()) return null;
  return { id: p.id, name: p.name.trim().slice(0, MAX_NAME), club: isSlug(p.club) ? p.club : null };
}

/** Saved follows from whatever was in storage; never throws. @param {unknown} raw @returns {Follows} */
export function parseFollows(raw) {
  const r = /** @type {any} */ (raw);
  if (!isObj(r) || r.version !== FOLLOWS_VERSION) return EMPTY_FOLLOWS;
  const clubs = /** @type {string[]} */ ([...new Set((Array.isArray(r.clubs) ? r.clubs : []).filter(isSlug))]);
  const seen = new Set();
  /** @type {FollowedPlayer[]} */
  const players = [];
  for (const item of Array.isArray(r.players) ? r.players : []) {
    const p = parsePlayer(item);
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    players.push(p);
  }
  return {
    clubs: clubs.slice(0, MAX_CLUBS),
    players: players.slice(0, MAX_PLAYERS),
    homeMode: isHomeMode(r.homeMode) ? r.homeMode : null,
  };
}

/** Follows or unfollows a club; the same object when nothing can change. @param {Follows} s @param {string} slug */
export function withClubToggled(s, slug) {
  if (s.clubs.includes(slug)) return { ...s, clubs: s.clubs.filter((c) => c !== slug) };
  if (!isSlug(slug) || s.clubs.length >= MAX_CLUBS) return s;
  return { ...s, clubs: [...s.clubs, slug] };
}

/** Follows or unfollows a player. @param {Follows} s @param {FollowedPlayer} player */
export function withPlayerToggled(s, player) {
  if (s.players.some((p) => p.id === player.id)) return { ...s, players: s.players.filter((p) => p.id !== player.id) };
  const p = parsePlayer(player);
  if (!p || s.players.length >= MAX_PLAYERS) return s;
  return { ...s, players: [...s.players, p] };
}

/**
 * The clubs to show as followed: the primary club first, then the followed ones in clubs.js order of following,
 * each once. Slugs that are not in clubs.js come back separately.
 * @param {Follows} s @param {string | null} primary
 */
export function followedClubs(s, primary) {
  const slugs = [...new Set([...(primary ? [primary] : []), ...s.clubs])];
  const clubs = slugs.flatMap((slug) => clubBySlug(slug) ?? []);
  return { clubs, unavailable: slugs.filter((slug) => !clubBySlug(slug)) };
}

/* ───────────────────────── The shared store ───────────────────────── */

/** @type {Follows | null} */
let current = null;
/** Set when storage refused a write: the in-memory copy is then the only one. */
let memoryOnly = false;
const subscribers = new Set();

/** @returns {Follows} */
export function getFollows() {
  if (current == null) current = parseFollows(readJSON(FOLLOWS_KEY, null));
  return current;
}

export const getServerFollows = () => EMPTY_FOLLOWS;

/** @param {Follows} next */
function commit(next) {
  if (next === current) return;
  current = next;
  try {
    localStorage.setItem(FOLLOWS_KEY, JSON.stringify({ version: FOLLOWS_VERSION, ...next }));
    memoryOnly = false;
  } catch {
    memoryOnly = true;
  }
  subscribers.forEach((fn) => fn());
}

/** @param {() => void} notify */
export function subscribeFollows(notify) {
  subscribers.add(notify);
  const onStorage = (/** @type {StorageEvent} */ e) => {
    if (e.key !== FOLLOWS_KEY && e.key !== null) return;
    if (!memoryOnly) current = null;
    notify();
  };
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    subscribers.delete(notify);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

/** @param {string} slug */
export const toggleClub = (slug) => commit(withClubToggled(getFollows(), slug));

/** @param {FollowedPlayer} player */
export const togglePlayer = (player) => commit(withPlayerToggled(getFollows(), player));

/** @param {HomeMode} mode */
export function setHomeMode(mode) {
  const s = getFollows();
  if (isHomeMode(mode) && s.homeMode !== mode) commit({ ...s, homeMode: mode });
}

/** Records a followed player's newer name or club. @param {FollowedPlayer} seen */
export function updatePlayerLabels(seen) {
  const s = getFollows();
  const next = parsePlayer(seen);
  const old = next && s.players.find((p) => p.id === next.id);
  if (!next || !old || (old.name === next.name && old.club === next.club)) return;
  commit({ ...s, players: s.players.map((p) => (p === old ? next : p)) });
}

/** What the visitor follows, shared by every component that shows or changes it. */
export const useFollows = () => useSyncExternalStore(subscribeFollows, getFollows, getServerFollows);

/** Test helper: forget the in-memory copy so the next read comes from storage. */
export function resetFollows() {
  current = null;
  memoryOnly = false;
}
