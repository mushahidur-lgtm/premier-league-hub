import { describe, expect, it } from "vitest";
import { captainRows, CAPTAIN_SORTS, sortCaptains, SMALL_SAMPLE_MINUTES } from "../../src/lib/captain.js";
import { chipKey, chipName, gameweekOutlook, parseChipState, planWarnings, squadWeek } from "../../src/lib/chips.js";
import { makeFpl, makeSquad, player, SLUG, squadPlayersList } from "./fpl-helpers.js";

const fx = (id, gameweek, h, a) => ({ id, gameweek, home: SLUG[h], away: SLUG[a] });
// Gameweek 17: clubs 0–17 play once, 18 and 19 are blank. Gameweek 18: club 0 plays twice.
const week = (gw, from) => Array.from({ length: 9 }, (_, i) => fx(from + i, gw, i * 2, i * 2 + 1));
const league = [...week(17, 1), ...week(18, 20), fx(40, 18, 18, 0), fx(50, null, 18, 19)];
const clubs = { [SLUG[0]]: { played: 10, fixtures: [{ gw: 16, opp: SLUG[1], home: true, fdr: 2 }] } };
const fpl = makeFpl({ clubs });
const squad = makeSquad(fpl);

describe("chips (lib/chips.js)", () => {
  it("names FPL's chips and keeps a new one's own name", () => {
    expect(["wildcard", "freehit", "bboost", "3xc"].map(chipName)).toEqual([
      "Wildcard",
      "Free Hit",
      "Bench Boost",
      "Triple Captain",
    ]);
    expect(chipName("mystery")).toBe("mystery");
  });

  it("finds the blank and double clubs from the fixtures as scheduled", () => {
    const gw18 = gameweekOutlook(league, 18);
    expect(gw18.double).toEqual([SLUG[0]]);
    expect(gw18.blank).toEqual([SLUG[19]]);
    expect(gameweekOutlook(league, 17).blank).toEqual([SLUG[18], SLUG[19]]);
  });

  it("says nothing about a gameweek with no scheduled fixtures, or without the fixture list", () => {
    expect(gameweekOutlook(league, 30)).toBeNull();
    expect(gameweekOutlook(null, 17)).toBeNull();
  });

  it("counts what the squad has in a gameweek", () => {
    const w = squadWeek(squad, fpl, league, 18);
    expect(w).toMatchObject({ double: ["P1"], blank: [], xiMatches: 12, benchMatches: 4 });
    expect(squadWeek(squad, fpl, league, 17).blank).toEqual([]);
    expect(squadWeek(squad, fpl, league, 16)).toBeNull();
  });

  it("averages FPL's difficulty only where the fixture file rates it", () => {
    const rated = makeFpl({
      clubs: { [SLUG[0]]: { played: 1, fixtures: [{ gw: 18, opp: SLUG[1], home: true, fdr: 4 }] } },
    });
    expect(squadWeek(squad, rated, league, 18).difficulty).toBe(4);
    expect(squadWeek(squad, fpl, league, 18).difficulty).toBeNull();
  });

  it("reads saved chip marks and plans, dropping another season's and anything malformed", () => {
    const key = chipKey(fpl.chips[0]);
    const saved = { v: 1, season: "2026-27", used: { [key]: true, junk: "x" }, plan: { [key]: 18, other: 99 } };
    expect(parseChipState(saved, fpl)).toEqual({ used: { [key]: true }, plan: { [key]: 18 } });
    expect(parseChipState({ ...saved, season: "2025-26" }, fpl)).toEqual({ used: {}, plan: {} });
    expect(parseChipState(null, fpl)).toEqual({ used: {}, plan: {} });
  });

  it("warns about plans that clash, have passed, are outside the window or use a chip marked used", () => {
    const [boost, wild] = fpl.chips.map(chipKey);
    const warn = (state) => planWarnings(state, fpl).join(" ");
    expect(warn({ used: {}, plan: { [boost]: 18, [wild]: 18 } })).toContain("Gameweek 18");
    expect(warn({ used: {}, plan: { [wild]: 18 } })).toContain("can only be played in Gameweeks 20–38");
    expect(warn({ used: {}, plan: { [boost]: 12 } })).toContain("has passed");
    expect(warn({ used: { [boost]: true }, plan: { [boost]: 18 } })).toContain("marked as used");
    expect(warn({ used: {}, plan: { [boost]: 18 } })).toBe("");
  });
});

describe("captaincy figures (lib/captain.js)", () => {
  const players = [
    ...squadPlayersList().slice(0, 1),
    player(2, "FWD", 1, 80, { ep: 7, form: 6 }),
    player(3, "MID", 2, 70, { ep: null, form: null, xg: null, minutes: 90 }),
  ];
  const f = makeFpl({ players, clubs });

  it("gives each candidate its figures, next fixtures, coverage and a small-sample flag", () => {
    const [a, , c] = captainRows(f, f.players);
    expect(a.next).toEqual([{ opp: SLUG[1], home: true, fdr: 2, gw: 16, kickoff: null }]);
    expect(a.coverage).toEqual({ have: 9, of: 9 });
    expect(a.small).toBe(false);
    expect(c.coverage.have).toBeLessThan(c.coverage.of);
    expect(c.small).toBe(true);
    expect(SMALL_SAMPLE_MINUTES).toBe(270);
  });

  it("sorts by one named figure with unknowns last, and never by a made-up score", () => {
    const rows = captainRows(f, f.players);
    expect(sortCaptains(rows, "ep").map((r) => r.player.id)).toEqual([2, 1, 3]);
    expect(Object.keys(CAPTAIN_SORTS)).not.toContain("score");
    expect(sortCaptains(rows, "difficulty")[0].player.id).toBe(1);
  });

  it("marks a player a recent headline reports injured as doubtful", () => {
    const f2 = makeFpl({ players: [player(1, "FWD", 0, 80, { espn: "77" })] });
    expect(captainRows(f2, f2.players, new Set(["77"]))[0].availability).toBe("doubtful");
  });
});
