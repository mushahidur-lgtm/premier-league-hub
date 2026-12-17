import { describe, expect, it } from "vitest";
import { CLUBS } from "../../src/config/clubs.js";
import {
  addMonths,
  agendaDays,
  awaitingDate,
  calendarMatches,
  difficultyIndex,
  doubleFor,
  filterCalendar,
  gameweekShape,
  groupByDay,
  isMonthKey,
  MAX_RANGE_DAYS,
  monthDays,
  monthGrid,
} from "../../src/lib/calendar.js";
import { monthsForDays } from "../../src/lib/fixtures.js";
import { parseHash, toHash, pageKey } from "../../src/lib/route.js";
import { parseFpl } from "../../src/lib/fpl.js";
import { titleFor } from "../../src/lib/titles.js";

const SLUGS = CLUBS.map((c) => c.slug);
const club = (i) => CLUBS[i];
const side = (i, score = null) => ({
  id: club(i).espnId,
  name: club(i).name,
  short: club(i).shortName,
  abbr: club(i).abbr,
  score,
});
const espn = (id, h, a, iso, extra = {}) => ({
  id: String(id),
  date: new Date(iso),
  home: side(h),
  away: side(a),
  state: "pre",
  postponed: false,
  ...extra,
});
const fx = (id, gameweek, h, a, iso, extra = {}) => ({
  id,
  gameweek,
  kickoff: iso ? new Date(iso) : null,
  home: SLUGS[h],
  away: SLUGS[a],
  homeScore: null,
  awayScore: null,
  started: false,
  finished: false,
  ...extra,
});
const ctx = (over = {}) => ({
  now: Date.parse("2026-11-19T12:00:00Z"),
  followed: new Set(),
  isPinned: () => false,
  shape: new Map(),
  ...over,
});
const all = { club: null, side: "all", who: "all", show: "all", gw: null, weeks: "all" };

describe("month grid", () => {
  it("is Monday-first and pads only to whole weeks", () => {
    const g = monthGrid("2026-11"); // 1 November 2026 is a Sunday
    expect(g[0][0]).toEqual({ day: "2026-10-26", inMonth: false });
    expect(g[0][6]).toEqual({ day: "2026-11-01", inMonth: true });
    expect(g).toHaveLength(6);
    expect(g.at(-1)[0].day).toBe("2026-11-30");
    expect(g.flat().filter((c) => c.inMonth)).toHaveLength(30);
    expect(g.every((w) => w.length === 7)).toBe(true);
  });

  it("handles a leap February, a 4-week February and a 6-row month", () => {
    expect(monthDays("2028-02")).toHaveLength(29);
    expect(monthDays("2027-02")).toHaveLength(28);
    expect(monthGrid("2027-02")).toHaveLength(4); // starts on a Monday, 28 days
    expect(monthGrid("2026-08")).toHaveLength(6); // starts on a Saturday, 31 days
  });

  it("steps months across the year end", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(addMonths("2026-01", -13)).toBe("2024-12");
    expect(monthGrid("2026-12").flat().at(-1).day).toBe("2027-01-03");
    expect(isMonthKey("2026-12")).toBe(true);
    for (const bad of ["2026-13", "2026-1", "202612", "", null, "1999-12"]) expect(isMonthKey(bad)).toBe(false);
  });

  it("counts a 23- and a 25-hour day once each", () => {
    // London: 29 March 2026 has 23 hours, 25 October 2026 has 25; the month still has one cell per date.
    expect(monthDays("2026-03")).toHaveLength(31);
    expect(monthDays("2026-10")).toHaveLength(31);
    expect(monthDays("2026-10")).toContain("2026-10-25");
  });
});

