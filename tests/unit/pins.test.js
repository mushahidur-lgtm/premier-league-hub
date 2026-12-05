import { beforeEach, describe, expect, it } from "vitest";
import {
  addPin,
  EXPIRY_MS,
  getPins,
  isPinned,
  MAX_PINS,
  parsePins,
  PINS_KEY,
  PINS_VERSION,
  pinMatches,
  removePin,
  resetPins,
  splitPins,
  syncPins,
  syncStoredPins,
  togglePin,
} from "../../src/lib/pins.js";

const NOW = Date.parse("2026-11-21T15:00:00Z");
const DAY = 86400e3;
const match = (extra = {}) => ({
  id: "401",
  fplId: 7,
  state: "pre",
  postponed: false,
  date: new Date(NOW + 3600e3),
  home: { short: "Reds" },
  away: { short: "Blues" },
  ...extra,
});
const done = (extra = {}) => match({ state: "post", completed: true, date: new Date(NOW - 3 * 3600e3), ...extra });

beforeEach(() => {
  localStorage.clear();
  resetPins();
});

describe("saved pins", () => {
  it("reads a valid store, and ignores anything else without throwing", () => {
    const good = {
      version: PINS_VERSION,
      pins: [{ id: "1", fplId: null, home: "A", away: "B", gw: 3, kickoff: 5, pinnedAt: 1, ended: null }],
    };
    expect(parsePins(good)).toHaveLength(1);
    for (const bad of [
      null,
      undefined,
      "x",
      5,
      [],
      {},
      { version: 2, pins: [] },
      { version: 1 },
      { version: 1, pins: "no" },
    ]) {
      expect(parsePins(bad)).toEqual([]);
    }
  });

  it("drops invalid entries and duplicates, and bounds the list", () => {
    const pin = (id) => ({ id, fplId: null, home: "A", away: "B", gw: null, kickoff: null, pinnedAt: 1, ended: null });
    const out = parsePins({
      version: 1,
      pins: [
        pin("1"),
        pin("1"),
        null,
        7,
        { id: 5 },
        { id: "2", home: 1, away: "B" },
        { ...pin("3"), ended: { status: "nonsense", at: 1 } },
      ],
    });
    expect(out.map((p) => p.id)).toEqual(["1", "3"]);
    expect(out[1].ended).toBeNull();
    const many = Array.from({ length: MAX_PINS + 10 }, (_, i) => pin(String(i)));
    expect(parsePins({ version: 1, pins: many })).toHaveLength(MAX_PINS);
  });

  it("invalid JSON in storage gives no pins", () => {
    localStorage.setItem(PINS_KEY, "{not json");
    expect(getPins()).toEqual([]);
    localStorage.setItem(PINS_KEY, JSON.stringify({ version: 1, pins: [{ junk: true }] }));
    resetPins();
    expect(getPins()).toEqual([]);
  });
});

describe("pinning", () => {
  it("pins and unpins by provider id, and survives a reload from storage", () => {
    togglePin(match(), 12);
    expect(getPins()).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(PINS_KEY))).toMatchObject({
      version: 1,
      pins: [{ id: "401", fplId: 7, gw: 12, home: "Reds", away: "Blues" }],
    });
    resetPins(); // a new page load
    expect(isPinned(getPins(), match())).toBe(true);
    togglePin(match());
    expect(getPins()).toEqual([]);
  });

  it("matches by either id, so a fixture pinned from FPL's list is found once ESPN lists it, and the reverse", () => {
    const fromFpl = addPin([], match({ id: null }), { now: NOW });
    expect(pinMatches(fromFpl[0], match({ fplId: 7 }))).toBe(true);
    const fromCentre = addPin([], match({ fplId: undefined }), { now: NOW });
    expect(pinMatches(fromCentre[0], match({ fplId: 99 }))).toBe(true);
    expect(pinMatches(fromCentre[0], match({ id: "other", fplId: 99 }))).toBe(false);
    expect(pinMatches(fromCentre[0], null)).toBe(false);
  });

  it("never pins something with no provider id, pins twice, or lets the list grow past the cap", () => {
    expect(addPin([], match({ id: null, fplId: undefined }))).toEqual([]);
    const once = addPin([], match(), { now: NOW });
    expect(addPin(once, match(), { now: NOW })).toBe(once);
    let pins = [];
    for (let i = 0; i < MAX_PINS + 5; i++) pins = addPin(pins, match({ id: String(i), fplId: i }), { now: NOW });
    expect(pins).toHaveLength(MAX_PINS);
    expect(pins[0].id).toBe("5"); // the oldest went
  });

  it("removePin leaves other pins and returns the same list when nothing matched", () => {
    const pins = addPin(addPin([], match(), { now: NOW }), match({ id: "402", fplId: 8 }), { now: NOW });
    expect(removePin(pins, match())).toHaveLength(1);
    expect(removePin(pins, match({ id: "zzz", fplId: 1000 }))).toBe(pins);
  });
});

