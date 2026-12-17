import { beforeEach, describe, expect, it, vi } from "vitest";
import { filterStream, liveEvents, withSummaryExtras } from "../../src/lib/events.js";
import {
  browserPermission,
  claim,
  createAlertTracker,
  DEFAULT_PREFS,
  getPrefs,
  KEEP_MS,
  MAX_SEEN,
  PREFS_KEY,
  resetNotify,
  SEEN_KEY,
  setPrefs,
  showBrowserNotification,
} from "../../src/lib/notify.js";
import { parseEvent } from "../../src/lib/parsers.js";

const T = Date.parse("2026-12-19T16:00:00Z");
const side = (id, short, score) => ({ id, short, name: short, logo: null, score });
const match = (h, a, details = [], extra = {}) => ({
  id: "1",
  state: "in",
  postponed: false,
  statusDetail: "60'",
  date: new Date(T - 3600e3),
  home: side("359", "Home", h),
  away: side("363", "Away", a),
  details,
  bookings: [],
  ...extra,
});
const goal = (minute, name, teamId = "359") => ({ kind: "goal", minute, teamId, name });
const booking = (minute, name, teamId = "363") => ({ kind: "yellow", minute, teamId, name });

beforeEach(() => {
  localStorage.clear();
  resetNotify();
});

describe("yellow cards from the scoreboard", () => {
  const ev = {
    id: "1",
    date: "2026-12-19T15:00Z",
    competitions: [
      {
        status: { type: { state: "in" } },
        competitors: [
          { homeAway: "home", score: "1", team: { id: "359", displayName: "Home" } },
          { homeAway: "away", score: "0", team: { id: "363", displayName: "Away" } },
        ],
        details: [
          { clock: { displayValue: "9'" }, team: { id: "363" }, yellowCard: true, athletesInvolved: [{ id: "8" }] },
          { clock: { displayValue: "12'" }, team: { id: "359" }, scoringPlay: true },
          { clock: { displayValue: "80'" }, team: { id: "363" }, yellowCard: true, redCard: true },
        ],
      },
    ],
  };

  it("are kept apart from goals and red cards, and a second yellow is only a red", () => {
    const m = parseEvent(ev);
    expect(m.details.map((d) => d.kind)).toEqual(["goal", "red"]);
    expect(m.bookings).toMatchObject([{ kind: "yellow", minute: "9'", playerId: "8" }]);
  });

  it("never change goal keys or the score after a goal, and only the stream lists them", () => {
    const plain = match(1, 0, [goal("12'", "A")]);
    const booked = { ...plain, bookings: [booking("9'", "B")] };
    const before = liveEvents([plain], T).events;
    expect(liveEvents([booked], T).events).toEqual(before);
    const all = liveEvents([booked], T, 20, { all: true }).events;
    expect(all.map((e) => e.kind)).toEqual(["goal", "yellow"]);
    expect(all[0]).toMatchObject({ key: before[0].key, score: { home: 1, away: 0 } });
  });
});

describe("the event stream", () => {
  const m = match(1, 0, [goal("12'", "A")], { statusDetail: "HT", bookings: [booking("9'", "B")] });
  const summary = {
    events: [
      { id: "5", kind: "sub", minute: "30'", teamId: "359", primary: "On", secondary: "Off" },
      { id: "6", kind: "goal", minute: "12'", teamId: "359", primary: "A" },
    ],
    timeline: [{ seq: 4, kind: "var", minute: "20'", teamId: null, text: "VAR: check" }],
  };
  const all = () => liveEvents([withSummaryExtras(m, summary)], T, 20, { all: true }).events;

  it("adds substitutions, VAR and half-time, without listing a goal twice", () => {
    expect(all().map((e) => e.kind)).toEqual(["half-time", "sub", "var", "goal", "yellow"]);
    expect(all()[1].name).toBe("On for Off");
  });

  it("says full time only when ESPN does", () => {
    const done = match(2, 1, [], { state: "post", completed: true, statusDetail: "FT" });
    expect(liveEvents([done], T, 20, { all: true }).events.map((e) => e.kind)).toEqual(["full-time"]);
    const unfinished = { ...done, completed: false };
    expect(liveEvents([unfinished], T, 20, { all: true }).events).toEqual([]);
  });

  it("filters by category, club and match", () => {
    const kinds = (f) => filterStream(all(), f).map((e) => e.kind);
    expect(kinds({ category: "cards" })).toEqual(["yellow"]);
    expect(kinds({ category: "goals" })).toEqual(["goal"]);
    expect(kinds({ clubIds: new Set(["999"]) })).toEqual([]);
    expect(kinds({ clubIds: new Set(["363"]), category: "var" })).toEqual(["var"]);
    expect(kinds({ matchId: "2" })).toEqual([]);
    expect(kinds({ matchIds: new Set(["1"]) })).toHaveLength(5);
  });
});

describe("alert detection", () => {
  it("is silent on the first look, then tells a goal, a card and full time once each", () => {
    const t = createAlertTracker();
    expect(t.observe([match(1, 0, [goal("12'", "A")])], { at: T })).toEqual([]);
    const next = match(2, 0, [goal("12'", "A"), goal("61'", "C")], { bookings: [booking("60'", "B")] });
    const alerts = t.observe([next], { at: T + 60e3 });
    expect(alerts.map((a) => a.type)).toEqual(["goal", "yellow"]);
    expect(alerts[0].key).toBe("1|goal|home|2|C");
    expect(t.observe([next], { at: T + 120e3 })).toEqual([]);
    const ft = { ...next, state: "post", completed: true, statusDetail: "FT" };
    expect(t.observe([ft], { at: T + 180e3 }).map((a) => a.type)).toEqual(["fulltime"]);
  });

  it("does not replay after a long gap or when a card's minute is corrected", () => {
    const t = createAlertTracker();
    t.observe([match(0, 0, [], { bookings: [booking("9'", "B")] })], { at: T });
    expect(t.observe([match(0, 0, [], { bookings: [booking("10'", "B")] })], { at: T + 60e3 })).toEqual([]);
    const later = match(0, 0, [], { bookings: [booking("10'", "B"), booking("40'", "D")] });
    expect(t.observe([later], { at: T + 3600e3 })).toEqual([]);
  });
});