describe("agenda days", () => {
  it("covers today, a week, the weekend, a month and a custom range", () => {
    const q = { month: "2026-11", from: null, to: null };
    expect(agendaDays({ ...q, span: "today" }, "2026-11-19")).toEqual(["2026-11-19"]);
    expect(agendaDays({ ...q, span: "week" }, "2026-12-29")).toEqual([
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
      "2027-01-04",
    ]);
    expect(agendaDays({ ...q, span: "weekend" }, "2026-11-19")).toEqual(["2026-11-21", "2026-11-22"]);
    expect(agendaDays({ ...q, span: "month" }, "2026-11-19")).toHaveLength(30);
    expect(agendaDays({ ...q, span: "range", from: "2026-11-03", to: "2026-11-05" }, "2026-11-19")).toEqual([
      "2026-11-03",
      "2026-11-04",
      "2026-11-05",
    ]);
  });

  it("swaps a backwards range and caps a long one", () => {
    const q = { month: "2026-11", span: "range" };
    expect(agendaDays({ ...q, from: "2026-11-05", to: "2026-11-03" }, "2026-11-19")).toHaveLength(3);
    expect(agendaDays({ ...q, from: "2026-01-01", to: "2026-12-31" }, "2026-11-19")).toHaveLength(MAX_RANGE_DAYS);
  });

  it("asks for at most two ESPN months for any agenda, and one for November in London", () => {
    expect(monthsForDays(monthDays("2026-11"), "Europe/London")).toEqual(["202611"]);
    expect(monthsForDays(monthDays("2026-12"), "Pacific/Auckland").length).toBeLessThanOrEqual(2);
    expect(
      monthsForDays(
        agendaDays({ span: "range", month: "x", from: "2026-01-01", to: "2026-12-31" }, "2026-11-19"),
        "Europe/London",
      ).length,
    ).toBeLessThanOrEqual(3);
  });
});

describe("matches on days", () => {
  it("groups by the viewer's day, so a late kick-off is on the next day further east", () => {
    const list = [espn(1, 0, 1, "2026-12-31T23:30:00Z"), espn(2, 2, 3, "2026-12-31T10:30:00Z")];
    expect([...groupByDay(list, "Europe/London").keys()]).toEqual(["2026-12-31"]);
    const east = groupByDay(list, "Pacific/Auckland");
    expect([...east.keys()].sort()).toEqual(["2026-12-31", "2027-01-01"]);
    expect(east.get("2027-01-01")).toHaveLength(1);
  });

  it("puts a kick-off right after the clocks go back on the right day", () => {
    // 25 October 2026 01:30 happens twice in London; 23:30Z the day before is 00:30 BST on the 25th.
    const m = espn(1, 0, 1, "2026-10-24T23:30:00Z");
    expect([...groupByDay([m], "Europe/London").keys()]).toEqual(["2026-10-25"]);
    expect([...groupByDay([espn(2, 0, 1, "2027-03-28T00:30:00Z")], "Europe/London").keys()]).toEqual(["2027-03-28"]);
    expect([...groupByDay([espn(3, 0, 1, "2027-03-28T01:30:00Z")], "Europe/London").keys()]).toEqual(["2027-03-28"]);
  });

  it("shows a fixture once, at the date ESPN now lists, even if FPL still has the old one", () => {
    const fixtures = [fx(1, 12, 0, 1, "2026-12-05T15:00:00Z")];
    const moved = [espn(10, 0, 1, "2026-12-06T16:30:00Z")];
    const days = ["2026-12-05", "2026-12-06"];
    const out = calendarMatches(days, moved, fixtures, "Europe/London");
    expect(out).toHaveLength(1);
    expect(out[0].date.toISOString()).toBe("2026-12-06T16:30:00.000Z");
  });

  it("shows a fixture ESPN lists as postponed at FPL's new date, once, and not at the old date", () => {
    const fixtures = [fx(1, 20, 0, 1, "2027-02-10T19:45:00Z")];
    const old = [espn(10, 0, 1, "2026-12-05T15:00:00Z", { postponed: true, statusDetail: "Postponed" })];
    const oldDay = calendarMatches(["2026-12-05"], old, fixtures, "Europe/London");
    expect(oldDay).toEqual([]);
    const newDay = calendarMatches(["2027-02-10"], old, fixtures, "Europe/London");
    expect(newDay).toHaveLength(1);
    expect(newDay[0]).toMatchObject({ source: "fpl", gameweek: 20, fplId: 1 });
    expect(newDay[0].movedFrom.toISOString()).toBe("2026-12-05T15:00:00.000Z");
    // Both days together: still exactly one.
    expect(calendarMatches(["2026-12-05", "2027-02-10"], old, fixtures, "Europe/London")).toHaveLength(1);
  });

  it("keeps a postponed fixture at its old date when FPL has no new date", () => {
    const fixtures = [fx(1, 20, 0, 1, null)];
    const old = [espn(10, 0, 1, "2026-12-05T15:00:00Z", { postponed: true })];
    expect(calendarMatches(["2026-12-05"], old, fixtures, "Europe/London")).toHaveLength(1);
    expect(awaitingDate(fixtures)).toHaveLength(1);
    expect(awaitingDate(fixtures)[0]).toMatchObject({ gameweek: 20, date: null, id: null });
  });

  it("fills in a fixture ESPN does not list from FPL, labelled as FPL's", () => {
    const out = calendarMatches(["2026-12-05"], [], [fx(1, 15, 0, 1, "2026-12-05T15:00:00Z")], "Europe/London");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ source: "fpl", id: null, gameweek: 15 });
  });
});

