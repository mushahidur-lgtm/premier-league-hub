import { describe, expect, it } from "vitest";
import { pageKey, parseHash, toHash } from "../../src/lib/route.js";
import { titleFor } from "../../src/lib/titles.js";

describe("home mode in the address", () => {
  it("parses mine and league, and ignores anything else", () => {
    expect(parseHash("#/?home=mine")).toEqual({ name: "home", mode: "mine" });
    expect(parseHash("#/?home=league")).toEqual({ name: "home", mode: "league" });
    expect(parseHash("#/?home=everything")).toStrictEqual({ name: "home" });
    expect(parseHash("#/")).toStrictEqual({ name: "home" });
  });

  it("round-trips, and both modes are the same page", () => {
    for (const hash of ["#/", "#/?home=mine", "#/?home=league"]) expect(toHash(parseHash(hash))).toBe(hash);
    expect(pageKey(parseHash("#/?home=mine"))).toBe(pageKey(parseHash("#/")));
  });

  it("titles the personal home page", () => {
    expect(titleFor(parseHash("#/?home=mine"))).toMatch(/^My Football · /);
    expect(titleFor(parseHash("#/"), { homeMode: "mine" })).toMatch(/^My Football · /);
    expect(titleFor(parseHash("#/?home=league"), { homeMode: "mine" })).toMatch(/table, fixtures and news/);
    expect(titleFor(parseHash("#/"))).toMatch(/table, fixtures and news/);
  });
});

describe("search type in the address", () => {
  it("accepts the known types only", () => {
    for (const type of ["clubs", "players", "fixtures", "stories"])
      expect(parseHash(`#/search?q=abc&type=${type}`)).toEqual({ name: "search", query: "abc", type });
    expect(parseHash("#/search?q=abc&type=all")).toStrictEqual({ name: "search", query: "abc" });
    expect(parseHash("#/search?q=abc&type=<x>")).toStrictEqual({ name: "search", query: "abc" });
  });

  it("round-trips, and the type does not make a new page", () => {
    for (const hash of ["#/search", "#/search?q=abc&type=fixtures", "#/search?type=players", "#/search?q=a%26b"])
      expect(toHash(parseHash(hash))).toBe(hash);
    expect(pageKey(parseHash("#/search?q=abc&type=fixtures"))).toBe(pageKey(parseHash("#/search?q=abc")));
  });
});

describe("matches by date", () => {
  const base = {
    name: "matches",
    gw: null,
    view: "date",
    date: null,
    weekend: false,
    show: "all",
    who: "all",
    club: null,
  };

  it("keeps the gameweek route as it was", () => {
    expect(parseHash("#/matches?gw=12")).toEqual({ name: "matches", gw: 12 });
  });

  it("round-trips the date view and its filters", () => {
    expect(parseHash("#/matches?view=date")).toEqual(base);
    const full = { ...base, date: "2026-12-19", show: "postponed", who: "pinned", club: "arsenal" };
    expect(parseHash(toHash(full))).toEqual(full);
    expect(toHash({ ...base, weekend: true })).toBe("#/matches?view=date&span=weekend");
    expect(parseHash("#/matches?view=date&span=weekend&date=2026-12-19")).toEqual({ ...base, weekend: true });
  });

  it("falls back to today and no filters on bad values", () => {
    expect(parseHash("#/matches?view=date&date=2026-02-30&show=x&who=y&club=<b>")).toEqual(base);
  });
});

describe("Fantasy planning views", () => {
  it("parses, round-trips and titles the planner, captain and chip views", () => {
    for (const [view, title] of [
      ["planner", "Transfer planner"],
      ["captain", "Captaincy"],
      ["chips", "Chip planner"],
    ]) {
      const route = parseHash(`#/fpl?view=${view}`);
      expect(route.view).toBe(view);
      expect(toHash(route)).toBe(`#/fpl?view=${view}`);
      expect(titleFor(route)).toBe(`${title} · Fantasy Premier League · Premier League Hub`);
    }
  });
});

describe("data status route", () => {
  it("parses, round-trips and titles #/status", () => {
    expect(parseHash("#/status")).toEqual({ name: "status" });
    expect(toHash({ name: "status" })).toBe("#/status");
    expect(titleFor(parseHash("#/status"))).toMatch(/^Data status · /);
    expect(parseHash("#/status/feeds").name).toBe("not-found");
  });
});
