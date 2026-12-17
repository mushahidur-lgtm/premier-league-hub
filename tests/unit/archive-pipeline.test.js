import { describe, expect, it } from "vitest";
import {
  buildIndex,
  buildSeason,
  fillResults,
  pickResults,
  readLeaders,
  readStandings,
  reconcile,
  seasonMonths,
  tally,
} from "../../scripts/lib/archive.mjs";
import { buildArchive, carryOverArchive, MONTH_LIMIT, buildSeasonFromEspn } from "../../scripts/lib/archive-build.mjs";
import { validateArchiveIndex, validateArchiveSeason, validateMeta } from "../../scripts/lib/validate-data.mjs";
import { fixtureFiles, fixtureIndex, makeSeason } from "../e2e/archive-fixture.js";

/** ESPN's standings response for the synthetic season, as the pipeline reads it. */
const standingsOf = (file) => ({
  children: [
    {
      standings: {
        entries: file.table.map((r) => ({
          team: {
            id: file.clubs[r.club].id,
            displayName: file.clubs[r.club].name,
            shortDisplayName: file.clubs[r.club].short,
            abbreviation: file.clubs[r.club].abbr,
          },
          stats: [
            ["rank", r.pos],
            ["gamesPlayed", r.gp],
            ["wins", r.w],
            ["ties", r.d],
            ["losses", r.l],
            ["pointsFor", r.gf],
            ["pointsAgainst", r.ga],
            ["points", r.pts],
            ["deductions", r.ded],
          ].map(([name, value]) => ({ name, value })),
        })),
      },
    },
  ],
});

/** A scoreboard event for one result. */
const eventOf = (file, [at, h, a, hs, as], extra = {}) => ({
  id: `e${h}-${a}`,
  date: at,
  season: { year: file.year, slug: `${file.year}-${file.year + 1}-barclays-premier-league` },
  competitions: [
    {
      date: at,
      status: { type: { name: "STATUS_FULL_TIME" } },
      competitors: [
        { homeAway: "home", score: String(hs), team: { id: file.clubs[h].id } },
        { homeAway: "away", score: String(as), team: { id: file.clubs[a].id } },
      ],
      ...extra,
    },
  ],
});

const file = makeSeason(2005);
const events = () => file.results.map((r) => eventOf(file, r));
const clubs = file.clubs;

describe("pickResults: which events count", () => {
  it("keeps every full-time match once and in date order", () => {
    const { results, ignored } = pickResults(events(), clubs, 2005);
    expect(results).toEqual(file.results);
    expect(ignored).toEqual({ shells: 0, unplayed: 0, foreign: 0, duplicates: 0 });
  });

  it("skips empty shells, postponed and abandoned copies, and clubs outside the season", () => {
    const list = events();
    const postponed = eventOf(file, file.results[0]);
    postponed.competitions[0].status.type.name = "STATUS_POSTPONED";
    const stranger = eventOf(file, file.results[1]);
    stranger.competitions[0].competitors[0].team.id = "1";
    const { results, ignored } = pickResults([{}, postponed, stranger, ...list], clubs, 2005);
    expect(results).toHaveLength(380);
    expect(ignored).toEqual({ shells: 1, unplayed: 1, foreign: 1, duplicates: 0 });
  });

  it("keeps one of a match filed twice, preferring the event under this season's slug", () => {
    const wrong = eventOf(file, [file.results[0][0], file.results[0][1], file.results[0][2], 9, 9]);
    wrong.season.slug = "2013-2014-barclays-premier-league";
    for (const order of [
      [wrong, ...events()],
      [...events(), wrong],
    ]) {
      const { results, ignored } = pickResults(order, clubs, 2005);
      expect(results).toHaveLength(380);
      expect(results.find((r) => r[1] === file.results[0][1] && r[2] === file.results[0][2])).toEqual(file.results[0]);
      expect(ignored.duplicates).toBe(1);
    }
  });
});

describe("fillResults: club schedules fill gaps and must agree", () => {
  it("adds the missing matches and reports disagreements without changing the base score", () => {
    const base = file.results.slice(0, 379);
    const wrong = [...file.results.slice(0, 1).map((r) => [r[0], r[1], r[2], r[3] + 1, r[4]]), file.results[379]];
    const { results, added, conflicts } = fillResults(base, wrong);
    expect(results).toHaveLength(380);
    expect(added).toBe(1);
    expect(conflicts).toHaveLength(1);
    expect(results.find((r) => r[1] === file.results[0][1] && r[2] === file.results[0][2])[3]).toBe(file.results[0][3]);
  });
});

