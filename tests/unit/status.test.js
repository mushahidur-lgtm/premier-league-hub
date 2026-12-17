import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildStatus, combine, overall, parseStatus } from "../../src/lib/status.js";

const HOUR = 3600e3;
const NOW = Date.parse("2026-12-16T12:00:00Z");
const ago = (h) => new Date(NOW - h * HOUR).toISOString();

const meta = (over = {}) => {
  const at = ago(1);
  return {
    generatedAt: at,
    status: "ok",
    problems: [],
    counts: { feeds: 57, feedsOk: 57, items: 500, rostersOk: 20, players: 600 },
    rosters: Array.from({ length: 20 }, () => ({})),
    league: { missing: [], carriedOver: [], asOf: { gameweeks: at, form: at, leaders: at, minutes: at } },
    stats: { missing: [], carriedOver: [], asOf: { current: at, previous: at, players: at }, gaps: 0 },
    fpl: { asOf: at, carriedOver: false, players: 580 },
    feeds: [],
    ...over,
  };
};
const build = (m) => buildStatus(parseStatus(m), { now: NOW, staleAfter: 10 * HOUR });
const byId = (m) => Object.fromEntries(build(m).map((d) => [d.id, d]));
const part = (d, id) => d.parts.find((p) => p.id === id);

describe("data status", () => {
  it("calls a complete recent run healthy", () => {
    const list = build(meta());
    expect(list.map((d) => [d.id, d.health])).toEqual([
      ["news", "healthy"],
      ["league", "healthy"],
      ["fpl", "healthy"],
      ["stats", "healthy"],
    ]);
    expect(overall(list)).toBe("healthy");
    expect(list[0].facts).toContainEqual({ label: "News feeds that answered", value: "57 of 57" });
  });

  it("judges each part by its own date, not the run's", () => {
    const m = meta();
    m.league.asOf.leaders = ago(11);
    m.league.carriedOver = ["leaders"];
    const { league, news } = byId(m);
    expect(part(league, "leaders")).toMatchObject({ health: "delayed", carried: true });
    expect(part(league, "form").health).toBe("healthy");
    expect(league.health).toBe("delayed");
    expect(news.health).toBe("healthy");
  });

  it("is delayed only past the threshold", () => {
    expect(byId(meta({ generatedAt: ago(10) })).news.health).toBe("healthy");
    expect(byId(meta({ generatedAt: ago(10.01) })).news.health).toBe("delayed");
  });

  it("is degraded when data is carried over, or some feeds, squads or clubs failed", () => {
    const m = meta();
    m.fpl.carriedOver = true;
    m.counts.feedsOk = 50;
    m.stats.gaps = 3;
    const d = byId(m);
    expect(d.fpl.health).toBe("degraded");
    expect(d.news.health).toBe("degraded");
    expect(part(d.stats, "current").health).toBe("degraded");
    expect(part(d.stats, "players").health).toBe("healthy");
    const squads = meta();
    squads.counts.rostersOk = 19;
    expect(byId(squads).news.health).toBe("degraded");
  });

  it("marks a missing part unavailable and its dataset degraded, or unavailable when nothing is left", () => {
    const m = meta();
    m.league.missing = ["leaders"];
    expect(byId(m).league.health).toBe("degraded");
    expect(part(byId(m).league, "leaders")).toMatchObject({ health: "unavailable", at: null });
    const none = meta({
      league: { missing: ["gameweeks", "form", "leaders", "minutes"], carriedOver: [], asOf: null },
      fpl: { asOf: null, carriedOver: false, players: 0 },
    });
    const d = byId(none);
    expect(d.league.health).toBe("unavailable");
    expect(d.fpl.health).toBe("unavailable");
    expect(d.fpl.facts).toEqual([]);
    expect(overall(Object.values(d))).toBe("unavailable");
  });

  it("does not call data healthy when an older report says nothing about it", () => {
    const old = { generatedAt: ago(1), counts: { feeds: 57, feedsOk: 57, items: 500 }, feeds: [] };
    const d = byId(old);
    expect(d.league).toMatchObject({ health: "unknown", parts: [] });
    expect(d.fpl.health).toBe("unknown");
    expect(d.stats.health).toBe("unknown");
    expect(overall(Object.values(d))).toBe("unknown");
    expect(d.news.facts.map((f) => f.label)).not.toContain("Squads read for player tags");
  });

  it("lets no text from the report through", () => {
    const secret = "https://internal.example/feed?key=1 10.0.0.1 ECONNRESET";
    const m = meta({
      problems: [secret],
      feeds: [{ url: secret, error: secret, outlet: secret, ok: false }],
      rosters: [{ club: secret, error: secret, ok: false }],
      league: { missing: [secret], carriedOver: [secret], asOf: { gameweeks: secret }, problems: [secret] },
      stats: { missing: [], carriedOver: [secret], asOf: { current: secret }, gaps: secret, problems: [secret] },
      fpl: { asOf: secret, carriedOver: secret, players: secret, problems: [secret] },
      counts: { feeds: secret, feedsOk: secret, items: secret },
    });
    expect(JSON.stringify([parseStatus(m), build(m)])).not.toMatch(/internal|10\.0\.0\.1|ECONN/);
  });

  it("rejects a file with no run time", () => {
    expect(() => parseStatus({ counts: {} })).toThrow();
    expect(() => parseStatus([])).toThrow();
  });

  it("reads the recorded pipeline report", () => {
    const recorded = JSON.parse(readFileSync("tests/e2e/fixtures/meta.json", "utf8"));
    const list = buildStatus(parseStatus(recorded), {
      now: Date.parse(recorded.generatedAt) + HOUR,
      staleAfter: 10 * HOUR,
    });
    expect(list.every((d) => d.health === "healthy")).toBe(true);
  });

  it("combines no parts to unknown", () => expect(combine([])).toBe("unknown"));
});
