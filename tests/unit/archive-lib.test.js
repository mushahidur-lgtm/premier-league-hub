import { describe, expect, it } from "vitest";
import {
  clubHistory,
  clubIndex,
  clubSummary,
  groupByMonth,
  indexClubs,
  parseArchiveIndex,
  parseArchiveSeason,
  pickSeason,
  resultsFor,
} from "../../src/lib/archive.js";
import { LOADERS, loaderFor } from "../../src/lib/data.js";
import { pageKey, parseHash, toHash } from "../../src/lib/route.js";
import { buildStatus, parseStatus } from "../../src/lib/status.js";
import { titleFor } from "../../src/lib/titles.js";
import { judgeDeploy } from "../../scripts/lib/smoke.mjs";
import { fixtureIndex, makeSeason } from "../e2e/archive-fixture.js";
import { readFileSync } from "node:fs";

const season = () => parseArchiveSeason(JSON.parse(JSON.stringify(makeSeason(2025))));
const index = () => parseArchiveIndex(JSON.parse(JSON.stringify(fixtureIndex())));

describe("parsing", () => {
  it("revives dates and sorts seasons newest first", () => {
    const i = index();
    expect(i.seasons.map((s) => s.year)).toEqual([2025, 2009, 2002]);
    expect(i.seasons[0].builtAt).toBeInstanceOf(Date);
    const s = season();
    expect(s.results[0].at).toBeInstanceOf(Date);
    expect(s.results).toHaveLength(380);
  });

  it("throws on a wrong shape and drops single malformed records", () => {
    expect(() => parseArchiveIndex([])).toThrow(/Unexpected response format/);
    expect(() => parseArchiveIndex({ generatedAt: "x" })).toThrow();
    expect(() => parseArchiveSeason({ year: 2025 })).toThrow();
    const raw = JSON.parse(JSON.stringify(makeSeason(2025)));
    raw.results.push([raw.results[0][0], 99, 1, 1, 1], ["not a date", 1, 2, 1, 1]);
    raw.flags = [{ club: 99, kind: "points", text: "x" }];
    const s = parseArchiveSeason(raw);
    expect(s.results).toHaveLength(380);
    expect(s.flags).toEqual([]);
    const rawIndex = JSON.parse(JSON.stringify(fixtureIndex()));
    rawIndex.seasons.push({ year: "x" });
    expect(parseArchiveIndex(rawIndex).seasons).toHaveLength(3);
  });
});

describe("season helpers", () => {
  it("filters one club's results, and head to head", () => {
    const s = season();
    expect(resultsFor(s, -1)).toHaveLength(380);
    expect(resultsFor(s, 4)).toHaveLength(38);
    const h2h = resultsFor(s, 4, 7);
    expect(h2h).toHaveLength(2);
    expect(h2h.every((r) => [r.home, r.away].sort().join() === "4,7")).toBe(true);
    expect(clubIndex(s, s.clubs[7].id)).toBe(7);
    expect(clubIndex(s, "1")).toBe(-1);
    expect(clubIndex(s, null)).toBe(-1);
  });

  it("groups by month in the order given", () => {
    const s = season();
    const groups = groupByMonth(s.results, (d) => d.toISOString().slice(0, 7));
    expect(groups.reduce((n, g) => n + g.results.length, 0)).toBe(380);
    expect(groups.map((g) => g.month)).toEqual([...groups.map((g) => g.month)].sort());
  });

  it("works a club's figures out from its results alone", () => {
    const s = season();
    const sum = clubSummary(s, 0);
    const row = s.table.find((r) => r.club === 0);
    expect(sum.home.p + sum.away.p).toBe(38);
    expect(sum.home.w + sum.away.w).toBe(row.w);
    expect(sum.home.gf + sum.away.gf).toBe(row.gf);
    expect(sum.longestUnbeaten).toBeGreaterThanOrEqual(sum.longestWins);
    if (sum.biggestWin) expect(sum.biggestWin.gf).toBeGreaterThan(sum.biggestWin.ga);
  });

  it("lists a club's finishes across the index, and picks a season", () => {
    const i = index();
    const id = i.seasons[0].finish[0][0];
    expect(clubHistory(i, id)).toHaveLength(3);
    expect(clubHistory(i, id)[0]).toMatchObject({ year: 2025, pos: 1, champion: true });
    expect(clubHistory(i, "1")).toEqual([]);
    expect(pickSeason(i, 2009).year).toBe(2009);
    expect(pickSeason(i, 1999).year).toBe(2025);
    expect(pickSeason({ seasons: [] }, 2009)).toBeNull();
    expect(indexClubs(i)).toHaveLength(20);
  });
});

