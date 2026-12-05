import { describe, expect, it } from "vitest";
import { eventsForMatch, liveEvents, matchEvents, MAX_EVENTS, summaryAsEventsMatch } from "../../src/lib/events.js";

const T = Date.parse("2026-11-21T15:00:00Z");
const side = (id, short, score) => ({ id, short, name: `${short} FC`, score });
const ev = (teamId, kind, minute, name, extra = {}) => ({ kind, minute, teamId, name, ...extra });
const live = (id, h, a, details, extra = {}) => ({
  id,
  state: "in",
  postponed: false,
  statusDetail: "60'",
  date: new Date(T - 3600e3),
  home: side("359", "Reds", h),
  away: side("363", "Blues", a),
  details,
  ...extra,
});

describe("events of one match", () => {
  it("lists goals, penalties, own goals and red cards with team, name and minute, and the score after each goal", () => {
    const m = live("1", 2, 1, [
      ev("359", "goal", "10'", "A"),
      ev("363", "penalty", "30'", "B"),
      ev("359", "own-goal", "55'", "C"),
      ev("359", "red", "58'", "D"),
    ]);
    const list = eventsForMatch(m);
    expect(list.map((e) => `${e.minute} ${e.kind} ${e.team}`)).toEqual([
      "58' red Reds",
      "55' own-goal Reds",
      "30' penalty Blues",
      "10' goal Reds",
    ]);
    expect(list.find((e) => e.kind === "own-goal")?.score).toEqual({ home: 2, away: 1 });
    expect(list.find((e) => e.kind === "goal")?.score).toEqual({ home: 1, away: 0 });
    expect(list.find((e) => e.kind === "red")?.score).toBeNull();
  });

  it("gives no score context when the listed goals do not add up to the score", () => {
    const list = eventsForMatch(live("1", 1, 0, [ev("359", "goal", "10'", "A"), ev("359", "goal", "12'", "B")]));
    expect(list.every((e) => e.score === null)).toBe(true);
  });

  it("shows a live score that is ahead of the listed goals as its own kind of row, with no scorer or minute", () => {
    const list = eventsForMatch(live("1", 2, 0, [ev("359", "goal", "10'", "A")]));
    expect(list[0]).toMatchObject({ kind: "score", team: "Reds", name: null, minute: null });
    expect(list[1]).toMatchObject({ kind: "goal", name: "A" });
    // A finished match has no such row.
    expect(
      eventsForMatch(live("1", 2, 0, [], { state: "post", completed: true })).some((e) => e.kind === "score"),
    ).toBe(false);
  });

  it("keeps a goal whose scorer or minute is missing, without inventing either", () => {
    const [e] = eventsForMatch(live("1", 1, 0, [ev("359", "goal", "", null)]));
    expect(e).toMatchObject({ kind: "goal", name: null, minute: null, team: "Reds" });
    expect(e.score).toBeNull();
  });

  it("carries VAR in ESPN's words and never ties it to a player", () => {
    const [e] = eventsForMatch(
      live("1", 0, 0, [ev("359", "var", "40'", "Somebody", { text: "VAR Decision: Goal Cancelled" })]),
    );
    expect(e).toMatchObject({ kind: "var", name: null, text: "VAR Decision: Goal Cancelled" });
  });

  it("an overturned goal that ESPN drops disappears; one it keeps while the score falls is not scored twice", () => {
    expect(eventsForMatch(live("1", 0, 0, [])).filter((e) => e.kind === "goal")).toEqual([]);
    const kept = eventsForMatch(live("1", 0, 0, [ev("359", "goal", "10'", "A")]));
    expect(kept).toHaveLength(1);
    expect(kept[0].score).toBeNull(); // 1 goal listed, score 0: no context claimed
  });

  it("ignores other kinds and malformed details", () => {
    const list = eventsForMatch(live("1", 0, 0, [null, 5, { kind: "yellow", teamId: "359" }, { kind: "goal" }]));
    expect(list.filter((e) => e.kind !== "goal").length).toBe(0);
    expect(matchEvents({})).toEqual([]);
    expect(matchEvents(null)).toEqual([]);
  });
});

