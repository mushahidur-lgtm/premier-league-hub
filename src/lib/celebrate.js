// @ts-check
/**
 * Goal and full-time celebrations: pure detection over successive looks at a match.
 *
 * A tracker remembers, per match, what it last saw and what it has already celebrated. `observe()` takes the
 * latest matches and returns only what is new since the previous look:
 *
 *   - the first look at a match is a silent baseline (page load, refresh, a match first reached later);
 *   - a goal is celebrated once per goal, from ESPN's goal details when it sends them (scorer, minute), else
 *     from the score alone; a score going down (VAR) never celebrates and lowers the count, so the next real
 *     goal still does;
 *   - full time is celebrated only when a match seen before, not yet finished, is now finished with valid scores,
 *     once per match (also after a long gap, e.g. a hidden tab; a level score settled on penalties names the
 *     shootout winner);
 *     postponed, abandoned, suspended and FPL-only rows never get one;
 *   - a match not seen for `GAP_MS` is silently re-baselined, so coming back to the page after a while never
 *     replays what happened meanwhile.
 *
 * Matches are the shapes lib/parsers.js produces (scoreboard events and match-centre headers); `details` is a
 * list of { kind, minute, teamId, name }.
 */
import { clubByEspnId } from "../config/clubs.js";

/** Longer than this between two looks at a match (about three polls) and the next look is a fresh baseline. */
export const GAP_MS = 4 * 60e3;
/** Full time is still celebrated after a longer gap (a hidden tab), as long as it was this recent. */
export const FULL_TIME_GAP_MS = 6 * 3600e3;
/** How long a celebration stays on screen. */
export const GOAL_MS = 4500;
export const FULL_TIME_MS = 6500;

const GOAL_KINDS = new Set(["goal", "penalty", "own-goal"]);
/** Statuses that end a match without a result worth celebrating. */
const NO_RESULT = /postpone|cancel|abandon|suspend|forfeit|delay|interrupt|void/i;

/**
 * @typedef {{ id: string, name: string, short: string, logo: string | null, score: number, shootout: number | null, colour: string | null }} Side
 * @typedef {{ type: "goal", id: string, matchId: string, side: "home" | "away", home: Side, away: Side,
 *   scorer: { name: string | null, minute: string, kind: string } | null, before: { home: number, away: number } }} GoalCelebration
 * @typedef {{ type: "fulltime", id: string, matchId: string, home: Side, away: Side,
 *   winner: "home" | "away" | null, penalties: { home: number, away: number } | null }} FullTimeCelebration
 * @typedef {GoalCelebration | FullTimeCelebration} Celebration
 * @typedef {{ at: number, state: string, score: { home: number, away: number } | null,
 *   done: { home: number, away: number }, details: boolean, src: string,
 *   claimed: { home: Set<string>, away: Set<string> }, seq: number }} Seen
 */

const validScore = (/** @type {unknown} */ n) => typeof n === "number" && Number.isInteger(n) && n >= 0;

/** @param {any} m @param {"home" | "away"} side @returns {Side | null} */
function sideOf(m, side) {
  const t = m?.[side];
  if (!t || typeof t.id !== "string" || !t.id) return null;
  const name = t.name ?? t.short ?? "";
  return {
    id: t.id,
    name,
    short: t.short ?? name,
    logo: t.logo ?? null,
    score: validScore(t.score) ? t.score : 0,
    shootout: validScore(t.shootout) ? t.shootout : null,
    colour: clubByEspnId(t.id)?.colors?.primary ?? null,
  };
}

/** Sort key for ESPN minutes: "45'+2'" -> 45.02, "90'+7'" -> 90.07, unknown -> Infinity. @param {string} minute */
export function minuteValue(minute) {
  const m = /(\d+)\s*'?\s*(?:\+\s*(\d+))?/.exec(minute ?? "");
  return m ? Number(m[1]) + Number(m[2] ?? 0) / 100 : Infinity;
}

/** Goals a side has been credited with, in ESPN's order. An own goal is credited to the side it counts for. */
function goalsFor(/** @type {any} */ m, /** @type {string} */ teamId) {
  return (Array.isArray(m?.details) ? m.details : []).filter(
    (/** @type {any} */ d) => GOAL_KINDS.has(d?.kind) && String(d.teamId) === teamId,
  );
}