describe("reconcile: flags, never a recomputed table", () => {
  it("is silent when results and points add up, including a recorded deduction", () => {
    const f = makeSeason(2023, { deducted: true });
    expect(reconcile(f.table, f.results, f.clubs)).toEqual([]);
  });

  it("flags points ESPN lists that wins and draws do not give, with no deduction recorded", () => {
    const f = makeSeason(2009, { silent: true });
    const flags = reconcile(f.table, f.results, f.clubs);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ club: 5, kind: "points" });
    expect(flags[0].text).toMatch(/ESPN records no deduction/);
  });

  it("flags a club whose results do not add up to ESPN's table", () => {
    const f = makeSeason(2002);
    const results = f.results.map((r, i) => (i === 0 ? [r[0], r[1], r[2], r[3] + 1, r[4]] : r));
    const flags = reconcile(f.table, results, f.clubs).filter((x) => x.kind === "results");
    expect(flags.length).toBeGreaterThan(0);
    expect(flags.map((x) => x.club)).toContain(f.results[0][1]);
  });

  it("counts every result for both clubs", () => {
    const t = tally(file.results, 20);
    expect(t.reduce((n, x) => n + x.gp, 0)).toBe(760);
  });
});

describe("readStandings and buildSeason", () => {
  it("reads ESPN's table as given, and says whether the season is complete", () => {
    const read = readStandings(standingsOf(file));
    expect(read.complete).toBe(true);
    expect(read.table[0].pos).toBe(1);
    expect(readStandings({})).toBeNull();
    const partial = standingsOf(file);
    partial.children[0].standings.entries[0].stats.find((s) => s.name === "gamesPlayed").value = 37;
    expect(readStandings(partial).complete).toBe(false);
  });

  it("builds a valid file, and refuses a short or incomplete season", () => {
    const ok = buildSeason({
      year: 2005,
      now: new Date(),
      standings: standingsOf(file),
      events: events(),
      leaders: {},
    });
    expect(validateArchiveSeason(ok.file)).toEqual([]);
    expect(ok.file.coverage).toMatchObject({ results: 380, fromSchedules: 0, tableAgrees: true, leaders: "none" });
    expect(
      buildSeason({
        year: 2005,
        now: new Date(),
        standings: standingsOf(file),
        events: events().slice(1),
        leaders: {},
      }),
    ).toEqual({
      error: "379 of 380 matches found",
    });
    const partial = standingsOf(file);
    partial.children[0].standings.entries[0].stats.find((s) => s.name === "gamesPlayed").value = 20;
    expect(
      buildSeason({ year: 2005, now: new Date(), standings: partial, events: events(), leaders: {} }).error,
    ).toMatch(/not complete/);
  });

  it("fills a short season from the club schedules, and records how many", () => {
    const built = buildSeason({
      year: 2005,
      now: new Date(),
      standings: standingsOf(file),
      events: [{}, ...events().slice(3)],
      scheduleEvents: events().slice(0, 10),
      leaders: {},
    });
    expect(built.file.coverage).toMatchObject({ results: 380, fromSchedules: 3, conflicts: 0 });
    expect(built.file.coverage.ignored.shells).toBe(1);
  });
});

describe("readLeaders", () => {
  const board = (name, value, id = "1") => ({
    athlete: { id, displayName: name, team: { id: clubs[0].id } },
    value,
    displayValue: `Matches: 30, Goals: ${value}`,
  });
  const response = (goals, assists = [board("A. Passer", 10, "2")]) => ({
    stats: [
      { name: "goalsLeaders", leaders: goals },
      { name: "assistsLeaders", leaders: assists },
    ],
  });

  it("keeps a list whose top scorer matches the reference, and a season with no reference unchecked", () => {
    const l = readLeaders(response([board("Thierry Henry", 30), board("B. Second", 22, "3")]), 2003, clubs);
    expect(l.status).toBe("checked");
    expect(l.goals[0]).toMatchObject({ name: "Thierry Henry", value: 30, club: 0, apps: 30 });
    expect(readLeaders(response([board("Someone", 20)]), 2099, clubs).status).toBe("unchecked");
  });

  it("rejects more goals than a season has games, and a top scorer the reference disagrees with", () => {
    expect(readLeaders(response([board("Didier Drogba", 60)]), 2006, clubs)).toMatchObject({ status: "rejected" });
    const low = readLeaders(response([board("Robin van Persie", 13)]), 2011, clubs);
    expect(low.status).toBe("rejected");
    expect(low.reason).toMatch(/disagrees with the Golden Boot/);
    expect(low.goals).toEqual([]);
  });

  it("handles shared awards, accents, and no list at all", () => {
    expect(
      readLeaders(response([board("Dimitar Berbatov", 20), board("Carlos Tévez", 20, "2")]), 2010, clubs).status,
    ).toBe("checked");
    expect(readLeaders(response([board("Dimitar Berbatov", 20)]), 2010, clubs).status).toBe("rejected");
    expect(readLeaders(response([]), 2020, clubs)).toMatchObject({ status: "none" });
    expect(readLeaders({}, 2020, clubs).status).toBe("none");
  });
});

