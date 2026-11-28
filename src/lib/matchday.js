// @ts-check
/**
 * Matchday logic: how a gameweek's matches group and progress, who scored, and which clubs have no match or
 * two. Pure functions over lib/league.js matches and FPL's fixture list; gameweek numbers are FPL's.
 */
import { matchPhase } from "./hero.js";

/**
 * @typedef {{ kind: "goal" | "penalty" | "own-goal" | "red", minute: string, teamId: string,
 *   playerId: string | null, name: string | null }} MatchDetail
 * @typedef {"live" | "upcoming" | "completed" | "postponed"} Group
 */

/** @param {any} m @param {number} now @returns {Group} */
export function groupOfMatch(m, now) {
  const phase = matchPhase(m, now);
  return phase === "live" || phase === "completed" || phase === "postponed" ? phase : "upcoming";
}

/**
 * @param {any[]} matches
 * @param {number} now
 * @returns {Record<Group, any[]>}
 */
export function groupMatches(matches, now) {
  /** @type {Record<Group, any[]>} */
  const out = { live: [], upcoming: [], completed: [], postponed: [] };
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