describe("filters (one function for month and agenda)", () => {
  const fixtures = [
    fx(1, 12, 0, 1, "2026-12-05T15:00:00Z"),
    fx(2, 12, 2, 3, "2026-12-05T17:30:00Z"),
    fx(3, 13, 0, 2, "2026-12-12T15:00:00Z"),
    fx(4, 14, 3, 0, "2026-12-13T14:00:00Z"),
  ];
  const days = monthDays("2026-12");
  const matches = calendarMatches(days, [], fixtures, "Europe/London");

  it("month and agenda for the same days and filters list the same fixtures", () => {
    const month = filterCalendar(calendarMatches(monthDays("2026-12"), [], fixtures, "Europe/London"), all, ctx());
    const agenda = filterCalendar(
      calendarMatches(
        agendaDays({ span: "month", month: "2026-12", from: null, to: null }, "2026-12-01"),
        [],
        fixtures,
        "Europe/London",
      ),
      all,
      ctx(),
    );
    expect(agenda.map((m) => m.fplId)).toEqual(month.map((m) => m.fplId));
    expect(month).toHaveLength(4);
  });

  it("filters by club, home and away", () => {
    const f = { ...all, club: SLUGS[0] };
    expect(filterCalendar(matches, f, ctx())).toHaveLength(3);
    expect(filterCalendar(matches, { ...f, side: "home" }, ctx()).map((m) => m.fplId)).toEqual([1, 3]);
    expect(filterCalendar(matches, { ...f, side: "away" }, ctx()).map((m) => m.fplId)).toEqual([4]);
  });

  it("filters by gameweek, followed clubs and pins", () => {
    expect(filterCalendar(matches, { ...all, gw: 13 }, ctx())).toHaveLength(1);
    expect(
      filterCalendar(matches, { ...all, who: "followed" }, ctx({ followed: new Set([club(3).espnId]) })).map(
        (m) => m.fplId,
      ),
    ).toEqual([2, 4]);
    expect(
      filterCalendar(matches, { ...all, who: "pinned" }, ctx({ isPinned: (m) => m.fplId === 3 })).map((m) => m.fplId),
    ).toEqual([3]);
  });

  it("filters by status with the date view's words, never calling a future match completed", () => {
    expect(filterCalendar(matches, { ...all, show: "completed" }, ctx())).toHaveLength(0);
    expect(filterCalendar(matches, { ...all, show: "upcoming" }, ctx())).toHaveLength(4);
    const post = [espn(9, 0, 1, "2026-12-05T15:00:00Z", { postponed: true })];
    expect(filterCalendar(post, { ...all, show: "postponed" }, ctx())).toHaveLength(1);
  });

  it("knows blank and double gameweeks from FPL's list", () => {
    // Gameweek 12: clubs 0, 1, 2, 3 play once each; add a second match for club 0.
    const list = [...fixtures, fx(5, 12, 4, 0, "2026-12-09T19:45:00Z")];
    const shape = gameweekShape(list, SLUGS);
    expect(shape.get(12).double).toEqual([SLUGS[0]]);
    expect(shape.get(12).blank).toContain(SLUGS[10]);
    const ms = calendarMatches(days, [], list, "Europe/London");
    const dbl = filterCalendar(ms, { ...all, weeks: "double" }, ctx({ shape }));
    expect(dbl.every((m) => m.gameweek === 12)).toBe(true);
    expect(dbl.map((m) => m.fplId).sort()).toEqual([1, 5]); // only fixtures of the club playing twice
    expect(
      doubleFor(
        ms.find((m) => m.fplId === 1),
        shape,
      ),
    ).toEqual([SLUGS[0]]);
    // Blank for club 10: it has no match in any of these gameweeks; the club filter is not applied.
    const blank = filterCalendar(ms, { ...all, club: SLUGS[10], weeks: "blank" }, ctx({ shape }));
    expect(blank.length).toBe(ms.length);
    // Club 0 plays in gameweeks 12, 13 and 14, so none is blank for it.
    expect(filterCalendar(ms, { ...all, club: SLUGS[0], weeks: "blank" }, ctx({ shape }))).toEqual([]);
  });

  it("a gameweek-less match never counts as double or blank", () => {
    const m = [{ ...espn(1, 0, 1, "2026-12-05T15:00:00Z") }];
    expect(filterCalendar(m, { ...all, weeks: "double" }, ctx())).toEqual([]);
    expect(filterCalendar(m, { ...all, weeks: "blank" }, ctx())).toEqual([]);
  });
});

