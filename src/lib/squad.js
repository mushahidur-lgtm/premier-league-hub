// @ts-check
/**
 * The personal Fantasy squad planner: a squad saved on this device, checked against FPL's own rules from
 * data/fpl.json. Pure functions. It never talks to FPL and knows nothing about the visitor's real FPL team.
 *
 * Money is in tenths of £1m. Adding a player takes his current price from the bank and remembers it as the
 * price paid; removing him returns FPL's selling price (sellingPrice). Nothing saved is silently dropped:
 * a player who has left FPL's list stays, marked, and makes the squad invalid until removed.
 */
import { clubBySlug } from "../config/clubs.js";
import { POSITIONS, sellingPrice } from "./fpl.js";

/**
 * @typedef {import("./fpl.js").Fpl} Fpl
 * @typedef {import("./fpl.js").FplPlayer} FplPlayer
 * @typedef {FplPlayer["pos"]} Pos
 * @typedef {{ id: number, pos: Pos, name: string, paid: number, start: boolean }} Pick
 * @typedef {{ v: 1, picks: Pick[], bank: number, captain: number | null, vice: number | null }} Squad
 * @typedef {{ size: number, play: number, perClub: number, budget: number, fee: number,
 *   perPosition: Record<Pos, number>, playLimits: Record<Pos, [number, number]> }} SquadRules
 */

export const SQUAD_KEY = "plh-fpl-squad-v1";

/** The squad rules, or null when FPL's file lacks any of them (then nothing can be called valid). */
export function squadRules(/** @type {Fpl} */ fpl) {
  const r = fpl.rules;
  const { squadSize, squadPlay, perClub, budget, perPosition, playLimits } = r;
  if (squadSize == null || squadPlay == null || perClub == null || budget == null || !perPosition || !playLimits)
    return null;
  return /** @type {SquadRules} */ ({
    size: squadSize,
    play: squadPlay,
    perClub,
    budget,
    fee: r.sellOnFee ?? 0.5,
    perPosition,
    playLimits,
  });
}

/** @param {number} budget @returns {Squad} */
export const emptySquad = (budget) => ({ v: 1, picks: [], bank: budget, captain: null, vice: null });

const isInt = (/** @type {unknown} */ v) => Number.isInteger(v);

/**
 * A saved squad, checked field by field; null when it isn't one. Duplicate or malformed picks are dropped.
 * @param {unknown} raw
 * @returns {Squad | null}
 */
export function parseSavedSquad(raw) {
  const s = /** @type {any} */ (raw);
  if (!s || typeof s !== "object" || s.v !== 1 || !Array.isArray(s.picks) || !isInt(s.bank)) return null;
  if (Math.abs(s.bank) > 5000) return null;
  const seen = new Set();
  /** @type {Pick[]} */
  const picks = [];
  for (const p of s.picks) {
    if (!p || !isInt(p.id) || seen.has(p.id) || !POSITIONS.includes(p.pos) || !isInt(p.paid) || p.paid < 0) continue;
    seen.add(p.id);
    picks.push({
      id: p.id,
      pos: p.pos,
      name: typeof p.name === "string" ? p.name.slice(0, 60) : `Player ${p.id}`,
      paid: p.paid,
      start: p.start === true,
    });
    if (picks.length >= 30) break;
  }
  const starter = (/** @type {unknown} */ id) => (picks.some((p) => p.id === id && p.start) ? Number(id) : null);
  const captain = starter(s.captain);
  const vice = starter(s.vice);
  return { v: 1, picks, bank: s.bank, captain, vice: vice === captain ? null : vice };
}

/** Each pick with FPL's current record of the player (null when he is no longer listed). */
export function squadPlayers(/** @type {Squad} */ squad, /** @type {Fpl} */ fpl) {
  const byId = new Map(fpl.players.map((p) => [p.id, p]));
  return squad.picks.map((pick) => ({ pick, player: byId.get(pick.id) ?? null }));
}

/** What a pick sells for today; the price paid when FPL no longer lists the player. */
export const sellsFor = (/** @type {Pick} */ pick, /** @type {FplPlayer | null} */ player, fee = 0.5) =>
  player ? sellingPrice(pick.paid, player.price, fee) : pick.paid;

/** @param {Pick[]} picks @returns {Record<Pos, number>} */
export function countByPos(picks) {
  const out = { GKP: 0, DEF: 0, MID: 0, FWD: 0 };
  for (const p of picks) out[p.pos]++;
  return out;
}

/** "4-4-2": outfield starters, back to front. */
export function formationOf(/** @type {Squad} */ squad) {
  const c = countByPos(squad.picks.filter((p) => p.start));
  return `${c.DEF}-${c.MID}-${c.FWD}`;
}

