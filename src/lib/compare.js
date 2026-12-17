// @ts-check
/**
 * Player comparison by metric group and season (Phase 7). Pure functions over `parseAthleteSeason` (ESPN's core
 * API, one player and one season) and, for the season note, the archive's top scorers.
 *
 * Rules, stated in the page too:
 * - One provider per figure: every figure here is ESPN's athlete-season statistic for the same player, season and
 *   competition (Premier League, regular season). FPL minutes are not mixed in.
 * - ESPN reports 0 for statistics it did not track. A group whose core figures are all zero for a player with a
 *   real sample of minutes is shown as "–" (unavailable), never as zero. So are zero denominators.
 * - Per-90 rates and percentages need a sample: MIN_MINUTES played, and MIN_ATTEMPTS for a percentage. Below it
 *   they are null.
 * - Players in different position groups get a warning; goalkeeping figures are shown for goalkeepers only.
 */
import { compareRows } from "./player.js";

/** Minutes a player needs before a per-90 rate is shown (five full matches). */
export const MIN_MINUTES = 450;
/** Attempts (shots, passes, …) a percentage needs. */
export const MIN_ATTEMPTS = 20;

/**
 * @typedef {import("./route.js").CompareMode} CompareMode
 * @typedef {import("./player.js").StatRow} StatRow
 * @typedef {Record<string, number | null>} Figures parseAthleteSeason's output
 * @typedef {{ key: string, label: string, field?: string, per90?: boolean, lower?: boolean, zeroMissing?: boolean,
 *   pct?: [string, string] }} Spec
 * @typedef {{ label: string, intro: string, core: string[], keeperOnly?: boolean, specs: Spec[] }} Group
 */

/** @type {Record<CompareMode, Group>} */
export const GROUPS = {
  summary: {
    label: "Summary",
    intro: "Appearances, minutes, goals, assists and cards.",
    core: [],
    specs: [
      { key: "apps", label: "Appearances", field: "apps" },
      { key: "minutes", label: "Minutes played", field: "minutes" },
      { key: "goals", label: "Goals", field: "goals", per90: true },
      { key: "assists", label: "Assists", field: "assists", per90: true },
      { key: "shots", label: "Shots", field: "shots" },
      { key: "shotsOnTarget", label: "Shots on target", field: "shotsOnTarget" },
      { key: "yellowCards", label: "Yellow cards", field: "yellowCards", lower: true },
      { key: "redCards", label: "Red cards", field: "redCards", lower: true },
    ],
  },
  attack: {
    label: "Attack",
    intro: "Goals, shooting and chance creation.",
    core: ["shots"],
    specs: [
      { key: "minutes", label: "Minutes played", field: "minutes" },
      { key: "goals", label: "Goals", field: "goals", per90: true },
      { key: "assists", label: "Assists", field: "assists", per90: true },
      { key: "shots", label: "Shots", field: "shots", per90: true },
      { key: "shotsOnTarget", label: "Shots on target", field: "shotsOnTarget", per90: true },
      { key: "shotAccuracy", label: "Shots on target, % of shots", pct: ["shotsOnTarget", "shots"] },
      { key: "shotAssists", label: "Passes leading to a shot", field: "shotAssists", per90: true },
    ],
  },
  passing: {
    label: "Passing",
    intro: "Volume and accuracy of passes, long balls and crosses.",
    core: ["passes"],
    specs: [
      { key: "minutes", label: "Minutes played", field: "minutes" },
      { key: "passes", label: "Passes", field: "passes", per90: true },
      { key: "passesAccurate", label: "Accurate passes", field: "passesAccurate", per90: true },
      { key: "passAccuracy", label: "Pass accuracy, %", pct: ["passesAccurate", "passes"] },
      { key: "longBalls", label: "Long balls", field: "longBalls", per90: true },
      { key: "longBallAccuracy", label: "Long ball accuracy, %", pct: ["longBallsAccurate", "longBalls"] },
      { key: "crosses", label: "Crosses", field: "crosses", per90: true },
      { key: "crossAccuracy", label: "Cross accuracy, %", pct: ["crossesAccurate", "crosses"] },
      { key: "shotAssists", label: "Passes leading to a shot", field: "shotAssists", per90: true },
    ],
  },
  defending: {
    label: "Defending",
    intro: "Tackles, interceptions, clearances and blocks.",
    core: ["tackles", "interceptions", "clearances", "blockedShots"],
    specs: [
      { key: "minutes", label: "Minutes played", field: "minutes" },
      { key: "tackles", label: "Tackles", field: "tackles", per90: true },
      { key: "tackleSuccess", label: "Tackles won, % of tackles", pct: ["tacklesWon", "tackles"] },
      { key: "interceptions", label: "Interceptions", field: "interceptions", per90: true },
      { key: "clearances", label: "Clearances", field: "clearances", per90: true },
      { key: "blockedShots", label: "Blocked shots", field: "blockedShots", per90: true },
      { key: "foulsCommitted", label: "Fouls committed", field: "foulsCommitted", per90: true, lower: true },
    ],
  },
  keeping: {
    label: "Goalkeeping",
    intro: "Saves, goals conceded and clean sheets. Goalkeepers only.",
    core: ["saves", "goalsConceded"],
    keeperOnly: true,
    specs: [
      { key: "minutes", label: "Minutes played", field: "minutes" },
      { key: "saves", label: "Saves", field: "saves", per90: true },
      { key: "goalsConceded", label: "Goals conceded", field: "goalsConceded", per90: true, lower: true },
      { key: "cleanSheets", label: "Clean sheets", field: "cleanSheets" },
      { key: "shotsFaced", label: "Shots faced", field: "shotsFaced", zeroMissing: true },
      { key: "saveRate", label: "Saves, % of shots faced", pct: ["saves", "shotsFaced"] },
    ],
  },
};

