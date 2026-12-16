// @ts-check
/**
 * Named copies of the planner squad, kept in this browser, compared, and moved between browsers as a JSON file.
 * An imported file is untrusted: it is size-checked, every squad is checked field by field, and only known
 * fields are kept. Player ids start again each season, so each copy records its season. Pure functions.
 */
import { fromGameweek } from "./fpl.js";
import { countByPos, formationOf, parseSavedSquad } from "./squad.js";

/**
 * @typedef {import("./fpl.js").Fpl} Fpl
 * @typedef {import("./squad.js").Squad} Squad
 * @typedef {{ id: string, name: string, at: number, season: string | null, gw: number | null, squad: Squad,
 *   prices: Record<string, number> }} Snapshot
 */

export const SNAPSHOTS_KEY = "plh-fpl-snapshots-v1";
export const MAX_SNAPSHOTS = 10;
export const MAX_NAME = 40;
export const MAX_IMPORT_BYTES = 100_000;
const FILE = { app: "premier-league-hub", type: "fpl-squads", version: 1 };

const isInt = (/** @type {unknown} */ v) => Number.isInteger(v);
const cleanName = (/** @type {unknown} */ v) =>
  typeof v === "string"
    ? v
        .replace(/\p{Cc}/gu, " ")
        .trim()
        .slice(0, MAX_NAME)
    : "";
