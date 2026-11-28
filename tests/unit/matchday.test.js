import { describe, expect, it } from "vitest";
import { blankAndDouble, dateRange, groupMatches, needsPolling, sideDetails } from "../../src/lib/matchday.js";
import { parseEvent } from "../../src/lib/parsers.js";
import { parseHash, toHash } from "../../src/lib/route.js";
import { titleFor } from "../../src/lib/titles.js";

const NOW = Date.parse("2026-11-21T15:00:00Z");
const at = (minutes) => new Date(NOW + minutes * 60e3);
const match = (state, minutes, extra = {}) => ({ state, date: at(minutes), postponed: false, ...extra });

describe("grouping a gameweek", () => {
  const list = [
    match("in", -30),
    match("pre", 90),
    match("post", -200),
    match("pre", 0, { postponed: true }),
    match("pre", -5),
  ];

  it("puts each match in one group; a passed kick-off without a result stays upcoming", () => {
    const g = groupMatches(list, NOW);
    expect([g.live.length, g.upcoming.length, g.completed.length, g.postponed.length]).toEqual([1, 2, 1, 1]);
  });

  it("finds the first and last kick-off", () => {
    expect(dateRange(list)).toEqual({ from: at(-200), to: at(90) });
    expect(dateRange([{ date: null }])).toBeNull();
  });

  it("polls only while a match is in play or about to start, and never for FPL-only rows", () => {
    expect(needsPolling([match("pre", 60)], NOW)).toBe(false);
    expect(needsPolling([match("pre", 4)], NOW)).toBe(true);
    expect(needsPolling([match("in", -10)], NOW)).toBe(true);
    expect(needsPolling([match("post", -200)], NOW)).toBe(false);
    expect(needsPolling([match("pre", -10, { source: "fpl" })], NOW)).toBe(false);
  });
});

describe("blank and double gameweeks", () => {
  const slugs = ["a", "b", "c", "d"];
  const fixtures = [
    { gameweek: 3, home: "a", away: "b" },
    { gameweek: 3, home: "c", away: "a" },
  ];
  it("lists clubs with none or two", () => {
    expect(blankAndDouble(fixtures, 3, slugs)).toEqual({ blank: ["d"], double: ["a"] });
  });
  it("says nothing about a gameweek with no fixtures listed", () => {
    expect(blankAndDouble(fixtures, 4, slugs)).toEqual({ blank: [], double: [] });
  });
});

describe("scorers", () => {
  const event = {
    id: "1",
    date: "2026-11-21T15:00:00Z",
    competitions: [
      {
        competitors: [
          { homeAway: "home", team: { id: "10" }, score: "2" },
          { homeAway: "away", team: { id: "20" }, score: "0" },
        ],
        details: [
          {
            clock: { displayValue: "5'" },
            team: { id: "10" },
            scoringPlay: true,
            athletesInvolved: [{ id: "7", displayName: "A. Player" }],
          },
          { clock: { displayValue: "9'" }, team: { id: "10" }, yellowCard: true, athletesInvolved: [{ id: "8" }] },
          {
            clock: { displayValue: "50'" },
            team: { id: "10" },
            scoringPlay: true,
            penaltyKick: true,
            athletesInvolved: [{ id: "7", displayName: "A. Player" }],
          },
          { clock: { displayValue: "60'" }, team: { id: "20" }, redCard: true, athletesInvolved: [] },
          { clock: { displayValue: "120'" }, team: { id: "20" }, scoringPlay: true, shootout: true },
        ],
      },
    ],
  };

  it("reads goals and red cards from a scoreboard event; yellows and shootout kicks are left out", () => {
    expect(parseEvent(event).details.map((d) => d.kind)).toEqual(["goal", "penalty", "red"]);
    expect(parseEvent({ ...event, competitions: [{ ...event.competitions[0], details: undefined }] }).details).toEqual(
      [],
    );
  });

  it("gives one line per player with every minute; an unnamed player is said to be unnamed", () => {
    const { details } = parseEvent(event);
    expect(sideDetails(details, "10")).toEqual([
      { key: "goal-7", playerId: "7", name: "A. Player", red: false, minutes: ["5'", "50' (pen)"] },
    ]);
    expect(sideDetails(details, "20")).toMatchObject([{ name: "Unnamed player", red: true, playerId: null }]);
    expect(sideDetails(undefined, "10")).toEqual([]);
  });
});

describe("matchday, table and clubs routes", () => {
  it("keeps the gameweek in the address and rejects nonsense", () => {
    expect(parseHash("#/matches?gw=12")).toEqual({ name: "matches", gw: 12 });
    for (const bad of ["#/matches", "#/matches?gw=0", "#/matches?gw=99", "#/matches?gw=x"])
      expect(parseHash(bad)).toEqual({ name: "matches", gw: null });
    expect(toHash({ name: "matches", gw: 12 })).toBe("#/matches?gw=12");
    expect(toHash({ name: "matches", gw: null })).toBe("#/matches");
  });
  it("parses and titles the table and clubs pages", () => {
    for (const name of ["table", "clubs"]) {
      expect(parseHash(`#/${name}`)).toEqual({ name });
      expect(toHash({ name })).toBe(`#/${name}`);
    }
    expect(titleFor({ name: "table" })).toBe("Premier League table · Premier League Hub");
    expect(titleFor({ name: "matches", gw: 4 })).toBe("Gameweek 4 matches · Premier League Hub");
  });
});