/** Fields where ESPN's 0 means "not tracked", not "none happened". */
const ZERO_MISSING = new Set(["shotsFaced"]);

const SINGULAR = /** @type {Record<string, string>} */ ({
  Goalkeepers: "goalkeeper",
  Defenders: "defender",
  Midfielders: "midfielder",
  Forwards: "forward",
});

/** "2025-26" for 2025. @param {number} year */
export const seasonLabel = (year) => `${year}-${String((year + 1) % 100).padStart(2, "0")}`;

/**
 * The seasons offered: the current one, then every archived season (newest first), without repeats.
 * @param {number | null} currentYear
 * @param {{ year: number, label: string }[]} archived
 * @returns {{ year: number, label: string }[]}
 */
export function seasonOptions(currentYear, archived) {
  const byYear = new Map(archived.map((s) => [s.year, s.label]));
  if (currentYear != null && !byYear.has(currentYear)) byYear.set(currentYear, seasonLabel(currentYear));
  return [...byYear].map(([year, label]) => ({ year, label })).sort((a, b) => b.year - a.year);
}

/** The first year of an ESPN season label ("2026-27" → 2026), or null. @param {string | null | undefined} label */
export const yearOf = (label) => {
  const m = /^(\d{4})/.exec(label ?? "");
  return m ? Number(m[1]) : null;
};

/** @param {number | null | undefined} n */
const round = (n, dp) => (n == null ? null : Math.round(n * 10 ** dp) / 10 ** dp);

/**
 * One player's rows for a group. Every value is a number or null; null is "not available", never zero.
 * @param {CompareMode} mode
 * @param {Figures | null} f
 * @param {string | null | undefined} position the player's position group ("Goalkeepers", …)
 * @returns {{ rows: StatRow[], status: "ok" | "none" | "untracked" | "unprovided" | "not-keeper", minutes: number | null,
 *   belowMinimum: boolean }}
 */