describe("given once", () => {
  it("claims a key once across tabs and reloads, and forgets it after 48 hours", () => {
    expect(claim({ key: "1|red" }, T)).toBe(true);
    resetNotify(); // another tab, or a reload: only storage remains
    expect(claim({ key: "1|red" }, T + 1000)).toBe(false);
    expect(claim({ key: "1|red" }, T + KEEP_MS + 1)).toBe(true);
  });

  it("treats a goal with and without its scorer's name as one, but a different scorer as new", () => {
    const base = "1|goal|home|1|";
    expect(claim({ key: `${base}A`, base }, T)).toBe(true);
    expect(claim({ key: base, base }, T)).toBe(false);
    expect(claim({ key: `${base}Z`, base }, T)).toBe(true);
    const away = "1|goal|away|1|";
    expect(claim({ key: away, base: away }, T)).toBe(true);
    expect(claim({ key: `${away}A`, base: away }, T)).toBe(false);
  });

  it("stays bounded, stores only keys and times, and survives bad or refused storage", () => {
    localStorage.setItem(SEEN_KEY, "not json");
    expect(claim({ key: "first" }, T)).toBe(true);
    const full = Object.fromEntries(Array.from({ length: MAX_SEEN + 20 }, (_, i) => [`k${i}`, T + i]));
    localStorage.setItem(SEEN_KEY, JSON.stringify({ version: 1, seen: full }));
    resetNotify();
    claim({ key: "last" }, T + 1000);
    const stored = JSON.parse(localStorage.getItem(SEEN_KEY));
    expect(Object.keys(stored.seen)).toHaveLength(MAX_SEEN);
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(claim({ key: "x" }, T)).toBe(true);
    expect(claim({ key: "x" }, T)).toBe(false);
  });
});

describe("choices", () => {
  it("are off by default, checked field by field, and saved", () => {
    expect(getPrefs()).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS.on).toBe(false);
    localStorage.setItem(PREFS_KEY, JSON.stringify({ version: 1, on: "yes", yellow: true }));
    expect(getPrefs()).toMatchObject({ on: false, yellow: true });
    setPrefs({ on: true });
    resetNotify();
    expect(getPrefs()).toMatchObject({ on: true, yellow: true });
  });
});

describe("browser notifications", () => {
  const alert = { title: "t", body: "b", key: "k" };

  it("says unsupported where there is no Notification", async () => {
    vi.stubGlobal("Notification", undefined);
    expect(browserPermission()).toBe("unsupported");
    expect(await showBrowserNotification(alert)).toBe(false);
  });

  it.each(["denied", "default"])("shows nothing while permission is %s", async (permission) => {
    const Ctor = vi.fn();
    Ctor.permission = permission;
    vi.stubGlobal("Notification", Ctor);
    expect(await showBrowserNotification(alert)).toBe(false);
    expect(Ctor).not.toHaveBeenCalled();
  });

  it("tags each with its key, and copes with a constructor that throws", async () => {
    const Ctor = vi.fn();
    Ctor.permission = "granted";
    vi.stubGlobal("Notification", Ctor);
    expect(await showBrowserNotification(alert)).toBe(true);
    expect(Ctor).toHaveBeenCalledWith("t", { body: "b", tag: "k" });
    const Throws = function () {
      throw new TypeError("Illegal constructor");
    };
    Throws.permission = "granted";
    vi.stubGlobal("Notification", Throws);
    expect(await showBrowserNotification(alert)).toBe(false);
  });
});

describe("browser notifications through the service worker", () => {
  const alert = { title: "Arsenal 1–0 Spurs", body: "Goal", key: "k", matchId: "401" };
  const granted = () => {
    const Ctor = vi.fn();
    Ctor.permission = "granted";
    vi.stubGlobal("Notification", Ctor);
    return Ctor;
  };

  it("uses the registration's showNotification, with the match id for the tap, and not the constructor", async () => {
    const Ctor = granted();
    const showNotification = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => ({ active: {}, showNotification }) } });
    expect(await showBrowserNotification(alert)).toBe(true);
    expect(showNotification).toHaveBeenCalledWith("Arsenal 1–0 Spurs", {
      body: "Goal",
      tag: "k",
      data: { matchId: "401" },
    });
    expect(Ctor).not.toHaveBeenCalled();
  });

  it("works where only the worker can (the constructor throws, as on most phones)", async () => {
    const Throws = function () {
      throw new TypeError("Illegal constructor");
    };
    Throws.permission = "granted";
    vi.stubGlobal("Notification", Throws);
    const showNotification = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => ({ active: {}, showNotification }) } });
    expect(await showBrowserNotification(alert)).toBe(true);
  });

  it("falls back to the constructor when there is no active worker or it refuses", async () => {
    const Ctor = granted();
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => ({ active: null }) } });
    expect(await showBrowserNotification(alert)).toBe(true);
    const refusing = vi.fn().mockRejectedValue(new Error("no"));
    vi.stubGlobal("navigator", {
      serviceWorker: { getRegistration: async () => ({ active: {}, showNotification: refusing }) },
    });
    expect(await showBrowserNotification(alert)).toBe(true);
    expect(Ctor).toHaveBeenCalledTimes(2);
  });
});