describe("the address", () => {
  it("parses every part, defaults the rest, and drops what is not valid", () => {
    expect(parseHash("#/archive")).toEqual({ name: "archive", season: null, view: "table", club: null, vs: null });
    expect(parseHash("#/archive?season=2009&view=leaders")).toMatchObject({ season: 2009, view: "leaders" });
    expect(parseHash("#/archive?season=x&view=bogus&club=<a>")).toEqual({
      name: "archive",
      season: null,
      view: "table",
      club: null,
      vs: null,
    });
    expect(parseHash("#/archive?vs=12")).toMatchObject({ club: null, vs: null });
    expect(parseHash("#/archive?view=results&club=360&vs=359")).toMatchObject({ club: "360", vs: "359" });
  });

  it("round-trips, and a filter does not make a new page", () => {
    for (const h of [
      "#/archive",
      "#/archive?season=2009",
      "#/archive?season=2009&view=results&club=360&vs=359",
      "#/archive?view=clubs",
    ])
      expect(toHash(parseHash(h))).toBe(h);
    expect(pageKey(parseHash("#/archive?season=2009"))).toBe(pageKey(parseHash("#/archive?view=results")));
  });

  it("titles the page with its season", () => {
    expect(titleFor(parseHash("#/archive"))).toMatch(/^Archive: past seasons/);
    expect(titleFor(parseHash("#/archive?season=2009"))).toMatch(/^2009-10 season · Archive/);
  });
});

describe("loading", () => {
  it("has a loader per kind, validates the year, and never saves season data", async () => {
    expect(loaderFor("archive")).toBe(LOADERS.archive);
    expect(loaderFor("archive:x")).toBeNull();
    expect(loaderFor("archiveSeason:2009")).toBeTypeOf("function");
    expect(loaderFor("archiveSeason:20x9")).toBeNull();
    expect(loaderFor("archiveSeason")).toBeNull();
  });
});

describe("data status", () => {
  const meta = JSON.parse(readFileSync("tests/e2e/fixtures/meta.json", "utf8"));
  const status = (archive) => {
    const s = parseStatus({ ...meta, archive });
    return buildStatus(s, { now: Date.parse(meta.generatedAt), staleAfter: 10 * 3600e3 }).find(
      (d) => d.id === "archive",
    );
  };

  it("is healthy however old it is, and degraded when a season could not be carried over", () => {
    const ok = status({ ...meta.archive, asOf: "2026-01-01T00:00:00.000Z" });
    expect(ok.health).toBe("healthy");
    expect(ok.facts).toEqual([{ label: "Seasons", value: "3" }]);
    const short = status({ ...meta.archive, missing: [2009] });
    expect(short.health).toBe("degraded");
    expect(short.facts.map((f) => f.label)).toContain("Seasons not carried over");
  });

  it("is left out until there is something to report, and unavailable when carrying over failed entirely", () => {
    const none = { asOf: null, seasons: 0, carriedOver: [], built: [], missing: [], problems: [] };
    expect(status(none)).toBeUndefined();
    expect(status({ ...none, problems: ["archive/index.json: HTTP 503"] }).health).toBe("unavailable");
    const old = { ...meta };
    delete old.archive;
    expect(buildStatus(parseStatus(old), { staleAfter: 1 }).some((d) => d.id === "archive")).toBe(false);
  });
});

describe("post-deploy smoke check", () => {
  const files = () => ({
    ...Object.fromEntries(
      ["news.json", "meta.json", "league.json", "stats.json", "fpl.json"].map((n) => [
        n,
        JSON.parse(readFileSync(`tests/e2e/fixtures/${n}`, "utf8")),
      ]),
    ),
    "archive/index.json": fixtureIndex(),
  });
  const run = (f) =>
    judgeDeploy({
      expected: "abc",
      version: { build: "abc" },
      files: f,
      now: Date.parse(files()["meta.json"].generatedAt) + 3600e3,
    });

  it("passes with an archive, warns when it was never built, and fails on a broken index", () => {
    expect(run(files())).toEqual({ errors: [], warnings: [] });
    const none = files();
    none["archive/index.json"] = null;
    none["meta.json"].archive = { asOf: null, seasons: 0, carriedOver: [], built: [], missing: [], problems: [] };
    expect(run(none)).toEqual({
      errors: [],
      warnings: ["data/archive/index.json was not written: its source failed and there was no earlier copy"],
    });
    const broken = files();
    broken["archive/index.json"] = { version: 2 };
    expect(run(broken).errors[0]).toMatch(/archive\/index\.json fails its schema check/);
    const gone = files();
    gone["archive/index.json"] = null;
    expect(run(gone).errors).toEqual(["data/archive/index.json is missing or not JSON"]);
  });
});