export function groupFigures(mode, f, position) {
  const group = GROUPS[mode];
  const minutes = f?.minutes ?? null;
  const enough = minutes != null && minutes >= MIN_MINUTES;
  const notKeeper = !!group.keeperOnly && position !== "Goalkeepers";
  const checked = !!f && enough && group.core.length > 0;
  // ESPN sent nothing for the group (older seasons), or sent only zeros (a figure it did not track).
  const unprovided = checked && group.core.every((k) => f[k] == null);
  const untracked = checked && !unprovided && group.core.every((k) => !f[k]);
  /** @type {"ok" | "none" | "untracked" | "unprovided" | "not-keeper"} */
  const status = !f ? "none" : notKeeper ? "not-keeper" : unprovided ? "unprovided" : untracked ? "untracked" : "ok";
  const usable = status === "ok";
  /** @param {string | undefined} field */
  const get = (field) => {
    if (!usable || !f || !field) return null;
    const v = f[field] ?? null;
    return v === 0 && ZERO_MISSING.has(field) ? null : v;
  };
  /** @type {StatRow[]} */
  const rows = [];
  for (const s of group.specs) {
    if (s.pct) {
      const [n, d] = s.pct.map(get);
      const value = n != null && d != null && d >= MIN_ATTEMPTS ? round((n / d) * 100, 1) : null;
      rows.push({ key: s.key, label: s.label, value, source: "derived" });
      continue;
    }
    const value = get(s.field);
    rows.push({ key: s.key, label: s.label, value, source: "ESPN", lowerIsBetter: !!s.lower });
    if (s.per90)
      rows.push({
        key: `${s.key}Per90`,
        label: `${s.label} per 90 minutes`,
        value: value != null && enough && minutes ? round((value / minutes) * 90, 2) : null,
        source: "derived",
        lowerIsBetter: !!s.lower,
      });
  }
  return { rows, status, minutes, belowMinimum: !!f && !enough };
}

/**
 * The comparison for one group and season: rows with the better side marked, plus the notes the page must show.
 * @param {CompareMode} mode
 * @param {{ name: string, figures: Figures | null, position: string | null | undefined }} a
 * @param {{ name: string, figures: Figures | null, position: string | null | undefined }} b
 * @param {string} season label, e.g. "2025-26"
 * @returns {{ rows: ReturnType<typeof compareRows>, notes: { kind: "warn" | "info", text: string }[],
 *   anyData: boolean }}
 */
export function compareGroup(mode, a, b, season) {
  const group = GROUPS[mode];
  const fa = groupFigures(mode, a.figures, a.position);
  const fb = groupFigures(mode, b.figures, b.position);
  /** @type {{ kind: "warn" | "info", text: string }[]} */
  const notes = [];
  const warning = positionWarning(a, b);
  if (warning) notes.push({ kind: "warn", text: warning });
  for (const [who, f] of /** @type {const} */ ([
    [a, fa],
    [b, fb],
  ])) {
    if (f.status === "none")
      notes.push({ kind: "info", text: `ESPN has no ${season} Premier League figures for ${who.name}.` });
    else if (f.status === "not-keeper")
      notes.push({
        kind: "info",
        text: `${who.name} isn’t a goalkeeper, so goalkeeping figures are not shown for them.`,
      });
    else if (f.status === "unprovided")
      notes.push({
        kind: "warn",
        text: `ESPN doesn’t provide ${group.label.toLowerCase()} figures for ${who.name} for ${season}, so they are shown as “–”.`,
      });
    else if (f.status === "untracked")
      notes.push({
        kind: "warn",
        text: `ESPN recorded no ${group.label.toLowerCase()} figures for ${who.name} in ${season} (every one is zero over ${f.minutes} minutes), so they are shown as “–”, not as zero.`,
      });
  }
  const hasRates = group.specs.some((s) => s.per90);
  for (const [who, f] of /** @type {const} */ ([
    [a, fa],
    [b, fb],
  ]))
    if (hasRates && f.status === "ok" && f.belowMinimum)
      notes.push({
        kind: "info",
        text: `${who.name} played ${f.minutes ?? 0} minutes in ${season}. Per-90 rates need ${MIN_MINUTES}, so they are shown as “–”.`,
      });
  if (hasRates && fa.minutes && fb.minutes && fa.status === "ok" && fb.status === "ok") {
    const ratio = Math.max(fa.minutes, fb.minutes) / Math.min(fa.minutes, fb.minutes);
    if (ratio >= 1.5)
      notes.push({
        kind: "info",
        text: `Minutes differ a lot (${fa.minutes} and ${fb.minutes}), so totals favour the player who played more. The per-90 rows compare like with like.`,
      });
  }
  const rows = compareRows(fa.rows, fb.rows);
  const anyData = rows.some((r) => r.key !== "minutes" && (r.a != null || r.b != null));
  return { rows, notes, anyData };
}