const newId = () => `n${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * @param {Squad} squad
 * @param {Fpl} fpl
 * @param {string} name
 * @param {number} at
 * @returns {Snapshot}
 */
export function takeSnapshot(squad, fpl, name, at) {
  const byId = new Map(fpl.players.map((p) => [p.id, p]));
  /** @type {Record<string, number>} */
  const prices = {};
  for (const pick of squad.picks) prices[pick.id] = byId.get(pick.id)?.price ?? pick.paid;
  return {
    id: newId(),
    name: cleanName(name) || "Snapshot",
    at,
    season: fpl.season,
    gw: fromGameweek(fpl),
    squad: structuredClone(squad),
    prices,
  };
}

/** One snapshot, field by field; null when it isn't one. Nothing in it is silently thrown away. */
function parseSnapshot(/** @type {any} */ s) {
  // A time outside what a Date can hold would make the page that formats it throw.
  if (!s || typeof s !== "object" || typeof s.id !== "string" || !isInt(s.at) || s.at <= 0 || s.at > 8.64e15)
    return null;
  const squad = parseSavedSquad(s.squad);
  if (!squad || !squad.picks.length || squad.picks.length !== s.squad.picks.length) return null;
  /** @type {Record<string, number>} */
  const prices = {};
  for (const pick of squad.picks) {
    const price = s.prices?.[pick.id];
    if (isInt(price) && price >= 0 && price <= 2000) prices[pick.id] = price;
  }
  return /** @type {Snapshot} */ ({
    id: s.id.slice(0, 40),
    name: cleanName(s.name) || "Snapshot",
    at: s.at,
    season: typeof s.season === "string" && /^\d{4}-\d{2}$/.test(s.season) ? s.season : null,
    gw: isInt(s.gw) ? s.gw : null,
    squad,
    prices,
  });
}

/** @param {unknown} raw @returns {Snapshot[]} */
export function parseSnapshots(raw) {
  const s = /** @type {any} */ (raw);
  if (!s || typeof s !== "object" || s.v !== 1 || !Array.isArray(s.list)) return [];
  return /** @type {Snapshot[]} */ (s.list.map(parseSnapshot).filter(Boolean)).slice(0, MAX_SNAPSHOTS);
}

/** The new list, or null when it is full: nothing old is dropped to make room. */
export const addSnapshot = (/** @type {Snapshot[]} */ list, /** @type {Snapshot} */ snap) =>
  list.length >= MAX_SNAPSHOTS ? null : [...list, snap];

/** An empty name keeps the old one. */
export const renameSnapshot = (/** @type {Snapshot[]} */ list, /** @type {string} */ id, /** @type {string} */ name) =>
  list.map((s) => (s.id === id ? { ...s, name: cleanName(name) || s.name } : s));

/**
 * Why a snapshot shouldn't be loaded into today's planner.
 * @param {Snapshot} snap
 * @param {Fpl} fpl
 */
export function snapshotIssues(snap, fpl) {
  const byId = new Map(fpl.players.map((p) => [p.id, p]));
  const known = snap.season != null && fpl.season != null;
  const otherSeason = known && snap.season !== fpl.season;
  const mismatched = snap.squad.picks
    .filter((p) => byId.has(p.id) && byId.get(p.id)?.name !== p.name)
    .map((p) => p.name);
  // Ids are only reused between seasons; without a season to go by, a different name is the warning sign.
  return { otherSeason, mismatched, blocked: otherSeason || (!known && mismatched.length > 0) };
}

/** @param {Snapshot} snap @param {Fpl} fpl */
function summary(snap, fpl) {
  const byId = new Map(fpl.players.map((p) => [p.id, p]));
  const { picks, bank, captain } = snap.squad;
  const xi = picks.filter((p) => p.start);
  const eps = xi.map((p) => byId.get(p.id)?.ep ?? null);
  return {
    bank,
    captain: picks.find((p) => p.id === captain)?.name ?? null,
    formation: xi.length ? formationOf(snap.squad) : null,
    counts: countByPos(picks),
    value: picks.reduce((s, p) => s + (snap.prices[p.id] ?? p.paid), 0),
    // FPL's projection for the next gameweek, for both squads as of today; only when every starter has one.
    ep:
      xi.length && eps.every((v) => v != null)
        ? Math.round(eps.reduce((/** @type {number} */ s, v) => s + /** @type {number} */ (v), 0) * 10) / 10
        : null,
  };
}

/**
 * What differs between two squads. Prices are those recorded in each copy; the projection is FPL's today.
 * @param {Snapshot} a
 * @param {Snapshot} b
 * @param {Fpl} fpl
 */
export function compareSquads(a, b, fpl) {
  const inB = new Set(b.squad.picks.map((p) => p.id));
  const inA = new Set(a.squad.picks.map((p) => p.id));
  return {
    onlyA: a.squad.picks.filter((p) => !inB.has(p.id)),
    onlyB: b.squad.picks.filter((p) => !inA.has(p.id)),
    priceChanges: a.squad.picks
      .filter((p) => inB.has(p.id) && a.prices[p.id] != null && b.prices[p.id] != null)
      .filter((p) => a.prices[p.id] !== b.prices[p.id])
      .map((p) => ({ name: p.name, a: a.prices[p.id], b: b.prices[p.id] })),
    a: summary(a, fpl),
    b: summary(b, fpl),
  };
}

export const exportSnapshots = (/** @type {Snapshot[]} */ list) =>
  JSON.stringify({ ...FILE, snapshots: list }, null, 2);

/**
 * The squads in an exported file, under new ids, or why the file is refused. All or nothing: one bad squad
 * refuses the file rather than importing part of it.
 * @param {string} text
 * @param {Snapshot[]} existing
 * @returns {{ ok: true, added: Snapshot[], error?: undefined } | { ok: false, error: string, added?: undefined }}
 */
export function importSnapshots(text, existing) {
  const no = (/** @type {string} */ error) => ({ ok: /** @type {const} */ (false), error });
  if (text.length > MAX_IMPORT_BYTES) return no(`That file is too large (the limit is ${MAX_IMPORT_BYTES / 1000} KB).`);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return no("That file isn’t JSON.");
  }
  if (
    data?.app !== FILE.app ||
    data.type !== FILE.type ||
    data.version !== FILE.version ||
    !Array.isArray(data.snapshots)
  )
    return no("That isn’t a squad file exported from this site.");
  if (!data.snapshots.length) return no("That file has no squads in it.");
  if (existing.length + data.snapshots.length > MAX_SNAPSHOTS)
    return no(`There isn’t room: ${MAX_SNAPSHOTS} snapshots at most. Delete some first.`);
  /** @type {Snapshot[]} */
  const added = [];
  for (const [i, raw] of data.snapshots.entries()) {
    const snap = parseSnapshot(raw);
    if (!snap) return no(`Squad ${i + 1} in that file is damaged, so nothing was imported.`);
    added.push({ ...snap, id: newId() });
  }
  return { ok: true, added };
}
