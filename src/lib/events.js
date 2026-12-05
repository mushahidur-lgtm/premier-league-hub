// @ts-check
/**
 * The events list: goals, red cards and VAR decisions of matches in play (and just finished), newest first.
 *
 * Built fresh from the matches on every update, never accumulated, so nothing can appear twice across polls, a
 * reordered response gives the same list, and an event ESPN changes (a minute corrected, a goal taken away by VAR)
 * simply changes or goes. Identity is only used to key rows and to keep two identical-looking goals apart: ESPN's
 * event id when the data has one (match centre), else kind, minute and name (the scoreboard sends no ids).
 *
 * Honesty rules: a name, minute or score is shown only when ESPN gave it; the score "after" a goal is shown only
 * when the goals listed add up to the match's score; a score that is ahead of the listed goals appears as its own
 * kind of row ("score", no scorer, no minute) so it is never mistaken for a reported goal; a VAR row carries ESPN's
 * own words and is never tied to a player.
 */
import { goalKeys, minuteValue } from "./celebrate.js";
import { classifyMatch } from "./matchday.js";

const GOALS = new Set(["goal", "penalty", "own-goal"]);
/** How long after kick-off a finished match's events are still listed. */
const RECENT_MS = 4 * 3600e3;
export const MAX_EVENTS = 20;

/**
 * @typedef {{ key: string, matchId: string | null, home: string, away: string, kind: "goal" | "penalty" | "own-goal" | "red" | "var" | "score",
 *   side: "home" | "away" | null, team: string | null, name: string | null, minute: string | null, order: number, at: number | null,
 *   score: { home: number, away: number } | null, text: string | null, kickoff: number }} LiveEvent
 */

const validScore = (/** @type {unknown} */ n) => typeof n === "number" && Number.isInteger(n) && n >= 0;
const short = (/** @type {any} */ t) => String(t?.short ?? t?.name ?? "");

/**
 * Events of one match, in no particular order.
 * `details`: { id?, kind, minute, teamId, name, text? } with kind goal, penalty, own-goal, red or var.
 * @param {any} m
 * @returns {LiveEvent[]}
 */
export function matchEvents(m) {
  const details = Array.isArray(m?.details) ? m.details : [];
  const homeId = String(m?.home?.id ?? "");
  const awayId = String(m?.away?.id ?? "");
  if (!homeId || !awayId) return [];
  const home = short(m.home);
  const away = short(m.away);
  const kickoff = Number.isFinite(m.date?.getTime?.()) ? m.date.getTime() : 0;
  const keys = goalKeys(details);
  const sideOf = (/** @type {string} */ teamId) => (teamId === homeId ? "home" : teamId === awayId ? "away" : null);
  /** @type {LiveEvent[]} */
  const out = [];
  details.forEach((/** @type {any} */ d, /** @type {number} */ i) => {
    const kind = d?.kind;
    if (!GOALS.has(kind) && kind !== "red" && kind !== "var") return;
    const side = sideOf(String(d.teamId ?? ""));
    const minute = d.minute ? String(d.minute) : null;
    out.push({
      key: `${m.id ?? ""}|${keys[i]}`,
      matchId: m.id ?? null,
      home,
      away,
      kind,
      side,
      team: side === "home" ? home : side === "away" ? away : null,
      name: kind === "var" ? null : d.name ? String(d.name) : null,
      minute,
      order: minute ? minuteValue(minute) : -1,
      at: Number.isFinite(d.at) ? d.at : null,
      score: null,
      text: kind === "var" && d.text ? String(d.text) : null,
      kickoff,
    });
  });
  // The score after each goal, only when the listed goals add up to the match's score.
  const goals = out.filter((e) => GOALS.has(e.kind) && e.side).sort((a, b) => a.order - b.order);
  const listed = {
    home: goals.filter((e) => e.side === "home").length,
    away: goals.filter((e) => e.side === "away").length,
  };
  const scored = validScore(m.home?.score) && validScore(m.away?.score);
  if (scored && listed.home === m.home.score && listed.away === m.away.score && goals.every((e) => e.minute)) {
    const run = { home: 0, away: 0 };
    for (const e of goals) {
      run[/** @type {"home" | "away"} */ (e.side)]++;
      e.score = { ...run };
    }
  }
  // A live score ahead of the goals listed: say so, as a score change and not a reported goal.
  if (scored && classifyMatch(m) === "live") {
    for (const side of /** @type {const} */ (["home", "away"])) {
      const ahead = m[side].score - listed[side];
      for (let i = 0; i < ahead; i++) {
        out.push({
          key: `${m.id ?? ""}|score|${side}|${listed[side] + i + 1}`,
          matchId: m.id ?? null,
          home,
          away,
          kind: "score",
          side,
          team: side === "home" ? home : away,
          name: null,
          minute: null,
          order: Infinity,
          at: null,
          score: null,
          text: null,
          kickoff,
        });
      }
    }
  }
  return out;
}

