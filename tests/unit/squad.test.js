import { describe, expect, it } from "vitest";
import { CLUBS } from "../../src/config/clubs.js";
import { parseFpl, replacements } from "../../src/lib/fpl.js";
import { availabilityConcerns, bestValue, clubRuns, improvingForm } from "../../src/lib/insights.js";
import {
  addPlayer,
  blockedReason,
  canPromote,
  checkSquad,
  emptySquad,
  formationOf,
  promote,
  parseSavedSquad,
  removePlayer,
  setArmband,
  squadMoney,
  squadRules,
  swap,
  swapOptions,
  transfer,
} from "../../src/lib/squad.js";

const POS = ["GKP", "DEF", "MID", "FWD"];
const RULES = {
  squadSize: 15,
  squadPlay: 11,
  perClub: 3,
  budget: 1000,
  sellOnFee: 0.5,
  perPosition: { GKP: 2, DEF: 5, MID: 5, FWD: 3 },
  playLimits: { GKP: [1, 1], DEF: [3, 5], MID: [2, 5], FWD: [1, 3] },
};
/** Six of each position, price £5.0m, spread over clubs so any 15 can be legal. */
const player = (id, pos, club, price = 50, extra = {}) => ({
  id,
  name: `P${id}`,
  fullName: `Player ${id}`,
  club: CLUBS[club].slug,
  pos,
  price,
  status: "a",
  chance: null,
  ...extra,
});
const players = POS.flatMap((pos, i) => Array.from({ length: 6 }, (_, n) => player(i * 10 + n + 1, pos, i + n)));
const file = (over = {}) => parseFpl({ rules: RULES, players, clubs: {}, ...over });
const fpl = file();
const get = (id) => fpl.players.find((p) => p.id === id);
const add = (squad, ids, data = fpl) =>
  ids.reduce(
    (s, id) =>
      addPlayer(
        s,
        data.players.find((p) => p.id === id),
        data,
      ),
    squad,
  );
const FIFTEEN = [1, 2, 11, 12, 13, 14, 15, 21, 22, 23, 24, 25, 31, 32, 33];
const full = () => {
  let s = add(emptySquad(1000), FIFTEEN);
  const starters = s.picks.filter((p) => p.start);
  s = setArmband(s, "captain", starters[1].id);
  return setArmband(s, "vice", starters[2].id);
};