/** A key per listed goal: ESPN's event id when there is one, else its content plus how many identical ones came before. @param {any[]} list */
export function goalKeys(list) {
  /** @type {Map<string, number>} */
  const count = new Map();
  return list.map((g) => {
    if (g?.id != null) return `id:${g.id}`;
    const base = `${g?.kind}|${g?.minute}|${g?.name ?? ""}`;
    const n = count.get(base) ?? 0;
    count.set(base, n + 1);
    return `${base}#${n}`;
  });
}

/** Is there any reason to think this match's result is not a plain finished match? @param {any} m */
function noResult(m) {
  return (
    !!m.postponed ||
    m.completed === false ||
    m.source === "fpl" ||
    NO_RESULT.test(`${m.statusDetail ?? ""} ${m.status?.name ?? ""} ${m.status?.description ?? ""}`)
  );
}

export function createCelebrationTracker() {
  /** @type {Map<string, Seen>} */
  const seen = new Map();
  /** Matches whose full time has been celebrated. */
  const finished = new Set();

  /**
   * @param {any[]} matches
   * @param {{ at?: number }} [opts] when this data was produced (default: now); a gap in this clock re-baselines.
   * @returns {Celebration[]}
   */
  function observe(matches, { at = Date.now() } = {}) {
    /** @type {Celebration[]} */
    const out = [];
    for (const m of matches ?? []) {
      const id = typeof m?.id === "string" ? m.id : null;
      const home = sideOf(m, "home");
      const away = sideOf(m, "away");
      if (!id || !home || !away || m.source === "fpl") continue;
      const state = ["pre", "in", "post"].includes(m.state) ? m.state : "pre";
      const scored = validScore(m.home.score) && validScore(m.away.score);
      const score = scored ? { home: m.home.score, away: m.away.score } : null;
      const prev = seen.get(id);
      // A look older than the one already remembered (a saved copy from another page) must not rewind it.
      if (prev && at < prev.at) continue;
      const lists = { home: goalsFor(m, home.id), away: goalsFor(m, away.id) };
      const keys = { home: goalKeys(lists.home), away: goalKeys(lists.away) };
      const listed = lists.home.length + lists.away.length;
      const hasDetails = !!prev?.details || listed > 0;
      // Goals are told apart by ESPN's event id when every listed goal has one (match centre), else by their
      // content (the scoreboard sends none). The two never mix: a switch between them re-claims below.
      const src = listed > 0 && [...lists.home, ...lists.away].every((g) => g?.id != null) ? "id" : "content";
      // With goal details a goal needs both a listed goal and a score to match; without details the score is the evidence.
      const evidence = {
        home: hasDetails ? Math.min(lists.home.length, score?.home ?? 0) : (score?.home ?? 0),
        away: hasDetails ? Math.min(lists.away.length, score?.away ?? 0) : (score?.away ?? 0),
      };
      const done = { home: Math.max(score?.home ?? 0, evidence.home), away: Math.max(score?.away ?? 0, evidence.away) };
      /** Listed goals already celebrated or present at the baseline: a goal ESPN keeps listing after VAR stays here. */
      const claimed = { home: new Set(keys.home), away: new Set(keys.away) };
      /** @type {Seen} */
      const now = { at, state, score, done, details: hasDetails, src, claimed, seq: prev?.seq ?? 0 };

      const was = prev && at - prev.at <= GAP_MS ? prev.score : null;
      if (prev && was && score && !m.postponed) {
        now.done = { ...prev.done };
        for (const k of /** @type {const} */ (["home", "away"])) {
          claimed[k] = new Set(prev.src === src ? prev.claimed[k] : keys[k].slice(0, prev.done[k]));
        }
        const wasPlaying = prev.state === "in" || prev.state === "pre";
        if (wasPlaying && (state === "in" || state === "post")) {
          // A score that fell is a goal ruled out: lower the count so the next real goal is celebrated.
          for (const k of /** @type {const} */ (["home", "away"])) {
            if (score[k] < was[k]) now.done[k] = Math.min(now.done[k], score[k]);
          }
          /** @type {GoalCelebration[]} */
          const fresh = [];
          for (const k of /** @type {const} */ (["home", "away"])) {
            for (let n = now.done[k]; n < evidence[k]; n++) {
              // The scorer is the first listed goal not yet claimed; failing that, the n-th listed (a goal restored).
              let i = keys[k].findIndex((key) => !claimed[k].has(key));
              if (i < 0) i = n;
              const g = lists[k][i];
              if (keys[k][i] != null) claimed[k].add(keys[k][i]);
              const minute = g?.minute ? String(g.minute) : "";
              const name = g?.name ? String(g.name) : null;
              fresh.push({
                type: "goal",
                id: `${id}:goal:${++now.seq}`,
                matchId: id,
                side: k,
                home,
                away,
                scorer: name || minute ? { name, minute, kind: g.kind } : null,
                before: { home: 0, away: 0 },
              });
            }
            if (evidence[k] > now.done[k]) now.done[k] = evidence[k];
          }
          // Both sides in one look: earliest minute first; the running score follows that order.
          const minute = (/** @type {GoalCelebration} */ c) => (c.scorer ? minuteValue(c.scorer.minute) : Infinity);
          fresh.sort((a, b) => minute(a) - minute(b));
          const run = { ...prev.done };
          for (const c of fresh) {
            c.before = { ...run };
            run[c.side]++;
            c.home = { ...c.home, score: run.home };
            c.away = { ...c.away, score: run.away };
            out.push(c);
          }
        }
      }
      // Whatever the count says is done has its listed goals claimed, so a later new goal never picks an old one.
      for (const k of /** @type {const} */ (["home", "away"])) {
        for (const key of keys[k]) {
          if (keys[k].filter((x) => claimed[k].has(x)).length >= Math.min(now.done[k], keys[k].length)) break;
          claimed[k].add(key);
        }
      }
      // Full time: a match last seen not yet finished is now finished. Works across a long gap (the tab was
      // inactive) but never for a match first seen finished, since that has no earlier look.
      if (
        prev &&
        prev.state !== "post" &&
        state === "post" &&
        score &&
        at - prev.at <= FULL_TIME_GAP_MS &&
        !noResult(m) &&
        !finished.has(id)
      ) {
        finished.add(id);
        const level = score.home === score.away;
        const pens =
          level && home.shootout != null && away.shootout != null && home.shootout !== away.shootout
            ? { home: home.shootout, away: away.shootout }
            : null;
        const winner = level
          ? pens
            ? pens.home > pens.away
              ? "home"
              : "away"
            : null
          : score.home > score.away
            ? "home"
            : "away";
        out.push({ type: "fulltime", id: `${id}:ft`, matchId: id, home, away, winner, penalties: pens });
      }
      seen.set(id, now);
    }
    return out;
  }

  return { observe, forget: () => (seen.clear(), finished.clear()) };
}