/**
 * Newest first. When every event carries ESPN's real-world time (match centre key events do; the scoreboard's
 * goal and card details do not) the order is by that time. Otherwise it is by match minute: score changes still
 * awaiting details first, then events by minute (latest first), then events with no minute. Across matches the
 * minute is the match's own clock, so that order is not exact chronology. Ties: later kick-off, then key.
 * @param {LiveEvent} a @param {LiveEvent} b
 */
const byMinute = (a, b) => b.order - a.order || b.kickoff - a.kickoff || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
/** @param {LiveEvent} a @param {LiveEvent} b */
const byTime = (a, b) => /** @type {number} */ (b.at) - /** @type {number} */ (a.at) || byMinute(a, b);

/** True when the events are ordered by real timestamps rather than match minutes. @param {LiveEvent[]} list */
export const isTimeOrdered = (list) => list.length > 0 && list.every((e) => e.at != null);

/** Sorts in place. @param {LiveEvent[]} list */
export const sortNewest = (list) => list.sort(isTimeOrdered(list) ? byTime : byMinute);

/**
 * The events of matches in play and of matches that finished within the last few hours, newest first, at most
 * `limit`. `total` is how many there were before the cut.
 * @param {any[]} matches
 * @param {number} [now]
 * @param {number} [limit]
 */
export function liveEvents(matches, now = Date.now(), limit = MAX_EVENTS) {
  /** @type {LiveEvent[]} */
  const all = [];
  const seen = new Set();
  for (const m of matches ?? []) {
    if (!m || m.source === "fpl") continue;
    if (m.id != null) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
    }
    const status = classifyMatch(m, now);
    const t = m.date?.getTime?.();
    const recent = status === "completed" && Number.isFinite(t) && now - t <= RECENT_MS;
    if (status === "live" || recent) all.push(...matchEvents(m));
  }
  sortNewest(all);
  return {
    events: all.slice(0, limit),
    total: all.length,
    live: (matches ?? []).filter((m) => m && classifyMatch(m, now) === "live").length,
  };
}

/**
 * A match centre summary as a match whose details are its key events (goals, penalties, own goals, red cards, VAR),
 * with ESPN's event ids.
 * @param {any} summary
 */
export function summaryAsEventsMatch(summary) {
  const m = summary?.match;
  if (!m) return null;
  const details = (summary.events ?? [])
    .filter((/** @type {any} */ e) => GOALS.has(e.kind) || e.kind === "red" || e.kind === "var")
    .map((/** @type {any} */ e) => ({
      id: e.id,
      kind: e.kind,
      minute: e.minute,
      teamId: e.teamId,
      name: e.primary,
      text: e.text,
      at: e.at,
    }));
  return { ...m, details };
}

/** One match's events, newest first. @param {any} m */
export const eventsForMatch = (m) => sortNewest(matchEvents(m));