describe("the builder, with a fake ESPN", () => {
  const SEASON = 2005;
  /** Serves the synthetic season, with options to break it. */
  const espn = ({ shells = 0, fullMonth = false, down = false } = {}) => {
    const urls = [];
    const byMonth = new Map(seasonMonths(SEASON).map((m) => [m, []]));
    events().forEach((e, i) => {
      const key = seasonMonths(SEASON)[Math.min(11, Math.floor(i / 32))];
      byMonth.get(key).push(i < shells ? {} : e);
    });
    const getJson = async (url) => {
      urls.push(url);
      if (down) throw new Error("HTTP 503");
      if (/standings/.test(url)) return standingsOf(file);
      const m = /dates=(\d{6})/.exec(url);
      if (m) return { events: fullMonth ? Array.from({ length: MONTH_LIMIT }, () => ({})) : byMonth.get(m[1]) };
      const t = /teams\/(\d+)\/schedule/.exec(url);
      if (t) return { events: events().filter((e) => e.competitions[0].competitors.some((c) => c.team.id === t[1])) };
      if (/statistics/.test(url)) return { stats: [] };
      return null;
    };
    return { getJson, urls };
  };

  it("asks for months with a limit above the busiest month, and skips club schedules when the scoreboard is whole", async () => {
    const { getJson, urls } = espn();
    const r = await buildSeasonFromEspn({ year: SEASON, now: new Date(), getJson });
    expect(r.file.coverage.fromSchedules).toBe(0);
    expect(urls.filter((u) => /dates=/.test(u))).toHaveLength(12);
    expect(urls.every((u) => !/dates=/.test(u) || u.includes(`limit=${MONTH_LIMIT}`))).toBe(true);
    expect(urls.some((u) => /schedule/.test(u))).toBe(false);
    expect(r.requests).toBe(14);
  });

  it("fills from the 20 club schedules when the scoreboard has empty shells", async () => {
    const { getJson, urls } = espn({ shells: 5 });
    const r = await buildSeasonFromEspn({ year: SEASON, now: new Date(), getJson });
    expect(r.file.coverage).toMatchObject({ results: 380, fromSchedules: 5 });
    expect(urls.filter((u) => /schedule/.test(u))).toHaveLength(20);
  });

  it("refuses a month that fills the limit, and reports a failing source instead of guessing", async () => {
    expect(
      (await buildSeasonFromEspn({ year: SEASON, now: new Date(), getJson: espn({ fullMonth: true }).getJson })).error,
    ).toMatch(/cut off/);
    expect(
      (await buildSeasonFromEspn({ year: SEASON, now: new Date(), getJson: espn({ down: true }).getJson })).error,
    ).toMatch(/HTTP 503/);
  });

  it("builds several seasons, listing any it could not build, with an index of the rest", async () => {
    const { getJson } = espn();
    const made = await buildArchive({ years: [SEASON, 2006], lastYear: 2006, now: new Date(), getJson });
    // 2006 has no table in the fake (it serves the 2005 table), so its matches are all outside that season's dates.
    expect(made.files.length + made.failed.length).toBe(2);
    expect(made.index.seasons.length).toBe(made.files.length);
    expect(validateArchiveIndex(made.index)).toEqual([]);
  });
});