describe("events across matches", () => {
  it("merges live matches, newest match minute first, ties by later kick-off", () => {
    const a = live("a", 1, 0, [ev("359", "goal", "12'", "A")]);
    const b = live("b", 0, 1, [ev("363", "goal", "40'", "B"), ev("363", "red", "12'", "C")], {
      date: new Date(T - 600e3),
    });
    const { events, live: n } = liveEvents([a, b], T);
    expect(n).toBe(2);
    expect(events.map((e) => `${e.matchId}:${e.minute}`)).toEqual(["b:40'", "b:12'", "a:12'"]);
  });

  it("is the same list from the same data, however ESPN orders it, and unchanged by repeated polls", () => {
    const a = live("a", 2, 0, [ev("359", "goal", "5'", "A"), ev("359", "goal", "9'", "B")]);
    const first = liveEvents([a], T).events.map((e) => e.key);
    const reordered = live("a", 2, 0, [ev("359", "goal", "9'", "B"), ev("359", "goal", "5'", "A")]);
    expect(
      liveEvents([reordered], T)
        .events.map((e) => e.key)
        .sort(),
    ).toEqual([...first].sort());
    expect(liveEvents([a], T + 60e3).events.map((e) => e.key)).toEqual(first);
    expect(new Set(first).size).toBe(first.length);
  });

  it("keeps two identical-looking goals apart, and a corrected minute replaces the event, not adds one", () => {
    const twice = liveEvents([live("a", 2, 0, [ev("359", "goal", "5'", "A"), ev("359", "goal", "5'", "A")])], T).events;
    expect(new Set(twice.map((e) => e.key)).size).toBe(2);
    const corrected = liveEvents([live("a", 1, 0, [ev("359", "goal", "6'", "A")])], T).events;
    expect(corrected).toHaveLength(1);
    expect(corrected[0].minute).toBe("6'");
  });

  it("uses ESPN's event id when there is one, so a corrected minute keeps the same key", () => {
    const one = eventsForMatch(live("a", 1, 0, [ev("359", "goal", "5'", "A", { id: "77" })]))[0];
    const two = eventsForMatch(live("a", 1, 0, [ev("359", "goal", "6'", "A", { id: "77" })]))[0];
    expect(one.key).toBe(two.key);
  });

  it("includes a match that has just finished, but not an old one, a postponed one, an FPL row or a duplicate", () => {
    const goals = [ev("359", "goal", "5'", "A")];
    const justDone = live("done", 1, 0, goals, { state: "post", completed: true, date: new Date(T - 2 * 3600e3) });
    const old = live("old", 1, 0, goals, { state: "post", completed: true, date: new Date(T - 20 * 3600e3) });
    const postponed = live("pp", 1, 0, goals, { state: "pre", postponed: true });
    const fpl = live("fpl", 1, 0, goals, { source: "fpl" });
    const ids = liveEvents(
      [justDone, old, postponed, fpl, live("x", 1, 0, goals), live("x", 1, 0, goals)],
      T,
    ).events.map((e) => e.matchId);
    expect(ids.sort()).toEqual(["done", "x"]);
  });

  it("cuts to the limit and says how many there were; handles no matches", () => {
    const many = live(
      "m",
      30,
      0,
      Array.from({ length: 30 }, (_, i) => ev("359", "goal", `${i + 1}'`, `P${i}`)),
    );
    const r = liveEvents([many], T);
    expect(r.events).toHaveLength(MAX_EVENTS);
    expect(r.total).toBe(30);
    expect(r.events[0].minute).toBe("30'");
    expect(liveEvents([], T)).toEqual({ events: [], total: 0, live: 0 });
    expect(liveEvents(undefined, T).total).toBe(0);
  });

  it("many simultaneous live matches stay in a stable order", () => {
    const ms = Array.from({ length: 8 }, (_, i) => live(`m${i}`, 1, 0, [ev("359", "goal", "20'", `P${i}`)]));
    const a = liveEvents(ms, T).events.map((e) => e.key);
    expect(liveEvents([...ms].reverse(), T).events.map((e) => e.key)).toEqual(a);
  });
});

