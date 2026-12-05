// @ts-check
/**
 * Matchday logic: how a gameweek's matches group and progress, who scored, and which clubs have no match or
 * two. Pure functions over lib/league.js matches and FPL's fixture list; gameweek numbers are FPL's.
 */
import { matchPhase } from "./hero.js";

/**
 * @typedef {{ kind: "goal" | "penalty" | "own-goal" | "red", minute: string, teamId: string,
 *   playerId: string | null, name: string | null }} MatchDetail
 * @typedef {"live" | "upcoming" | "awaiting" | "completed" | "postponed"} Group
 */

/** @param {any} m @param {number} now @returns {Group} */
export function groupOfMatch(m, now) {
  const phase = matchPhase(m, now);
  if (phase === "live" || phase === "completed" || phase === "postponed") return phase;
  return phase === "kickoff-passed" || phase === "unconfirmed" ? "awaiting" : "upcoming";
}

/**
 * @param {any[]} matches
 * @param {number} now
 * @returns {Record<Group, any[]>}
 */
export function groupMatches(matches, now) {
  /** @type {Record<Group, any[]>} */
  const out = { live: [], upcoming: [], awaiting: [], completed: [], postponed: [] };
  for (const m of matches) out[groupOfMatch(m, now)].push(m);
  return out;
}

/** First and last kick-off of the dated matches, or null when none has a date. @param {{ date: Date | null }[]} matches */
export function dateRange(matches) {
  const times = matches.flatMap((m) => (m.date ? [m.date.getTime()] : []));
  return times.length ? { from: new Date(Math.min(...times)), to: new Date(Math.max(...times)) } : null;
}

/** How soon before kick-off the scoreboard starts being fetched again. */
const POLL_LEAD_MS = 5 * 60e3;

/**
 * Should the scoreboard be fetched again every minute? Only while a match is in play, about to start, or
 * past its kick-off without a status yet.
 * @param {any[]} matches
 * @param {number} now
 */
export function needsPolling(matches, now) {
  return matches.some((m) => {
    if (m.source === "fpl") return false;
    const phase = matchPhase(m, now);
    if (phase === "live" || phase === "kickoff-passed") return true;
    return phase === "upcoming" && m.date.getTime() - now <= POLL_LEAD_MS;
  });
}

/**
 * Clubs with no fixture in a gameweek (blank) or more than one (double), from FPL's fixture list. Empty when
 * the gameweek has no fixtures at all, which means "not known", not "every club is blank".
 * @param {{ gameweek: number | null, home: string, away: string }[] | null} fixtures
 * @param {number} gameweek
 * @param {string[]} slugs
 */
export function blankAndDouble(fixtures, gameweek, slugs) {
  const week = (fixtures ?? []).filter((f) => f.gameweek === gameweek);
  if (!week.length) return { blank: /** @type {string[]} */ ([]), double: /** @type {string[]} */ ([]) };
  const count = new Map(slugs.map((s) => [s, 0]));
  for (const f of week) for (const s of [f.home, f.away]) count.set(s, (count.get(s) ?? 0) + 1);
  return {
    blank: slugs.filter((s) => count.get(s) === 0),
    double: slugs.filter((s) => (count.get(s) ?? 0) > 1),
  };
}

/**
 * One side's goals and red cards, one entry per player with every minute: "Saka 12', 60' (pen)". ESPN
 * credits an own goal to the side it counts for.
 * @param {MatchDetail[] | undefined} details
 * @param {string} teamId
 */
export function sideDetails(details, teamId) {
  /** @type {{ key: string, playerId: string | null, name: string, red: boolean, minutes: string[] }[]} */
  const out = [];
  for (const d of details ?? []) {
    if (d.teamId !== teamId) continue;
    const red = d.kind === "red";
    const name = d.name ?? "Unnamed player";
    const key = `${red ? "red" : "goal"}-${d.playerId ?? name}`;
    const note = d.kind === "penalty" ? " (pen)" : d.kind === "own-goal" ? " (og)" : "";
    const found = out.find((x) => x.key === key);
    if (found) found.minutes.push(`${d.minute}${note}`);
    else out.push({ key, playerId: d.playerId, name, red, minutes: [`${d.minute}${note}`] });
  }
  return out.sort((a, b) => Number(a.red) - Number(b.red));
}

/* ───────────────────────── One status for a match, and the gameweek summary ───────────────────────── */

/**
 * @typedef {"completed" | "live" | "upcoming" | "awaiting" | "postponed" | "cancelled" | "abandoned" | "unknown"} MatchStatus
 */

const CANCELLED = /cancel/i;
const ABANDONED = /abandon|suspend|forfeit|void/i;

/**
 * The one place a match's status is decided for counting and ordering. Never "completed" from a score alone: ESPN
 * must say the match is finished (`state` "post", not flagged incomplete), or the row comes from FPL's finished flag.
 *   completed   finished
 *   live        in play
 *   upcoming    not started, including a kick-off that has just passed with no status yet
 *   postponed / cancelled   from ESPN's status text
 *   abandoned   abandoned, suspended or forfeited: neither live, finished nor still to come
 *   unknown     no usable status (a stale "scheduled" long after kick-off, no date)
 * @param {any} m
 * @param {number} [now]
 * @returns {MatchStatus}
 */