describe("carryOverArchive: the regular run only carries files over", () => {
  const files = fixtureFiles();
  const index = fixtureIndex();
  const opts = (live, have = new Set()) => ({
    getJson: async (path) => {
      const v = live[path];
      if (v instanceof Error) throw v;
      return v === undefined ? null : v;
    },
    have,
    validate: validateArchiveSeason,
    validateIndex: validateArchiveIndex,
  });
  const liveOf = () => ({
    "archive/index.json": index,
    ...Object.fromEntries(files.map((f) => [`archive/${f.year}.json`, f])),
  });

  it("takes every listed season from the live site", async () => {
    const r = await carryOverArchive(opts(liveOf()));
    expect(r.files.map((f) => f.year).sort()).toEqual([2002, 2009, 2025]);
    expect(r.missing).toEqual([]);
    expect(r.problems).toEqual([]);
  });

  it("does not fetch what is already local, and does nothing when the live site has no archive", async () => {
    const r = await carryOverArchive(opts(liveOf(), new Set([2025, 2009])));
    expect(r.files.map((f) => f.year)).toEqual([2002]);
    expect(await carryOverArchive(opts({}))).toEqual({ files: [], listed: [], missing: [], problems: [] });
  });

  it("lists a season it could not get as missing, and never rebuilds it", async () => {
    const live = liveOf();
    live["archive/2009.json"] = new Error("HTTP 503");
    live["archive/2002.json"] = { ...files[2], results: [] };
    const r = await carryOverArchive(opts(live));
    expect(r.files.map((f) => f.year)).toEqual([2025]);
    expect(r.missing.sort()).toEqual([2002, 2009]);
    expect(r.problems.join(" ")).toMatch(/2009\.json: HTTP 503/);
    expect(r.problems.join(" ")).toMatch(/2002\.json fails its check/);
  });

  it("ignores a live index that fails its check", async () => {
    const r = await carryOverArchive(opts({ "archive/index.json": { version: 1 } }));
    expect(r.files).toEqual([]);
    expect(r.problems[0]).toMatch(/index fails its check/);
  });
});

describe("validators", () => {
  const good = () => makeSeason(2008);
  it("accepts the builder's output and the index", () => {
    expect(validateArchiveSeason(good())).toEqual([]);
    expect(buildIndex([good()], new Date()).seasons[0].finish).toHaveLength(20);
  });

  it("rejects a season that is not 380 distinct matches, with an index out of range, or with an address in it", () => {
    const f = good();
    expect(validateArchiveSeason({ ...f, results: f.results.slice(1) })).toContain(
      "results is not 380 distinct matches",
    );
    expect(
      validateArchiveSeason({ ...f, results: f.results.map((r, i) => (i ? r : [r[0], 25, r[2], r[3], r[4]])) }),
    ).toContain("results is not 380 distinct matches");
    expect(
      validateArchiveSeason({ ...f, results: f.results.map((r, i) => (i ? r : [r[0], r[1], r[2], -1, r[4]])) }),
    ).toContain("results is not 380 distinct matches");
    expect(validateArchiveSeason({ ...f, clubs: f.clubs.slice(1) })).toContain("clubs is not 20 clubs");
    expect(validateArchiveSeason({ ...f, flags: [{ club: 30, kind: "points", text: "x" }] })).toContain(
      "flags malformed",
    );
    expect(validateArchiveSeason({ ...f, coverage: { ...f.coverage, results: 379 } })).toContain("coverage malformed");
    expect(validateArchiveSeason({ ...f, flags: [{ club: 1, kind: "points", text: "see 10.0.0.1" }] }).join()).toMatch(
      /IP address/,
    );
    expect(validateArchiveSeason(null)).toEqual(["season file is not an object"]);
  });

  it("checks the index and meta.json's archive summary", () => {
    const i = fixtureIndex();
    expect(validateArchiveIndex({ ...i, seasons: [i.seasons[0], i.seasons[0]] })).toContain(
      "a season entry is malformed",
    );
    expect(validateArchiveIndex({ ...i, clubs: { x: "no digits" } })).toContain("clubs malformed");
    const meta = {
      generatedAt: new Date().toISOString(),
      counts: {},
      feeds: [],
      archive: { asOf: null, seasons: 0, carriedOver: [], built: [], missing: [], problems: [] },
    };
    expect(validateMeta(meta)).toEqual([]);
    expect(validateMeta({ ...meta, archive: { ...meta.archive, missing: ["2009"] } })).toContain(
      "archive summary malformed",
    );
  });
});