/** The tracker the app shares, so a celebration is not repeated when a page unmounts and mounts again. */
export const celebrations = createCelebrationTracker();

/**
 * A match-centre summary (parsers.js parseSummary) in the shape the tracker reads: the header match plus
 * the goals from the key events.
 * @param {any} summary
 */
export function matchFromSummary(summary) {
  const m = summary?.match;
  if (!m) return null;
  const details = (summary.events ?? [])
    .filter((/** @type {any} */ e) => GOAL_KINDS.has(e.kind))
    .map((/** @type {any} */ e) => ({ id: e.id, kind: e.kind, minute: e.minute, teamId: e.teamId, name: e.primary }));
  return { ...m, details, completed: summary.status?.completed ?? m.completed, statusDetail: m.statusDetail };
}

/** Text a screen reader hears when a celebration starts. @param {Celebration} c */
export function announcement(c) {
  const score = `${c.home.short} ${c.home.score}, ${c.away.short} ${c.away.score}`;
  if (c.type === "goal") {
    const team = c.side === "home" ? c.home : c.away;
    const kind = c.scorer?.kind === "own-goal" ? " (own goal)" : c.scorer?.kind === "penalty" ? " (penalty)" : "";
    const who = c.scorer ? `${[c.scorer.name, c.scorer.minute].filter(Boolean).join(" ")}${kind}. ` : "";
    return `Goal for ${team.short}. ${who}${score}.`;
  }
  const team = c.winner ? (c.winner === "home" ? c.home : c.away).short : "";
  const result = !c.winner
    ? "A draw."
    : c.penalties
      ? `${team} win on penalties, ${c.penalties.home}–${c.penalties.away}.`
      : `${team} win.`;
  return `Full time. ${result} ${score}.`;
}
