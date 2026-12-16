import { describe, expect, it } from "vitest";
import { CLUBS } from "../../src/config/clubs.js";
import { search } from "../../src/lib/search.js";

const [A, B, C] = CLUBS;
const NOW = Date.parse("2026-11-20T12:00:00Z");
const fx = (id, home, away, gameweek, offsetDays, finished = false) => ({
  id,
  gameweek,
  home: home.slug,
  away: away.slug,
  kickoff: offsetDays == null ? null : new Date(NOW + offsetDays * 86400e3),
  finished,
});
const fixtures = [
  fx(1, A, B, 1, -90, true),
  fx(2, B, C, 2, -80, true),
  fx(3, B, A, 12, 9),
  fx(4, A, C, 11, 2),
  fx(5, C, A, null, null),
];
const run = (q) => search(q, { clubs: CLUBS, fixtures }, { now: NOW }).fixtures.map((f) => f.id);

describe("searching fixtures", () => {
  it("finds a club's fixtures: still to come first, soonest first, then results newest first", () => {
    expect(run(A.name)).toEqual([4, 3, 5, 1]);
  });

  it("narrows to a pairing when both clubs are named", () => {
    expect(run(`${A.name} ${B.name}`)).toEqual([3, 1]);
  });

  it("finds a gameweek by its number, exactly", () => {
    expect(run("gameweek 1")).toEqual([1]);
    expect(run("gameweek 12")).toEqual([3]);
  });

  it("returns none without a query or a fixture list", () => {
    expect(run("a")).toEqual([]);
    expect(search(A.name, { clubs: CLUBS }).fixtures).toEqual([]);
  });
});