describe("match centre key events", () => {
  it("turns a summary into events with ESPN's ids and VAR text", () => {
    const m = summaryAsEventsMatch({
      match: live("1", 1, 0, []),
      events: [
        { id: "9", kind: "goal", minute: "5'", teamId: "359", primary: "A" },
        { id: "10", kind: "yellow", minute: "6'", teamId: "359", primary: "B" },
        { id: "11", kind: "var", minute: "7'", teamId: "363", primary: null, text: "VAR: no goal" },
      ],
    });
    const list = eventsForMatch(m);
    expect(list.map((e) => e.kind)).toEqual(["var", "goal"]);
    expect(list[1].key).toContain("id:9");
    expect(summaryAsEventsMatch({ match: null })).toBeNull();
  });
});

describe("ordering across matches: real timestamps when every event has one, match minutes otherwise", () => {
  const withAt = (ms) => ({ at: ms });
  const A = Date.parse("2026-11-21T14:10:00Z");

  it("sorts by ESPN's time, not by match minute, when all events have one", () => {
    // 75' in a match that kicked off early happened before 10' in a later match.
    const early = live("1", 1, 0, [ev("359", "goal", "75'", "Early", withAt(A))], { date: new Date(T - 5400e3) });
    const late = live("2", 0, 1, [ev("363", "goal", "10'", "Late", withAt(A + 600e3))]);
    expect(liveEvents([early, late], T).events.map((e) => e.name)).toEqual(["Late", "Early"]);
    expect(liveEvents([late, early], T).events.map((e) => e.name)).toEqual(["Late", "Early"]);
  });

  it("falls back to match minutes for the whole list when any event lacks a time, and never throws", () => {
    const a = live("1", 1, 0, [ev("359", "goal", "75'", "Seventy-five", withAt(A))]);
    const b = live("2", 0, 1, [ev("363", "goal", "10'", "Ten")]);
    expect(liveEvents([a, b], T).events.map((e) => e.name)).toEqual(["Seventy-five", "Ten"]);
    const bad = live("3", 1, 0, [ev("359", "goal", "5'", "Bad", { at: "x" })]);
    expect(() => liveEvents([bad], T)).not.toThrow();
    expect(liveEvents([bad], T).events[0].at).toBeNull();
  });

  it("orders events with identical times the same way every time (minute, then key)", () => {
    const m = live("1", 2, 0, [
      ev("359", "goal", "20'", "Second", withAt(A)),
      ev("359", "goal", "10'", "First", withAt(A)),
    ]);
    const once = eventsForMatch(m).map((e) => e.name);
    expect(once).toEqual(["Second", "First"]);
    const reversed = { ...m, details: [...m.details].reverse() };
    expect(eventsForMatch(reversed).map((e) => e.name)).toEqual(once);
  });

  it("carries the summary's wallclock through to the events", () => {
    const m = summaryAsEventsMatch({
      match: live("1", 1, 0, []),
      events: [{ id: "9", kind: "goal", minute: "5'", teamId: "359", primary: "A", at: A }],
    });
    expect(eventsForMatch(m)[0].at).toBe(A);
  });
});

describe("wallclockMs", () => {
  it("reads ESPN's ISO time and refuses anything else", async () => {
    const { wallclockMs } = await import("../../src/lib/parsers.js");
    expect(wallclockMs("2026-11-07T16:32:09Z")).toBe(Date.parse("2026-11-07T16:32:09Z"));
    for (const v of [undefined, null, "", "soon", 12345, {}]) expect(wallclockMs(v)).toBeNull();
  });
});
