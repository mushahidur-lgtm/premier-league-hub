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
