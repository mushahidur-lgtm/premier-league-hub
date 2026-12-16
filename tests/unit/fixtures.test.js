import { describe, expect, it } from "vitest";
import {
  addDays,
  dayKey,
  isDayKey,
  matchesOnDays,
  monthsForDays,
  nextMatchDay,
  startOfDay,
  weekendOf,
} from "../../src/lib/fixtures.js";

const hours = (key, zone) => (startOfDay(addDays(key, 1), zone) - startOfDay(key, zone)) / 3600e3;

describe("day keys", () => {
  it("accepts only real dates", () => {
    expect(isDayKey("2026-12-31")).toBe(true);
    for (const bad of ["2026-02-30", "2026-13-01", "26-01-01", "today", "", null, "1999-01-01"])
      expect(isDayKey(bad)).toBe(false);
  });

  it("reads the viewer's day, not the UTC one, either side of midnight and New Year", () => {
    const d = new Date("2026-12-31T20:00:00Z");
    expect(dayKey(d, "Europe/London")).toBe("2026-12-31");
    expect(dayKey(d, "Pacific/Auckland")).toBe("2027-01-01");
    expect(dayKey(new Date("2027-01-01T03:00:00Z"), "America/Toronto")).toBe("2026-12-31");
  });

  it("steps calendar days across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it.each([
    ["Europe/London", "2026-03-29", 23],
    ["Europe/London", "2026-10-25", 25],
    ["America/Toronto", "2026-03-08", 23],
    ["America/Toronto", "2026-11-01", 25],
    ["Australia/Sydney", "2026-04-05", 25],
    ["Australia/Sydney", "2026-10-04", 23],
  ])("%s on %s is %i hours long and keeps its own day", (zone, day, length) => {
    expect(hours(day, zone)).toBe(length);
    const start = startOfDay(day, zone);
    expect(dayKey(start, zone)).toBe(day);
    expect(dayKey(new Date(start - 1), zone)).toBe(addDays(day, -1));
    expect(dayKey(new Date(start.getTime() + length * 3600e3 - 1), zone)).toBe(day);
  });

  it("finds this weekend from a weekday, a Saturday and a Sunday", () => {
    expect(weekendOf("2026-12-15")).toEqual(["2026-12-19", "2026-12-20"]);
    expect(weekendOf("2026-12-19")).toEqual(["2026-12-19", "2026-12-20"]);
    expect(weekendOf("2026-12-20")).toEqual(["2026-12-19", "2026-12-20"]);
  });
});

describe("months to ask ESPN for", () => {
  it("is one month in the middle of a month, two where the viewer's day straddles one", () => {
    expect(monthsForDays(["2026-12-15"], "America/Toronto")).toEqual(["202612"]);
    expect(monthsForDays(["2026-12-31"], "America/Toronto")).toEqual(["202612", "202701"]);
    expect(monthsForDays(["2027-01-01"], "Pacific/Auckland")).toEqual(["202612", "202701"]);
    expect(monthsForDays(["2026-12-31"], "Europe/London")).toEqual(["202612"]);
    // A weekend over a month end, in any zone.
    expect(monthsForDays(["2026-10-31", "2026-11-01"], "UTC")).toEqual(["202610", "202611"]);
  });
});

const side = (id) => ({ id, short: id, name: id, score: null });
const espn = (id, iso, home = "359", away = "363") => ({
  id,
  date: new Date(iso),
  state: "pre",
  home: side(home),
  away: side(away),
});
const fpl = (id, iso, gameweek, home = "arsenal", away = "chelsea") => ({
  id,
  gameweek,
  kickoff: iso ? new Date(iso) : null,
  home,
  away,
  finished: false,
  homeScore: null,
  awayScore: null,
});

describe("matches on a day", () => {
  it("groups by the viewer's day and takes the gameweek only from FPL", () => {
    const m = espn("1", "2026-12-31T20:00:00Z");
    const f = [fpl(7, "2026-12-31T20:00:00Z", 19)];
    expect(matchesOnDays(["2027-01-01"], [m], f, "Pacific/Auckland")).toMatchObject([
      { id: "1", gameweek: 19, fplId: 7 },
    ]);
    expect(matchesOnDays(["2026-12-31"], [m], f, "Pacific/Auckland")).toEqual([]);
    expect(matchesOnDays(["2026-12-31"], [m], [], "Europe/London")[0].gameweek).toBeUndefined();
  });

  it("gives no gameweek to a date far from FPL's, or from another season", () => {
    const moved = matchesOnDays(
      ["2026-12-15"],
      [espn("1", "2026-12-15T20:00:00Z")],
      [fpl(7, "2027-02-10T20:00:00Z", 26)],
    );
    expect(moved[0].gameweek).toBeUndefined();
    const old = matchesOnDays(
      ["2025-12-15"],
      [espn("2", "2025-12-15T20:00:00Z")],
      [fpl(7, "2026-12-15T20:00:00Z", 17)],
    );
    expect(old[0].gameweek).toBeUndefined();
  });

  it("fills in a fixture ESPN does not list from FPL, but never one ESPN has moved", () => {
    const f = [fpl(7, "2026-12-15T20:00:00Z", 17)];
    expect(matchesOnDays(["2026-12-15"], [], f, "UTC")).toMatchObject([{ id: null, source: "fpl", gameweek: 17 }]);
    expect(matchesOnDays(["2026-12-15"], [espn("1", "2026-12-16T20:00:00Z")], f, "UTC")).toEqual([]);
  });

  it("lists a match once and finds the next match day", () => {
    const m = espn("1", "2026-12-15T20:00:00Z");
    expect(matchesOnDays(["2026-12-15"], [m, m], null, "UTC")).toHaveLength(1);
    const f = [fpl(1, "2026-12-15T20:00:00Z", 17), fpl(2, "2026-12-19T15:00:00Z", 18), fpl(3, null, null)];
    expect(nextMatchDay("2026-12-15", f, "UTC")).toBe("2026-12-19");
    expect(nextMatchDay("2026-12-19", f, "UTC")).toBeNull();
  });
});