/**
 * A warning when the two players don't do the same job, or null.
 * @param {{ name: string, position: string | null | undefined }} a
 * @param {{ name: string, position: string | null | undefined }} b
 */
export function positionWarning(a, b) {
  const pa = a.position ?? null;
  const pb = b.position ?? null;
  if (!pa || !pb || pa === pb) return null;
  const word = (/** @type {string} */ p) => SINGULAR[p] ?? p.toLowerCase();
  const keeper = pa === "Goalkeepers" || pb === "Goalkeepers";
  return keeper
    ? `${a.name} is a ${word(pa)} and ${b.name} is a ${word(pb)}. Goalkeepers and outfield players do different jobs, so most figures here aren’t comparable.`
    : `${a.name} is a ${word(pa)} and ${b.name} is a ${word(pb)}. Totals and rates reflect different roles, so a higher figure isn’t necessarily a better player.`;
}

/**
 * What the archive says about a player's goals that season: the top scorer, and this player's place among the
 * archive's listed scorers. Null when the archive has no usable leaders for the season (missing, or rejected
 * by its own cross-check).
 * @param {import("./archive.js").ArchiveSeason | null | undefined} season
 * @param {string | null | undefined} playerId
 * @param {number | null | undefined} goals the player's goals from the athlete-season figures
 */
export function archiveGoals(season, playerId, goals) {
  const list = season?.leaders?.goals;
  const status = season?.coverage.leaders;
  if (!season || !list?.length || (status !== "checked" && status !== "unchecked")) return null;
  const top = list[0];
  const entry = playerId ? (list.find((l) => l.id === playerId) ?? null) : null;
  return {
    status,
    top,
    entry: entry && {
      value: entry.value,
      rank: 1 + list.filter((l) => l.value > entry.value).length,
      agrees: goals == null ? null : goals === entry.value,
    },
  };
}

/**
 * The same minimum-minutes rule for the default view's rows (squad statistics with FPL minutes): a per-90 row is
 * null unless that player's minutes row reaches MIN_MINUTES. Returns new rows.
 * @param {StatRow[]} rows
 * @returns {StatRow[]}
 */
export function applyMinimum(rows) {
  const minutes = rows.find((r) => r.key === "minutes")?.value ?? null;
  const enough = minutes != null && minutes >= MIN_MINUTES;
  return rows.map((r) => (/Per90$/.test(r.key) && !enough ? { ...r, value: null } : r));
}

/**
 * Notes for the default view: the cross-position warning and anyone below the per-90 minimum.
 * @param {{ name: string, position: string | null | undefined, minutes: number | null }} a
 * @param {{ name: string, position: string | null | undefined, minutes: number | null }} b
 * @returns {{ kind: "warn" | "info", text: string }[]}
 */
export function summaryNotes(a, b) {
  /** @type {{ kind: "warn" | "info", text: string }[]} */
  const notes = [];
  const warning = positionWarning(a, b);
  if (warning) notes.push({ kind: "warn", text: warning });
  for (const who of [a, b])
    if (who.minutes != null && who.minutes < MIN_MINUTES)
      notes.push({
        kind: "info",
        text: `${who.name} has ${who.minutes} minutes. Per-90 rates need ${MIN_MINUTES}, so they are shown as “–”.`,
      });
  return notes;
}