describe("squad rules", () => {
  it("needs every rule; without one, nothing is ever valid", () => {
    expect(squadRules(fpl)).toMatchObject({ size: 15, play: 11, perClub: 3, budget: 1000 });
    const missing = file({ rules: { ...RULES, playLimits: undefined } });
    expect(squadRules(missing)).toBeNull();
    expect(checkSquad(full(), missing).valid).toBe(false);
    expect(blockedReason(emptySquad(1000), get(1), missing)).toMatch(/rules are unavailable/);
  });

  it("builds a valid 15 with a legal XI, four substitutes, captain and vice-captain", () => {
    const s = full();
    expect(s.picks).toHaveLength(15);
    expect(s.picks.filter((p) => p.start)).toHaveLength(11);
    expect(s.picks.filter((p) => !p.start)).toHaveLength(4);
    expect(s.bank).toBe(1000 - 15 * 50);
    expect(checkSquad(s, fpl)).toEqual({ valid: true, problems: [] });
  });

  it("refuses duplicates, a sixteenth player, a third goalkeeper and spending what isn't there", () => {
    const s = full();
    expect(blockedReason(s, get(1), fpl)).toBe("Already in your squad");
    expect(blockedReason(s, get(3), fpl)).toBe("Your squad is full");
    expect(blockedReason(add(emptySquad(1000), [1, 2]), get(3), fpl)).toBe("You already have 2 in this position");
    expect(blockedReason(emptySquad(40), get(1), fpl)).toBe("Not enough money");
  });

  it("enforces the three-per-club limit, also when a club change breaks it later", () => {
    const four = file({ players: [...players, ...[91, 92, 93, 94].map((id) => player(id, "DEF", 19))] });
    const three = add(emptySquad(1000), [91, 92, 93], four);
    expect(
      blockedReason(
        three,
        four.players.find((p) => p.id === 94),
        four,
      ),
    ).toBe("Already 3 from this club");
    const moved = file({
      players: players.map((p) => ([1, 11, 21, 31].includes(p.id) ? { ...p, club: CLUBS[18].slug } : p)),
    });
    expect(checkSquad(full(), moved).problems.join(" ")).toMatch(/4 players from/);
  });

  it("asks for the captaincy and says what is missing", () => {
    const s = add(emptySquad(1000), [1, 11]);
    const { valid, problems } = checkSquad(s, fpl);
    expect(valid).toBe(false);
    expect(problems).toEqual(
      expect.arrayContaining([
        "2 of 15 players picked.",
        "The starting XI has 2 of 11 players.",
        "Choose a captain from the starting XI.",
      ]),
    );
  });

  it("keeps the XI completable: never two goalkeepers or six midfielders starting", () => {
    const s = full();
    expect(formationOf(s)).toBe("5-4-1");
    const [bench] = s.picks.filter((p) => !p.start && p.pos === "GKP");
    const keeper = s.picks.find((p) => p.start && p.pos === "GKP");
    // A goalkeeper only swaps with a goalkeeper.
    expect(swapOptions(s, bench.id, fpl).map((p) => p.id)).toEqual([keeper.id]);
    expect(swapOptions(s, keeper.id, fpl).map((p) => p.id)).toEqual([bench.id]);
    // With one forward starting, he can't leave for a midfielder.
    const lone = s.picks.find((p) => p.start && p.pos === "FWD");
    expect(swapOptions(s, lone.id, fpl).every((p) => p.pos === "FWD")).toBe(true);
  });

  it("swaps a substitute in, dropping the armband from whoever leaves the XI", () => {
    let s = full();
    const sub = s.picks.find((p) => !p.start && p.pos !== "GKP");
    const out = swapOptions(s, sub.id, fpl)[0];
    s = setArmband(s, "captain", out.id);
    const next = swap(s, sub.id, out.id, fpl);
    expect(next.picks.find((p) => p.id === sub.id).start).toBe(true);
    expect(next.picks.find((p) => p.id === out.id).start).toBe(false);
    expect(next.captain).toBeNull();
    expect(checkSquad(next, fpl).valid).toBe(false);
  });

  it("lets a substitute fill a free place in the XI, and only then", () => {
    const s = full();
    const sub = s.picks.find((p) => !p.start && p.pos !== "GKP");
    expect(canPromote(s, sub.id, fpl)).toBe(false);
    const starter = s.picks.find((p) => p.start && p.pos === sub.pos);
    const short = { ...s, picks: s.picks.map((p) => (p.id === starter.id ? { ...p, start: false } : p)) };
    expect(promote(short, sub.id, fpl).picks.find((p) => p.id === sub.id).start).toBe(true);
  });

  it("never makes one player both captain and vice-captain, nor a substitute either", () => {
    const s = full();
    const swapped = setArmband(s, "captain", s.vice);
    expect(swapped.captain).toBe(s.vice);
    expect(swapped.vice).toBe(s.captain);
    expect(setArmband(s, "captain", s.picks.find((p) => !p.start).id)).toBe(s);
  });
});

