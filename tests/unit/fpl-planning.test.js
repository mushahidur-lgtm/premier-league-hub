import { describe, expect, it } from "vitest";
import { defaultScenarios, evaluateScenario, MAX_SCENARIOS, parseScenarios } from "../../src/lib/scenarios.js";
import { clubBySlug } from "../../src/config/clubs.js";
import { applyTransfers, checkSquad } from "../../src/lib/squad.js";
import { makeFpl, makeSquad, player, SLUG, squadPlayersList } from "./fpl-helpers.js";

const fpl = makeFpl();
const squad = makeSquad(fpl);

describe("several transfers at once (lib/squad.js applyTransfers)", () => {
  it("sells everyone first, then buys, so the order of the moves doesn't matter", () => {
    // Bank £2.0m: the £9.0m midfielder is affordable only with the money from the other sale.
    const rich = makeFpl({ players: [...squadPlayersList(), player(103, "MID", 17, 90), player(105, "MID", 2, 40)] });
    const moves = [
      { out: 8, in: 103 },
      { out: 9, in: 105 },
    ];
    const s = makeSquad(rich, { bank: 30 });
    for (const order of [moves, [...moves].reverse()]) {
      const { squad: after, problems } = applyTransfers(s, order, rich);
      expect(problems).toEqual([]);
      expect(after.bank).toBe(30 + 50 + 50 - 90 - 40);
      expect(after.picks).toHaveLength(15);
    }
  });

  it("puts each new player in the old one's place and drops a sold captain's armband", () => {
    const { squad: after } = applyTransfers(squad, [{ out: 3, in: 101 }], fpl);
    expect(after.picks[2]).toMatchObject({ id: 101, start: true, paid: 55 });
    expect(after.captain).toBeNull();
    expect(after.vice).toBe(8);
  });

  it("leaves the saved squad alone", () => {
    const before = structuredClone(squad);
    applyTransfers(squad, [{ out: 3, in: 101 }], fpl);
    expect(squad).toEqual(before);
  });

  it("explains a move that can't be made and doesn't apply it", () => {
    const why = (moves) =>
      applyTransfers(squad, moves, fpl)
        .problems.map((p) => p.text)
        .join(" ");
    expect(why([{ out: 99, in: 101 }])).toContain("isn’t in your squad");
    expect(why([{ out: 3, in: null }])).toContain("Choose a replacement for P3");
    expect(why([{ out: 3, in: 4 }])).toContain("P4 is already in your squad");
    expect(why([{ out: 3, in: 102 }])).toContain("P102 can’t replace P3");
    expect(why([{ out: 3, in: 3 }])).toContain("sell and buy the same player");
    expect(
      why([
        { out: 8, in: 102 },
        { out: 9, in: 102 },
      ]),
    ).toContain("P102 is chosen twice");
    expect(why([{ out: 3, in: 12345 }])).toContain("no longer in FPL’s list");
  });

  it("checks the budget and the club limit on the finished squad, each with a way to fix it", () => {
    const poor = applyTransfers({ ...squad, bank: 0 }, [{ out: 8, in: 103 }], fpl);
    expect(poor.problems).toEqual([
      { text: "You have spent more than the budget.", fix: expect.stringContaining("£4.0m short") },
    ]);
    const crowded = makeFpl({
      players: [...squadPlayersList(), player(201, "DEF", 0, 40), player(202, "DEF", 0, 40), player(203, "DEF", 0, 40)],
    });
    const { problems } = applyTransfers(
      makeSquad(crowded),
      [
        { out: 4, in: 201 },
        { out: 5, in: 202 },
        { out: 6, in: 203 },
      ],
      crowded,
    );
    // The club by name, not by the id in the address.
    expect(problems[0].text).toContain(`4 players from ${clubBySlug(SLUG[0]).name}`);
    expect(problems[0].fix).toContain("another club");
  });

  it("can check a squad without requiring armbands", () => {
    const bare = { ...squad, captain: null, vice: null };
    expect(checkSquad(bare, fpl).valid).toBe(false);
    expect(checkSquad(bare, fpl, { armbands: false }).valid).toBe(true);
  });

  it("refuses to judge anything when FPL's squad rules are missing", () => {
    const none = makeFpl({ rules: { perClub: null } });
    const { problems } = applyTransfers(squad, [{ out: 3, in: 101 }], none);
    expect(problems[0].text).toContain("rules are unavailable");
  });
});