export function classifyMatch(m, now = Date.now()) {
  if (!m) return "unknown";
  const text = String(m.statusDetail ?? "");
  if (m.postponed) return CANCELLED.test(text) ? "cancelled" : "postponed";
  if (m.state === "in") return ABANDONED.test(text) ? "abandoned" : "live";
  if (m.state === "post") {
    if (ABANDONED.test(text)) return "abandoned";
    if (m.source !== "fpl" && m.completed === false) return "unknown";
    return "completed";
  }
  const phase = matchPhase(m, now);
  if (phase === "upcoming") return "upcoming";
  // Kick-off has been reached but ESPN still says "scheduled": not remaining, not live, not finished.
  return phase === "kickoff-passed" || phase === "unconfirmed" ? "awaiting" : "unknown";
}

const validScore = (/** @type {unknown} */ n) => typeof n === "number" && Number.isInteger(n) && n >= 0;
/** A stable identity for a fixture: ESPN's event id, else FPL's fixture id. @param {any} m */
const identity = (m) => m?.id ?? (m?.fplId != null ? `fpl-${m.fplId}` : null);

/**
 * Counts for a gameweek's matches. Played means finished, never "has a score"; live matches are counted apart and
 * their goals kept in `liveGoals`, never mixed into `goals`; goals, draws and wins come only from finished matches
 * with two valid scores. A fixture seen twice (same identity) is counted once.
 * @param {any[]} matches
 * @param {number} [now]
 */
export function summariseGameweek(matches, now = Date.now()) {
  const out = {
    total: 0,
    played: 0,
    live: 0,
    remaining: 0,
    /** Kick-off reached, ESPN has not yet said whether the match started. Not part of `remaining`. */
    awaiting: 0,
    goals: 0,
    draws: 0,
    homeWins: 0,
    awayWins: 0,
    /** Finished matches with two valid scores: the ones `goals`, `draws` and the wins are drawn from. */
    scored: 0,
    /** Finished matches whose score is missing or invalid. */
    unscored: 0,
    /** Finished matches whose result comes from FPL, not ESPN. */
    fromFpl: 0,
    /** Goals in matches in play now (valid scores only), kept apart from `goals`. */
    liveGoals: 0,
    postponed: 0,
    cancelled: 0,
    abandoned: 0,
    unknown: 0,
  };
  const seen = new Set();
  for (const m of matches ?? []) {
    const id = identity(m);
    if (id != null) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    out.total++;
    const status = classifyMatch(m, now);
    const ok = validScore(m?.home?.score) && validScore(m?.away?.score);
    if (status === "completed") {
      out.played++;
      if (m.source === "fpl") out.fromFpl++;
      if (!ok) {
        out.unscored++;
        continue;
      }
      out.scored++;
      out.goals += m.home.score + m.away.score;
      if (m.home.score === m.away.score) out.draws++;
      else if (m.home.score > m.away.score) out.homeWins++;
      else out.awayWins++;
    } else if (status === "live") {
      out.live++;
      if (ok) out.liveGoals += m.home.score + m.away.score;
    } else if (status === "upcoming") out.remaining++;
    else if (status === "awaiting") out.awaiting++;
    else out[status]++;
  }
  return out;
}

/* ───────────────────────── Order on the matchday page ───────────────────────── */

const kickoffTime = (/** @type {any} */ m) => (Number.isFinite(m?.date?.getTime?.()) ? m.date.getTime() : Infinity);
const tie = (/** @type {any} */ m) => String(m?.id ?? (m?.fplId != null ? `fpl-${m.fplId}` : ""));

/**
 * The matches in the order the page shows them: live, then upcoming, then finished, then postponed (the groups of
 * `groupMatches`); inside each group pinned matches first, then by kick-off, then by id so the order never depends
 * on how the provider happened to list them. Returns new arrays; the input is not changed.
 * @param {any[]} matches
 * @param {(m: any) => boolean} isPinned
 * @param {number} [now]
 * @returns {Record<Group, any[]>}
 */
export function orderMatches(matches, isPinned, now = Date.now()) {
  const groups = groupMatches(matches ?? [], now);
  /** @type {Map<any, boolean>} */
  const pinned = new Map();
  for (const m of matches ?? []) pinned.set(m, !!isPinned(m));
  const order = (/** @type {any} */ a, /** @type {any} */ b) => {
    const p = Number(pinned.get(b)) - Number(pinned.get(a));
    if (p) return p;
    const ta = kickoffTime(a);
    const tb = kickoffTime(b);
    if (ta !== tb) return ta < tb ? -1 : 1;
    const ia = tie(a);
    const ib = tie(b);
    return ia < ib ? -1 : ia > ib ? 1 : 0;
  };
  for (const g of /** @type {Group[]} */ (Object.keys(groups))) groups[g] = [...groups[g]].sort(order);
  return groups;
}