describe("money and transfers", () => {
  const dearer = (id, price) => file({ players: players.map((p) => (p.id === id ? { ...p, price } : p)) });

  it("sells at FPL's selling price: half of a rise, all of a fall", () => {
    const s = add(emptySquad(1000), [11]);
    expect(removePlayer(s, 11, dearer(11, 55)).bank).toBe(950 + 52);
    expect(removePlayer(s, 11, dearer(11, 45)).bank).toBe(950 + 45);
    const money = squadMoney(s, dearer(11, 55));
    expect(money).toMatchObject({ paid: 50, value: 55, selling: 52, bank: 950 });
    expect(money.changed).toHaveLength(1);
  });

  it("transfers one for one in the same position, into the same place", () => {
    const s = full();
    const out = s.picks.find((p) => p.start && p.pos === "MID");
    const next = transfer(s, out.id, get(26), fpl);
    expect(next.picks.find((p) => p.id === 26)).toMatchObject({ start: true, paid: 50 });
    expect(next.picks.some((p) => p.id === out.id)).toBe(false);
    expect(next.bank).toBe(s.bank);
    expect(blockedReason(s, get(16), fpl, out.id)).toBe("Must play in the same position");
    expect(transfer(s, out.id, get(16), fpl)).toBe(s);
    expect(blockedReason(s, { ...get(26), price: 9999 }, fpl, out.id)).toBe("Not enough money");
  });

  it("lists replacements only from players the squad may take", () => {
    const s = full();
    const out = get(21);
    const result = replacements(fpl, out, {
      budget: 1000,
      exclude: (p) => blockedReason(s, p, fpl, out.id) != null,
    });
    expect(result.rows.map((r) => r.player.id)).toEqual([26]);
  });
});

describe("saved squads", () => {
  it("round-trips, and rejects anything that isn't a squad", () => {
    const s = full();
    expect(parseSavedSquad(JSON.parse(JSON.stringify(s)))).toEqual(s);
    for (const bad of [null, "x", [], {}, { v: 2, picks: [], bank: 1 }, { v: 1, picks: [], bank: "1" }])
      expect(parseSavedSquad(bad)).toBeNull();
  });

  it("drops duplicate and malformed picks and an armband on a substitute", () => {
    const pick = { id: 1, pos: "GKP", name: "A", paid: 50, start: false };
    const out = parseSavedSquad({ v: 1, bank: 0, captain: 1, vice: 9, picks: [pick, pick, { id: "2" }] });
    expect(out).toEqual({ v: 1, bank: 0, captain: null, vice: null, picks: [pick] });
  });

  it("keeps a player FPL no longer lists, marks the squad invalid, and refunds what was paid on removal", () => {
    const gone = file({ players: players.filter((p) => p.id !== 11) });
    const s = full();
    expect(checkSquad(s, gone).problems[0]).toMatch(/P11: no longer in FPL/);
    expect(removePlayer(s, 11, gone).bank).toBe(s.bank + 50);
  });
});

describe("insights", () => {
  const row = (over, share = 1, availability = "available") => ({
    player: { id: 1, points: 10, price: 50, form: 5, ppg: 4, owned: 10, ...over },
    share,
    availability,
    run: { weeks: [], matches: 0, difficulty: null },
  });

  it("ranks value among regulars only, and form only when above the season average", () => {
    const value = bestValue([row({ id: 1, points: 20 }), row({ id: 2, points: 90 }, 0.1)]);
    expect(value.map((v) => v.row.player.id)).toEqual([1]);
    expect(value[0].value).toBe(4);
    expect(improvingForm([row({ form: 3 }), row({ id: 2 })]).map((v) => v.row.player.id)).toEqual([2]);
  });

  it("lists availability concerns by ownership", () => {
    const list = [row({ id: 1, owned: 2 }, 1, "out"), row({ id: 2, owned: 40 }, 1, "doubtful"), row({ id: 3 })];
    expect(availabilityConcerns(list).map((v) => v.row.player.id)).toEqual([2, 1]);
  });

  it("orders club runs easiest first, unrated last", () => {
    const f = parseFpl({
      rules: RULES,
      players: [],
      gameweeks: { next: { id: 1 } },
      clubs: {
        [CLUBS[0].slug]: { played: 0, fixtures: [{ gw: 1, opp: CLUBS[1].slug, home: true, fdr: 5 }] },
        [CLUBS[1].slug]: { played: 0, fixtures: [{ gw: 1, opp: CLUBS[0].slug, home: false, fdr: 2 }] },
        [CLUBS[2].slug]: { played: 0, fixtures: [] },
      },
    });
    expect(clubRuns(f).map((r) => r.slug)).toEqual([CLUBS[1].slug, CLUBS[0].slug, CLUBS[2].slug]);
  });
});