/**
 * Can a starter of `pos` be added and the XI still be completed within FPL's formation limits?
 * @param {Pick[]} starters
 * @param {Pos} pos
 * @param {SquadRules} rules
 */
function canStart(starters, pos, rules) {
  if (starters.length >= rules.play) return false;
  const c = countByPos(starters);
  c[pos]++;
  if (c[pos] > rules.playLimits[pos][1]) return false;
  const stillNeeded = POSITIONS.reduce((n, p) => n + Math.max(0, rules.playLimits[p][0] - c[p]), 0);
  return stillNeeded <= rules.play - starters.length - 1;
}

/**
 * Clubs with more players in the squad than FPL allows, or at the limit.
 * @param {Squad} squad
 * @param {Fpl} fpl
 */
export function clubCounts(squad, fpl) {
  /** @type {Map<string, number>} */
  const out = new Map();
  for (const { player } of squadPlayers(squad, fpl)) if (player) out.set(player.club, (out.get(player.club) ?? 0) + 1);
  return out;
}

/**
 * Why this player can't be added, or null when he can. With `outId`, the check is for a transfer: that pick
 * leaves first.
 * @param {Squad} squad
 * @param {FplPlayer} player
 * @param {Fpl} fpl
 * @param {number | null} [outId]
 * @returns {string | null}
 */
export function blockedReason(squad, player, fpl, outId = null) {
  const rules = squadRules(fpl);
  if (!rules) return "FPL’s squad rules are unavailable";
  const out = outId == null ? null : (squadPlayers(squad, fpl).find((x) => x.pick.id === outId) ?? null);
  if (outId != null && !out) return "The player out isn’t in your squad";
  const rest = { ...squad, picks: squad.picks.filter((p) => p.id !== outId) };
  if (squad.picks.some((p) => p.id === player.id)) return "Already in your squad";
  if (out && player.pos !== out.pick.pos) return "Must play in the same position";
  if (rest.picks.length >= rules.size) return "Your squad is full";
  if (countByPos(rest.picks)[player.pos] >= rules.perPosition[player.pos])
    return `You already have ${rules.perPosition[player.pos]} in this position`;
  if ((clubCounts(rest, fpl).get(player.club) ?? 0) >= rules.perClub) return `Already ${rules.perClub} from this club`;
  const money = squad.bank + (out ? sellsFor(out.pick, out.player, rules.fee) : 0);
  if (player.price > money) return "Not enough money";
  return null;
}

/** @param {FplPlayer} p @param {boolean} start @returns {Pick} */
const toPick = (p, start) => ({ id: p.id, pos: p.pos, name: p.name, paid: p.price, start });

/** Adds a player (into the XI when the formation allows it); unchanged when he is blocked. */
export function addPlayer(/** @type {Squad} */ squad, /** @type {FplPlayer} */ player, /** @type {Fpl} */ fpl) {
  const rules = squadRules(fpl);
  if (!rules || blockedReason(squad, player, fpl)) return squad;
  const start = canStart(
    squad.picks.filter((p) => p.start),
    player.pos,
    rules,
  );
  return { ...squad, picks: [...squad.picks, toPick(player, start)], bank: squad.bank - player.price };
}

/** Removes a pick and returns its selling price to the bank. */
export function removePlayer(/** @type {Squad} */ squad, /** @type {number} */ id, /** @type {Fpl} */ fpl) {
  const found = squadPlayers(squad, fpl).find((x) => x.pick.id === id);
  if (!found) return squad;
  return {
    ...squad,
    picks: squad.picks.filter((p) => p.id !== id),
    bank: squad.bank + sellsFor(found.pick, found.player, fpl.rules.sellOnFee ?? 0.5),
    captain: squad.captain === id ? null : squad.captain,
    vice: squad.vice === id ? null : squad.vice,
  };
}

/** One out, one in, same position: the new player takes the old one's place in the XI or on the bench. */
export function transfer(
  /** @type {Squad} */ squad,
  /** @type {number} */ outId,
  /** @type {FplPlayer} */ player,
  /** @type {Fpl} */ fpl,
) {
  if (blockedReason(squad, player, fpl, outId)) return squad;
  const at = squad.picks.findIndex((p) => p.id === outId);
  const wasStart = squad.picks[at].start;
  const removed = removePlayer(squad, outId, fpl);
  const picks = [...removed.picks];
  picks.splice(at, 0, toPick(player, wasStart));
  return { ...removed, picks, bank: removed.bank - player.price };
}

/**
 * Bench players who could swap with this starter (or starters who could swap with this bench player) and
 * leave a formation FPL allows.
 * @param {Squad} squad
 * @param {number} id
 * @param {Fpl} fpl
 * @returns {Pick[]}
 */
