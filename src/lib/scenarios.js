// @ts-check
/**
 * Transfer scenarios: several players out and in, judged by lib/squad.js, with the points they would cost.
 * Pure functions.
 *
 * What comes from where matters here. FPL's data gives the squad rules and how many free transfers can be saved
 * (`max_extra_free_transfers`). It does **not** give the points each extra transfer costs, that unused free
 * transfers roll over one gameweek at a time, or that a Wildcard or Free Hit makes transfers free: those are
 * assumptions, and the page says so. A visitor's free transfer count is not public, so they type it in.
 */
import { fromGameweek } from "./fpl.js";
import { applyTransfers, sellsFor, squadRules } from "./squad.js";

/**
 * @typedef {import("./fpl.js").Fpl} Fpl
 * @typedef {import("./squad.js").Squad} Squad
 * @typedef {import("./squad.js").Move} Move
 * @typedef {"wildcard" | "freehit" | null} TransferChip
 * @typedef {{ id: string, name: string, chip: TransferChip, moves: Move[] }} Scenario
 * @typedef {{ free: number | null, hit: number, list: Scenario[] }} ScenarioState
 */

export const SCENARIO_KEY = "plh-fpl-scenarios-v1";
export const MAX_SCENARIOS = 5;
export const MAX_MOVES = 15;
/** Points per transfer beyond the free ones. An assumption: FPL's data has no such figure. */
export const DEFAULT_HIT = 4;
const MAX_HIT = 20;

/** @param {number} n @returns {Scenario} */
export const newScenario = (n) => ({ id: `s${n}-${Date.now()}`, name: `Scenario ${n}`, chip: null, moves: [] });

/** @returns {ScenarioState} */
export const defaultScenarios = () => ({
  free: null,
  hit: DEFAULT_HIT,
  list: [{ id: "s1", name: "Scenario 1", chip: null, moves: [] }],
});

/** The most free transfers a manager can hold: the gameweek's one plus those FPL lets them save. */
export const maxFree = (/** @type {Fpl} */ fpl) =>
  fpl.rules.extraFreeTransfers == null ? null : 1 + fpl.rules.extraFreeTransfers;

const isInt = (/** @type {unknown} */ v) => Number.isInteger(v);

/**
 * The saved scenarios, checked field by field. Player ids start again each season, so another season's
 * scenarios are dropped; the free transfer count is only good for the gameweek it was typed for.
 * @param {unknown} raw
 * @param {Fpl} fpl
 * @returns {ScenarioState}
 */
export function parseScenarios(raw, fpl) {
  const s = /** @type {any} */ (raw);
  const out = defaultScenarios();
  if (!s || typeof s !== "object" || s.v !== 1) return out;
  if (isInt(s.hit) && s.hit >= 0 && s.hit <= MAX_HIT) out.hit = s.hit;
  if (s.season !== fpl.season) return out;
  const cap = maxFree(fpl);
  if (isInt(s.free) && s.free >= 0 && s.free <= (cap ?? 0) && s.freeGw === fromGameweek(fpl)) out.free = s.free;
  const list = (Array.isArray(s.list) ? s.list : [])
    .filter((/** @type {any} */ x) => x && typeof x.id === "string" && typeof x.name === "string")
    .slice(0, MAX_SCENARIOS)
    .map((/** @type {any} */ x) => ({
      id: x.id.slice(0, 40),
      name: x.name.slice(0, 30),
      chip: x.chip === "wildcard" || x.chip === "freehit" ? x.chip : null,
      moves: (Array.isArray(x.moves) ? x.moves : [])
        .filter((/** @type {any} */ m) => m && isInt(m.out) && (m.in === null || isInt(m.in)))
        .slice(0, MAX_MOVES)
        .map((/** @type {any} */ m) => ({ out: m.out, in: m.in })),
    }));
  if (list.length) out.list = list;
  return out;
}

/** What is written to storage: the state, stamped with the season and the gameweek it belongs to. */
export const savedScenarios = (/** @type {ScenarioState} */ state, /** @type {Fpl} */ fpl) => ({
  v: 1,
  season: fpl.season,
  freeGw: fromGameweek(fpl),
  ...state,
});

/**
 * The points a scenario costs. `points` is null when it can't be worked out, with the reason: "free" (no free
 * transfer count typed in) or "rules" (FPL's transfer rule isn't in the data). "chip" means none, assumed.
 * @param {Scenario} scenario
 * @param {number} n transfers made
 * @param {Fpl} fpl
 * @param {{ free: number | null, hit: number }} prefs
 */
function hitFor(scenario, n, fpl, { free, hit }) {
  if (scenario.chip) return { points: 0, extra: 0, reason: "chip", nextFree: null };
  const cap = maxFree(fpl);
  const reason = cap == null ? "rules" : free == null ? "free" : null;
  if (cap == null || free == null) return { points: null, extra: null, reason, nextFree: null };
  const extra = Math.max(0, n - free);
  return { points: extra * hit, extra, reason, nextFree: Math.min(cap, Math.max(0, free - n) + 1) };
}

/**
 * Everything the page shows about one scenario. `ep` is FPL's projected points next gameweek for the players
 * in less the players out, null unless every one of them has a projection.
 * @param {Squad} squad
 * @param {Scenario} scenario
 * @param {Fpl} fpl
 * @param {{ free: number | null, hit: number }} prefs
 */
export function evaluateScenario(squad, scenario, fpl, prefs) {
  const rules = squadRules(fpl);
  const byId = new Map(fpl.players.map((p) => [p.id, p]));
  const { squad: after, problems } = applyTransfers(squad, scenario.moves, fpl);
  const moves = scenario.moves.map((m) => {
    const pick = squad.picks.find((p) => p.id === m.out) ?? null;
    const outPlayer = byId.get(m.out) ?? null;
    const inPlayer = m.in == null ? null : (byId.get(m.in) ?? null);
    return {
      move: m,
      pick,
      outPlayer,
      inPlayer,
      sells: pick ? sellsFor(pick, outPlayer, rules?.fee) : null,
      costs: inPlayer?.price ?? null,
    };
  });
  const complete = moves.filter((m) => m.pick && m.inPlayer);
  const known = complete.length > 0 && complete.every((m) => m.outPlayer?.ep != null && m.inPlayer?.ep != null);
  const ep = known
    ? Math.round(complete.reduce((s, m) => s + (m.inPlayer?.ep ?? 0) - (m.outPlayer?.ep ?? 0), 0) * 10) / 10
    : null;
  return {
    squad: after,
    problems,
    valid: rules != null && scenario.moves.length > 0 && problems.length === 0,
    moves,
    transfers: complete.length,
    bankAfter: after.bank,
    hit: hitFor(scenario, complete.length, fpl, prefs),
    ep,
  };
}