describe("expiry", () => {
  it("never expires an upcoming match, even when its kick-off date has passed", () => {
    const pins = addPin([], match({ date: new Date(NOW - 30 * DAY) }), { now: NOW });
    // ESPN still says "scheduled" a month later: unknown, not finished. The pin stays.
    expect(syncPins(pins, [match({ date: new Date(NOW - 30 * DAY) })], { now: NOW + 30 * DAY })).toHaveLength(1);
    // A fixture 30 days ahead stays too.
    const far = addPin([], match({ date: new Date(NOW + 30 * DAY) }), { now: NOW });
    expect(syncPins(far, [match({ date: new Date(NOW + 30 * DAY) })], { now: NOW + 20 * DAY })).toHaveLength(1);
  });

  it("keeps a live match pinned", () => {
    const pins = addPin([], match(), { now: NOW });
    const live = match({ state: "in" });
    expect(syncPins(pins, [live], { now: NOW + 10 * DAY })).toHaveLength(1);
  });

  it("expires a completed match seven days after it was first seen completed, not after later visits", () => {
    let pins = addPin([], match(), { now: NOW });
    pins = syncPins(pins, [done()], { now: NOW + 1000 });
    expect(pins[0].ended).toEqual({ status: "completed", at: NOW + 1000 });
    // Visiting again does not reset the stamp.
    const again = syncPins(pins, [done()], { now: NOW + 3 * DAY });
    expect(again[0].ended.at).toBe(NOW + 1000);
    expect(syncPins(again, [done()], { now: NOW + 1000 + EXPIRY_MS - 1 })).toHaveLength(1);
    expect(syncPins(again, [done()], { now: NOW + 1000 + EXPIRY_MS })).toEqual([]);
  });

  it("expires postponed and cancelled matches seven days after that status was first recorded", () => {
    for (const [statusDetail, status] of [
      ["Postponed", "postponed"],
      ["Canceled", "cancelled"],
    ]) {
      const m = match({ postponed: true, statusDetail });
      let pins = addPin([], match(), { now: NOW });
      pins = syncPins(pins, [m], { now: NOW });
      expect(pins[0].ended).toEqual({ status, at: NOW });
      expect(syncPins(pins, [m], { now: NOW + 6 * DAY })).toHaveLength(1);
      expect(syncPins(pins, [m], { now: NOW + 7 * DAY })).toEqual([]);
    }
  });

  it("pinning an already finished match starts its seven days then", () => {
    const pins = addPin([], done(), { now: NOW });
    expect(pins[0].ended).toEqual({ status: "completed", at: NOW });
  });

  it("clears the stamp when a postponed match is upcoming again", () => {
    let pins = addPin([], match(), { now: NOW });
    pins = syncPins(pins, [match({ postponed: true, statusDetail: "Postponed" })], { now: NOW });
    pins = syncPins(pins, [match({ date: new Date(NOW + 5 * DAY) })], { now: NOW + 5 * 3600e3 });
    expect(pins[0].ended).toBeNull();
  });

  it("treats a match past kick-off that ESPN has not updated as still active, not ended", () => {
    let pins = addPin([], done(), { now: NOW });
    expect(pins[0].ended?.status).toBe("completed");
    pins = syncPins(pins, [match({ date: new Date(NOW - 30 * 60e3) })], { now: NOW + 3600e3 });
    expect(pins[0].ended).toBeNull();
    const fresh = addPin([], match({ id: "9", fplId: 9, date: new Date(NOW - 30 * 60e3) }), { now: NOW });
    expect(fresh[0].ended).toBeNull();
  });

  it("leaves a pin whose match is missing from the data alone, and expires it by its own stamp", () => {
    let pins = addPin([], match(), { now: NOW });
    expect(syncPins(pins, [], { now: NOW + 100 * DAY })).toBe(pins);
    pins = syncPins(pins, [done()], { now: NOW });
    expect(syncPins(pins, [], { now: NOW + 2 * DAY })).toBe(pins);
    expect(syncPins(pins, [], { now: NOW + 8 * DAY })).toEqual([]);
  });

  it("learns the other provider id, the gameweek and the kick-off, and returns the same list when nothing changed", () => {
    const pins = addPin([], match({ id: null }), { now: NOW });
    const m = match({ date: new Date(NOW + 7200e3) });
    const next = syncPins(pins, [m], { gw: 14, now: NOW });
    expect(next[0]).toMatchObject({ id: "401", fplId: 7, gw: 14, kickoff: NOW + 7200e3 });
    expect(syncPins(next, [m], { gw: 14, now: NOW })).toBe(next);
  });

  it("the stored sync writes once, and not at all when nothing changed", () => {
    togglePin(match(), 9);
    const before = localStorage.getItem(PINS_KEY);
    syncStoredPins([match()], 9, NOW);
    expect(localStorage.getItem(PINS_KEY)).toBe(before);
    syncStoredPins([done()], 9, NOW);
    expect(JSON.parse(localStorage.getItem(PINS_KEY)).pins[0].ended.status).toBe("completed");
  });
});

describe("splitting pins", () => {
  it("separates pins on screen from the rest, the rest by kick-off", () => {
    let pins = [];
    pins = addPin(pins, match({ id: "1", fplId: 1, date: new Date(NOW + 2 * DAY) }), { now: NOW });
    pins = addPin(pins, match({ id: "2", fplId: 2, date: new Date(NOW + DAY) }), { now: NOW });
    pins = addPin(pins, match({ id: "3", fplId: 3 }), { now: NOW });
    const { here, elsewhere } = splitPins(pins, [match({ id: "3", fplId: 3 })]);
    expect(here).toBe(1);
    expect(elsewhere.map((p) => p.id)).toEqual(["2", "1"]);
  });
});