export function swapOptions(squad, id, fpl) {
  const rules = squadRules(fpl);
  const me = squad.picks.find((p) => p.id === id);
  if (!rules || !me) return [];
  return squad.picks.filter((other) => {
    if (other.start === me.start) return false;
    const [on, off] = me.start ? [other, me] : [me, other];
    const c = countByPos(squad.picks.filter((p) => p.start));
    c[off.pos]--;
    c[on.pos]++;
    return POSITIONS.every((p) => {
      const [min, max] = rules.playLimits[p];
      // A squad still being picked may be below a minimum already; a swap must not make that worse.
      return c[p] <= max && (c[p] >= min || p !== off.pos || off.pos === on.pos);
    });
  });
}

/** Swaps a starter and a bench player; the captaincy doesn't follow a player to the bench. */
export function swap(
  /** @type {Squad} */ squad,
  /** @type {number} */ a,
  /** @type {number} */ b,
  /** @type {Fpl} */ fpl,
) {
  if (!swapOptions(squad, a, fpl).some((p) => p.id === b)) return squad;
  const pa = /** @type {Pick} */ (squad.picks.find((p) => p.id === a));
  const picks = squad.picks.map((p) =>
    p.id === a ? { ...p, start: !pa.start } : p.id === b ? { ...p, start: pa.start } : p,
  );
  const starting = (/** @type {number | null} */ id) => (picks.some((p) => p.id === id && p.start) ? id : null);
  return { ...squad, picks, captain: starting(squad.captain), vice: starting(squad.vice) };
}

/** Can this substitute simply join an XI that has a place free? */
export function canPromote(/** @type {Squad} */ squad, /** @type {number} */ id, /** @type {Fpl} */ fpl) {
  const rules = squadRules(fpl);
  const me = squad.picks.find((p) => p.id === id);
  if (!rules || !me || me.start) return false;
  return canStart(
    squad.picks.filter((p) => p.start),
    me.pos,
    rules,
  );
}

/** Moves a substitute into a free place in the XI. */
export function promote(/** @type {Squad} */ squad, /** @type {number} */ id, /** @type {Fpl} */ fpl) {
  if (!canPromote(squad, id, fpl)) return squad;
  return { ...squad, picks: squad.picks.map((p) => (p.id === id ? { ...p, start: true } : p)) };
}

/** Captain or vice-captain: starters only, and never the same player (choosing the other one swaps them). */
export function setArmband(
  /** @type {Squad} */ squad,
  /** @type {"captain" | "vice"} */ role,
  /** @type {number} */ id,
) {
  if (!squad.picks.some((p) => p.id === id && p.start)) return squad;
  const other = role === "captain" ? "vice" : "captain";
  return { ...squad, [role]: id, [other]: squad[other] === id ? squad[role] : squad[other] };
}

/**
 * Everything wrong with the squad, in words. `valid` is true only when FPL's rules are known and none is
 * broken, with 15 picked, a legal XI, a captain and a vice-captain. `armbands: false` leaves the last two out,
 * for judging a set of transfers (the armbands are chosen after it is applied).
 * @param {Squad} squad
 * @param {Fpl} fpl
 * @param {{ armbands?: boolean }} [opts]
 */
export function checkSquad(squad, fpl, { armbands = true } = {}) {
  const rules = squadRules(fpl);
  if (!rules) return { valid: false, problems: ["FPL’s squad rules are unavailable, so this squad can’t be checked."] };
  /** @type {string[]} */
  const problems = [];
  const all = squadPlayers(squad, fpl);
  const gone = all.filter((x) => !x.player);
  if (gone.length)
    problems.push(`${gone.map((x) => x.pick.name).join(", ")}: no longer in FPL’s player list. Remove to continue.`);
  const moved = all.filter((x) => x.player && x.player.pos !== x.pick.pos);
  if (moved.length)
    problems.push(`${moved.map((x) => x.pick.name).join(", ")}: FPL has changed the position. Remove and add again.`);
  if (squad.picks.length !== rules.size) problems.push(`${squad.picks.length} of ${rules.size} players picked.`);
  const counts = countByPos(squad.picks);
  for (const pos of POSITIONS)
    if (counts[pos] > rules.perPosition[pos])
      problems.push(`Too many ${pos}: ${counts[pos]}, the limit is ${rules.perPosition[pos]}.`);
  for (const [club, n] of clubCounts(squad, fpl))
    if (n > rules.perClub)
      problems.push(`${n} players from ${clubBySlug(club)?.name ?? club}: FPL allows ${rules.perClub} from one club.`);
  if (squad.bank < 0) problems.push("You have spent more than the budget.");
  const starters = squad.picks.filter((p) => p.start);
  const xi = countByPos(starters);
  if (starters.length !== rules.play) problems.push(`The starting XI has ${starters.length} of ${rules.play} players.`);
  else if (POSITIONS.some((p) => xi[p] < rules.playLimits[p][0] || xi[p] > rules.playLimits[p][1]))
    problems.push(`${formationOf(squad)} isn’t a formation FPL allows.`);
  if (armbands && squad.captain == null) problems.push("Choose a captain from the starting XI.");
  if (armbands && squad.vice == null) problems.push("Choose a vice-captain from the starting XI.");
  return { valid: problems.length === 0, problems };
}

