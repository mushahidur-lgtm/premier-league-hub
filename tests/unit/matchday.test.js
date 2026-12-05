import { describe, expect, it } from "vitest";
import {
  blankAndDouble,
  classifyMatch,
  dateRange,
  groupMatches,
  needsPolling,
  orderMatches,
  sideDetails,
  summariseGameweek,
} from "../../src/lib/matchday.js";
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

  it("puts each match in one group; a passed kick-off without a result waits for a status, apart from upcoming", () => {
    const g = groupMatches(list, NOW);
    expect([g.live.length, g.upcoming.length, g.awaiting.length, g.completed.length, g.postponed.length]).toEqual([
      1, 1, 1, 1, 1,
    ]);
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

describe("one status for a match", () => {
  const T = Date.parse("2026-11-21T15:00:00Z");
  const at = (min) => new Date(T + min * 60e3);
  const m = (extra) => ({ state: "pre", date: at(120), postponed: false, ...extra });

  it("maps ESPN's states to the categories", () => {
    expect(classifyMatch(m({ state: "post", completed: true }), T)).toBe("completed");
    expect(classifyMatch(m({ state: "in" }), T)).toBe("live");
    expect(classifyMatch(m(), T)).toBe("upcoming");
    expect(classifyMatch(m({ date: at(-10) }), T)).toBe("awaiting"); // kicked off, ESPN not reporting yet
    expect(classifyMatch(m({ postponed: true, statusDetail: "Postponed" }), T)).toBe("postponed");
    expect(classifyMatch(m({ postponed: true, statusDetail: "Canceled" }), T)).toBe("cancelled");
    expect(classifyMatch(m({ state: "post", completed: true, statusDetail: "Abandoned" }), T)).toBe("abandoned");
    expect(classifyMatch(m({ state: "in", statusDetail: "Suspended" }), T)).toBe("abandoned");
  });

  it("is never 'completed' from a score alone, and never guesses a stale or undated match", () => {
    expect(classifyMatch(m({ state: "post", completed: false }), T)).toBe("unknown");
    expect(classifyMatch(m({ home: { score: 2 }, away: { score: 0 } }), T)).toBe("upcoming");
    expect(classifyMatch(m({ date: at(-10), home: { score: 2 }, away: { score: 0 } }), T)).toBe("awaiting");
    expect(classifyMatch(m({ date: at(-600) }), T)).toBe("awaiting");
    expect(classifyMatch(m({ date: null }), T)).toBe("unknown");
    expect(classifyMatch(null, T)).toBe("unknown");
  });

  it("takes FPL's finished flag as finished, since FPL rows carry no ESPN 'completed'", () => {
    expect(classifyMatch(m({ state: "post", source: "fpl" }), T)).toBe("completed");
  });
});

describe("gameweek summary", () => {
  const T = Date.parse("2026-11-21T15:00:00Z");
  const done = (id, h, a, extra = {}) => ({
    id,
    state: "post",
    completed: true,
    date: new Date(T - 3600e3),
    home: { score: h },
    away: { score: a },
    ...extra,
  });

  it("counts finished matches only for played, goals, draws and wins; live and upcoming apart", () => {
    const s = summariseGameweek(
      [
        done("1", 2, 1),
        done("2", 0, 0),
        done("3", 1, 3),
        { id: "4", state: "in", date: new Date(T - 1800e3), home: { score: 1 }, away: { score: 1 } },
        { id: "5", state: "pre", date: new Date(T + 3600e3), home: { score: null }, away: { score: null } },
        { id: "6", state: "pre", postponed: true, statusDetail: "Postponed", date: new Date(T) },
        { id: "7", state: "pre", postponed: true, statusDetail: "Canceled", date: new Date(T) },
      ],
      T,
    );
    expect(s).toMatchObject({
      total: 7,
      played: 3,
      live: 1,
      remaining: 1,
      goals: 7,
      draws: 1,
      homeWins: 1,
      awayWins: 1,
    });
    expect(s).toMatchObject({ liveGoals: 2, postponed: 1, cancelled: 1, scored: 3, unscored: 0 });
  });

  it("does not count a score as played without a finished status, nor a finished match without scores as goals", () => {
    const s = summariseGameweek(
      [
        { id: "1", state: "pre", date: new Date(T + 3600e3), home: { score: 3 }, away: { score: 0 } },
        done("2", null, null),
        done("3", 1, undefined),
        done("4", -1, 2),
        done("5", NaN, 2),
        done("6", 1, 1),
      ],
      T,
    );
    expect(s).toMatchObject({ played: 5, remaining: 1, goals: 2, draws: 1, scored: 1, unscored: 4 });
    for (const v of Object.values(s)) expect(Number.isFinite(v) && v >= 0).toBe(true);
  });

  it("counts a fixture once when the same identity appears twice, and keeps FPL rows apart", () => {
    const s = summariseGameweek(
      [
        done("1", 1, 0),
        done("1", 1, 0),
        { ...done(null, 2, 2, { source: "fpl" }), fplId: 9 },
        { ...done(null, 2, 2, { source: "fpl" }), fplId: 9 },
      ],
      T,
    );
    expect(s).toMatchObject({ total: 2, played: 2, fromFpl: 1, goals: 5 });
  });

  it("excludes abandoned and unconfirmed matches from every count", () => {
    const s = summariseGameweek(
      [done("1", 1, 0, { statusDetail: "Abandoned" }), { id: "2", state: "pre", date: new Date(T - 600 * 60e3) }],
      T,
    );
    expect(s).toMatchObject({ played: 0, live: 0, remaining: 0, goals: 0, abandoned: 1, awaiting: 1 });
  });

  it("handles no matches and malformed entries", () => {
    expect(summariseGameweek([], T).total).toBe(0);
    expect(summariseGameweek(undefined, T).total).toBe(0);
    expect(() => summariseGameweek([null, {}, { id: "x" }], T)).not.toThrow();
  });
});

describe("order on the matchday page", () => {
  const T = Date.parse("2026-11-21T15:00:00Z");
  const m = (id, state, minutes, extra = {}) => ({
    id,
    state,
    postponed: false,
    completed: state === "post",
    date: minutes == null ? null : new Date(T + minutes * 60e3),
    ...extra,
  });

  it("puts pinned live, other live, pinned upcoming, other upcoming, then finished", () => {
    const list = [
      m("done", "post", -300),
      m("up2", "pre", 300),
      m("live1", "in", -30),
      m("up1", "pre", 200),
      m("live2", "in", -20),
      m("pinned-up", "pre", 400),
    ];
    const g = orderMatches(list, (x) => ["live2", "pinned-up"].includes(x.id), T);
    expect(g.live.map((x) => x.id)).toEqual(["live2", "live1"]);
    expect(g.upcoming.map((x) => x.id)).toEqual(["pinned-up", "up1", "up2"]);
    expect(g.completed.map((x) => x.id)).toEqual(["done"]);
  });

  it("is deterministic when kick-offs are missing or equal, and does not change its input", () => {
    const list = [m("b", "pre", null), m("a", "pre", null), m("d", "pre", 60), m("c", "pre", 60)];
    const copy = [...list];
    const g = orderMatches(list, () => false, T);
    expect(g.upcoming.map((x) => x.id)).toEqual(["c", "d", "a", "b"]);
    expect(list).toEqual(copy);
    expect(orderMatches([...list].reverse(), () => false, T).upcoming.map((x) => x.id)).toEqual(["c", "d", "a", "b"]);
  });

  it("copes with no matches and puts postponed matches last, apart", () => {
    expect(orderMatches([], () => false, T)).toEqual({
      live: [],
      upcoming: [],
      awaiting: [],
      completed: [],
      postponed: [],
    });
    expect(orderMatches([m("p", "pre", 0, { postponed: true })], () => true, T).postponed).toHaveLength(1);
  });
});

describe("remaining means kick-off still to come", () => {
  const T = Date.parse("2026-11-21T15:00:00Z");
  const row = (id, date, extra = {}) => ({ id, state: "pre", completed: false, date, ...extra });
  const min = (n) => new Date(T + n * 60e3);
  const sum = (m) => summariseGameweek([m], T);

  it("counts a future fixture as remaining", () => {
    expect(classifyMatch(row("1", min(1)), T)).toBe("upcoming");
    expect(sum(row("1", min(1)))).toMatchObject({ remaining: 1, awaiting: 0 });
  });

  it("does not count a fixture at or past kick-off with a stale 'scheduled' status as remaining", () => {
    for (const offset of [0, -1, -60, -4 * 60, -48 * 60]) {
      expect(classifyMatch(row("1", min(offset)), T)).toBe("awaiting");
      expect(sum(row("1", min(offset)))).toMatchObject({ remaining: 0, awaiting: 1, live: 0, played: 0 });
    }
  });

  it("is deterministic: the same instant gives the same answer whatever the machine's timezone", () => {
    const iso = new Date("2026-11-21T15:30:00Z");
    expect(classifyMatch(row("1", iso), Date.parse("2026-11-21T15:29:59Z"))).toBe("upcoming");
    expect(classifyMatch(row("1", iso), Date.parse("2026-11-21T15:30:00Z"))).toBe("awaiting");
  });

  it("never turns 'awaiting' into live or completed from time or a score alone", () => {
    const scored = row("1", min(-30), { home: { score: 1 }, away: { score: 0 } });
    expect(classifyMatch(scored, T)).toBe("awaiting");
    expect(sum(scored)).toMatchObject({ live: 0, played: 0, goals: 0 });
  });

  it("trusts ESPN for live, completed, postponed and cancelled", () => {
    expect(classifyMatch(row("1", min(-30), { state: "in" }), T)).toBe("live");
    expect(classifyMatch(row("1", min(-300), { state: "post", completed: true }), T)).toBe("completed");
    expect(classifyMatch(row("1", min(-30), { postponed: true, statusDetail: "Postponed" }), T)).toBe("postponed");
    expect(classifyMatch(row("1", min(-30), { postponed: true, statusDetail: "Canceled" }), T)).toBe("cancelled");
  });

  it("calls a fixture with a missing or invalid kick-off unknown, in no summary figure", () => {
    for (const date of [null, undefined, new Date("not a date")]) {
      expect(classifyMatch(row("1", date), T)).toBe("unknown");
      expect(sum(row("1", date))).toMatchObject({ remaining: 0, awaiting: 0, live: 0, played: 0, unknown: 1 });
    }
  });

  it("puts awaiting matches in their own group, pinned first, never in two groups", () => {
    const list = [row("a", min(-5)), row("b", min(-90)), row("c", min(30)), row("d", min(-1), { state: "in" })];
    const g = orderMatches(list, (x) => x.id === "b", T);
    expect(g.awaiting.map((x) => x.id)).toEqual(["b", "a"]);
    expect(g.upcoming.map((x) => x.id)).toEqual(["c"]);
    expect(g.live.map((x) => x.id)).toEqual(["d"]);
    const ids = Object.values(g)
      .flat()
      .map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