describe("transfer scenarios (lib/scenarios.js)", () => {
  const scenario = {
    id: "a",
    name: "A",
    chip: null,
    moves: [
      { out: 3, in: 101 },
      { out: 8, in: 102 },
    ],
  };
  const prefs = { free: 1, hit: 4 };

  it("charges the typed hit value for each transfer beyond the free ones", () => {
    const r = evaluateScenario(squad, scenario, fpl, prefs);
    expect(r.hit).toEqual({ points: 4, extra: 1, reason: null, nextFree: 1 });
    expect(evaluateScenario(squad, scenario, fpl, { free: 2, hit: 4 }).hit.points).toBe(0);
    expect(evaluateScenario(squad, scenario, fpl, { free: 1, hit: 6 }).hit.points).toBe(6);
  });

  it("rolls unused free transfers over, up to FPL's saved limit", () => {
    const one = { ...scenario, moves: [scenario.moves[0]] };
    expect(evaluateScenario(squad, one, fpl, { free: 3, hit: 4 }).hit.nextFree).toBe(3);
    expect(evaluateScenario(squad, { ...one, moves: [] }, fpl, { free: 5, hit: 4 }).hit.nextFree).toBe(5);
  });

  it("works out no hit without the free transfer count or FPL's transfer rule", () => {
    expect(evaluateScenario(squad, scenario, fpl, { free: null, hit: 4 }).hit).toMatchObject({
      points: null,
      reason: "free",
    });
    const old = makeFpl({ rules: { extraFreeTransfers: null } });
    expect(evaluateScenario(squad, scenario, old, prefs).hit).toMatchObject({ points: null, reason: "rules" });
  });

  it("counts no hit for a Wildcard or Free Hit scenario", () => {
    const r = evaluateScenario(squad, { ...scenario, chip: "wildcard" }, fpl, { free: null, hit: 4 });
    expect(r.hit).toMatchObject({ points: 0, reason: "chip", nextFree: null });
  });

  it("shows FPL's projected difference only when every player has a projection", () => {
    expect(evaluateScenario(squad, scenario, fpl, prefs).ep).toBe(3); // (6 + 5) − (4 + 4)
    const unknown = { ...scenario, moves: [{ out: 13, in: 104 }] };
    expect(evaluateScenario(squad, unknown, fpl, prefs).ep).toBeNull();
  });

  it("reports money for each move and is valid only with no problems", () => {
    const r = evaluateScenario(squad, scenario, fpl, prefs);
    expect(r.valid).toBe(true);
    expect(r.bankAfter).toBe(20 + 100 - 105);
    expect(r.moves[0]).toMatchObject({ sells: 50, costs: 55 });
    expect(evaluateScenario(squad, { ...scenario, moves: [] }, fpl, prefs).valid).toBe(false);
  });

  it("reads saved scenarios field by field, and forgets them in a new season or gameweek", () => {
    const saved = {
      v: 1,
      season: "2026-27",
      free: 2,
      freeGw: 16,
      hit: 4,
      list: [{ id: "a", name: "x".repeat(99), chip: "bogus", moves: [{ out: 3, in: 101 }, { out: "no" }] }, { id: 7 }],
    };
    const parsed = parseScenarios(saved, fpl);
    expect(parsed).toMatchObject({ free: 2, hit: 4 });
    expect(parsed.list).toEqual([{ id: "a", name: "x".repeat(30), chip: null, moves: [{ out: 3, in: 101 }] }]);
    expect(parseScenarios({ ...saved, freeGw: 15 }, fpl).free).toBeNull();
    expect(parseScenarios({ ...saved, season: "2025-26" }, fpl).list).toEqual(defaultScenarios().list);
    expect(parseScenarios("junk", fpl)).toEqual(defaultScenarios());
    expect(parseScenarios({ ...saved, free: 9 }, fpl).free).toBeNull();
    const many = Array.from({ length: 20 }, (_, i) => ({ id: String(i), name: "n", chip: null, moves: [] }));
    expect(parseScenarios({ ...saved, list: many }, fpl).list).toHaveLength(MAX_SCENARIOS);
  });
});