/** @typedef {{ out: number, in: number | null }} Move */
/** @typedef {{ text: string, fix: string }} Problem */

/**
 * Several transfers made together, as FPL does them: every player out is sold first, then the players in take
 * their places (same position, same spot in the XI or on the bench), and the finished squad is judged. So the
 * order of the moves never matters. A move that can't be made is left out and explained. The squad passed in is
 * not changed. A sold captain's armband is not handed on.
 * @param {Squad} squad
 * @param {Move[]} moves
 * @param {Fpl} fpl
 * @returns {{ squad: Squad, problems: Problem[] }}
 */
export function applyTransfers(squad, moves, fpl) {
  const rules = squadRules(fpl);
  if (!rules)
    return {
      squad,
      problems: [{ text: "FPL’s squad rules are unavailable, so transfers can’t be checked.", fix: "Try later." }],
    };
  const byId = new Map(fpl.players.map((p) => [p.id, p]));
  const held = new Map(squad.picks.map((p) => [p.id, p]));
  /** @type {Problem[]} */
  const problems = [];
  const bad = (/** @type {string} */ text, /** @type {string} */ fix) => problems.push({ text, fix });
  /** @type {Map<number, FplPlayer>} player out → player in */
  const swaps = new Map();
  const sold = new Set(moves.map((m) => m.out));
  const bought = new Set();
  for (const move of moves) {
    const pick = held.get(move.out);
    if (!pick) {
      bad("A player you are selling isn’t in your squad.", "Remove that transfer.");
      continue;
    }
    if (move.in == null) {
      bad(`Choose a replacement for ${pick.name}.`, "Pick a player in, or remove the transfer.");
      continue;
    }
    const incoming = byId.get(move.in);
    if (!incoming) {
      bad(`The replacement for ${pick.name} is no longer in FPL’s list.`, "Choose another player.");
      continue;
    }
    const name = incoming.name;
    if (swaps.has(move.out)) bad(`${pick.name} is being sold twice.`, "Remove one of those transfers.");
    else if (sold.has(incoming.id)) bad(`You can’t sell and buy the same player (${name}).`, "Remove that transfer.");
    else if (held.has(incoming.id)) bad(`${name} is already in your squad.`, "Choose another player.");
    else if (bought.has(incoming.id)) bad(`${name} is chosen twice.`, "Choose a different replacement for one.");
    else if (incoming.pos !== pick.pos)
      bad(`${name} can’t replace ${pick.name}: they play in different positions.`, `Choose a ${pick.pos}.`);
    else {
      swaps.set(move.out, incoming);
      bought.add(incoming.id);
    }
  }
  let bank = squad.bank;
  for (const [out, incoming] of swaps) {
    const pick = /** @type {Pick} */ (held.get(out));
    bank += sellsFor(pick, byId.get(out) ?? null, rules.fee) - incoming.price;
  }
  const after = {
    ...squad,
    bank,
    picks: squad.picks.map((p) => {
      const incoming = swaps.get(p.id);
      return incoming ? toPick(incoming, p.start) : p;
    }),
    captain: swaps.has(squad.captain ?? -1) ? null : squad.captain,
    vice: swaps.has(squad.vice ?? -1) ? null : squad.vice,
  };
  for (const text of checkSquad(after, fpl, { armbands: false }).problems) {
    const fix =
      after.bank < 0 && text.includes("than the budget")
        ? `You are £${(-after.bank / 10).toFixed(1)}m short: choose a cheaper replacement, or sell another player.`
        : text.includes("from one club")
          ? "Sell another of that club’s players, or choose a replacement from another club."
          : "Put this right in My squad first.";
    bad(text, fix);
  }
  return { squad: after, problems };
}

/**
 * Money: what the squad cost, what it is worth at today's prices, what it would sell for, and the bank.
 * @param {Squad} squad
 * @param {Fpl} fpl
 */
export function squadMoney(squad, fpl) {
  const all = squadPlayers(squad, fpl);
  const fee = fpl.rules.sellOnFee ?? 0.5;
  return {
    paid: all.reduce((s, x) => s + x.pick.paid, 0),
    value: all.reduce((s, x) => s + (x.player?.price ?? x.pick.paid), 0),
    selling: all.reduce((s, x) => s + sellsFor(x.pick, x.player, fee), 0),
    bank: squad.bank,
    changed: all.filter((x) => x.player && x.player.price !== x.pick.paid),
  };
}