describe("FPL difficulty", () => {
  it("joins both sides of each fixture from the clubs' own lists, null when FPL rates none", () => {
    const fpl = parseFpl({
      clubs: {
        [SLUGS[0]]: {
          played: 5,
          fixtures: [{ gw: 12, kickoff: "2026-12-05T15:00:00Z", opp: SLUGS[1], home: true, fdr: 2 }],
        },
        [SLUGS[1]]: {
          played: 5,
          fixtures: [{ gw: 12, kickoff: "2026-12-05T15:00:00Z", opp: SLUGS[0], home: false, fdr: 4 }],
        },
        [SLUGS[2]]: {
          played: 5,
          fixtures: [{ gw: 12, kickoff: "2026-12-05T17:30:00Z", opp: SLUGS[3], home: true, fdr: 9 }],
        },
      },
    });
    const index = difficultyIndex(fpl);
    expect(index.get(`${SLUGS[0]}-${SLUGS[1]}`)).toEqual({ home: 2, away: 4 });
    expect(index.get(`${SLUGS[2]}-${SLUGS[3]}`)).toEqual({ home: null, away: null }); // 9 is not a rating
    expect(index.get(`${SLUGS[5]}-${SLUGS[6]}`)).toBeUndefined();
    expect(difficultyIndex(null).size).toBe(0);
  });
});

describe("calendar route", () => {
  it("defaults, round-trips and drops what is invalid", () => {
    const r = parseHash("#/calendar");
    expect(r).toMatchObject({
      name: "calendar",
      view: "month",
      month: null,
      date: null,
      span: "week",
      club: null,
      who: "all",
      side: "all",
      show: "all",
      gw: null,
      weeks: "all",
      gws: null,
    });
    expect(toHash(r)).toBe("#/calendar");
    const link =
      "#/calendar?view=agenda&month=2026-12&span=range&from=2026-12-01&to=2026-12-20&club=arsenal&gw=14&gws=5&who=followed&side=home&show=upcoming&weeks=double";
    const parsed = parseHash(link);
    expect(parsed).toMatchObject({
      view: "agenda",
      month: "2026-12",
      span: "range",
      from: "2026-12-01",
      to: "2026-12-20",
      club: "arsenal",
      gw: 14,
      gws: 5,
      who: "followed",
      side: "home",
      show: "upcoming",
      weeks: "double",
    });
    expect(parseHash(toHash(parsed))).toEqual(parsed);
    expect(parseHash("#/calendar?month=2026-13&date=2026-02-30&gw=99&span=x&who=y&view=z&club=BAD CLUB")).toMatchObject(
      { view: "month", month: null, date: null, gw: null, span: "week", who: "all", club: null },
    );
  });

  it("keeps the page (focus) when a filter changes, and has a title", () => {
    expect(pageKey(parseHash("#/calendar?club=arsenal"))).toBe("calendar");
    expect(titleFor(parseHash("#/calendar"))).toMatch(/^Fixture calendar/);
  });
});
