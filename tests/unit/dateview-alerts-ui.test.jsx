import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Alerts from "../../src/components/Alerts.jsx";
import { AlertSettings } from "../../src/components/AlertSettings.jsx";
import DateView from "../../src/components/DateView.jsx";
import { CACHE_KEY, clearMemo, refreshAll, resetSourceState } from "../../src/lib/data.js";
import { resetFollows } from "../../src/lib/follows.js";
import { getPrefs, resetNotify, setPrefs } from "../../src/lib/notify.js";
import { PINS_KEY, resetPins } from "../../src/lib/pins.js";
import { parseHash } from "../../src/lib/route.js";

const T = Date.parse("2026-12-19T16:00:00Z");

const competitor = (homeAway, id, name, score) => ({
  homeAway,
  score: String(score),
  team: { id, displayName: name, shortDisplayName: name },
});
const event = (id, date, state, home, away, { details = [], h = 0, a = 0 } = {}) => ({
  id,
  date,
  competitions: [
    {
      status: { type: { state, completed: state === "post", shortDetail: state === "in" ? "60'" : "FT" } },
      competitors: [competitor("home", home[0], home[1], h), competitor("away", away[0], away[1], a)],
      details,
    },
  ],
});
const ARS = ["359", "Arsenal"];
const CHE = ["363", "Chelsea"];
const LIV = ["364", "Liverpool"];
const EVE = ["368", "Everton"];

let requests;
let events;
function serve() {
  requests = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) => {
      requests.push(String(url));
      if (!/scoreboard/.test(url)) return new Response("{}", { status: 404 });
      return new Response(JSON.stringify({ events }), { status: 200 });
    }),
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T);
  localStorage.clear();
  clearMemo();
  resetSourceState();
  resetPins();
  resetFollows();
  resetNotify();
  window.location.hash = "";
  events = [
    event("1", "2026-12-19T15:00Z", "in", ARS, CHE, { h: 1 }),
    event("2", "2026-12-19T17:30Z", "pre", LIV, EVE),
    event("3", "2026-12-20T14:00Z", "pre", EVE, ARS),
  ];
  serve();
});

const view = (hash = "#/matches?view=date") => render(<DateView route={parseHash(hash)} league={null} />);
const cards = () => screen.queryAllByRole("article").map((a) => a.getAttribute("aria-label"));

describe("date view", () => {
  it("lists today's matches from one month request, live first", async () => {
    view();
    await waitFor(() => expect(cards()).toEqual(["Arsenal v Chelsea", "Liverpool v Everton"]));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Today");
    expect(requests.filter((u) => /dates=202612&limit=100/.test(u))).toHaveLength(1);
    expect(requests.filter((u) => /dates=\d{8}/.test(u)).length).toBeLessThanOrEqual(1);
  });

  it("applies the address's filters and shows the weekend as two days", async () => {
    view("#/matches?view=date&span=weekend&club=arsenal");
    await waitFor(() => expect(cards()).toEqual(["Arsenal v Chelsea", "Everton v Arsenal"]));
    expect(screen.getAllByRole("heading", { level: 2, name: /^(Saturday|Sunday)/ })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /^Upcoming/ }));
    expect(window.location.hash).toBe("#/matches?view=date&span=weekend&show=upcoming&club=arsenal");
  });

  it("keeps the followed and pinned filters apart and says when nothing fits", async () => {
    view("#/matches?view=date&who=pinned");
    expect(await screen.findByText("No matches fit these filters.")).toBeTruthy();
  });

  it("says a day has no matches only when ESPN answered", async () => {
    view("#/matches?view=date&date=2026-12-16");
    expect(await screen.findByText(/No Premier League matches on/)).toBeTruthy();
  });

  it("says it does not know when ESPN fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 500 })),
    );
    view("#/matches?view=date&date=2026-12-16");
    expect(await screen.findByRole("alert", {}, { timeout: 8000 })).toBeTruthy();
    expect(screen.queryByText(/No Premier League matches on/)).toBeNull();
  });

  it("shows a postponed match, which ESPN files as finished, under Postponed", async () => {
    const off = event("9", "2026-12-19T15:00Z", "post", LIV, EVE);
    off.competitions[0].status.type = {
      state: "post",
      completed: false,
      name: "STATUS_POSTPONED",
      shortDetail: "Postponed",
    };
    events = [off];
    view("#/matches?view=date&show=postponed");
    await waitFor(() => expect(cards()).toEqual(["Liverpool v Everton"]));
    expect(screen.getByRole("article").textContent).toContain("Postponed");
  });

  it("does not save a month of matches in the browser", async () => {
    view();
    await waitFor(() => expect(cards()).toHaveLength(2));
    expect(Object.keys(JSON.parse(localStorage.getItem(CACHE_KEY) ?? "{}"))).not.toContain("months:202612");
  });
});

const pinArsenal = () =>
  localStorage.setItem(
    PINS_KEY,
    JSON.stringify({
      version: 1,
      pins: [{ id: "1", fplId: null, home: "Arsenal", away: "Chelsea", kickoff: T - 3600e3, pinnedAt: T }],
    }),
  );
const goalDetail = { clock: { displayValue: "61'" }, team: { id: "359" }, scoringPlay: true };

/** The next poll: new data, later. */
async function poll() {
  vi.setSystemTime(Date.now() + 60e3);
  clearMemo();
  await act(async () => refreshAll());
}

describe("alerts", () => {
  it("tells a goal in a pinned match once, not the page load, and not again after a reload", async () => {
    pinArsenal();
    setPrefs({ on: true });
    events = [event("1", "2026-12-19T15:00Z", "in", ARS, CHE, { h: 0 })];
    const first = render(<Alerts />);
    const boards = () => requests.filter((u) => /scoreboard/.test(u));
    await waitFor(() => expect(boards()).toHaveLength(1));
    expect(screen.queryByRole("region", { name: "New alerts" })).toBeNull();
    events = [event("1", "2026-12-19T15:00Z", "in", ARS, CHE, { h: 1, details: [goalDetail] })];
    await poll();
    const region = await screen.findByRole("region", { name: "New alerts" });
    expect(within(region).getByText("Arsenal 1–0 Chelsea")).toBeTruthy();
    fireEvent.click(within(region).getByRole("button", { name: /^Dismiss alert/ }));
    expect(screen.queryByRole("region", { name: "New alerts" })).toBeNull();
    first.unmount();

    // A second tab that saw the score before the goal and now sees it: already given.
    resetSourceState();
    localStorage.removeItem(CACHE_KEY);
    events = [event("1", "2026-12-19T15:00Z", "in", ARS, CHE, { h: 0 })];
    clearMemo();
    render(<Alerts />);
    await waitFor(() => expect(boards().length).toBeGreaterThan(2));
    events = [event("1", "2026-12-19T15:00Z", "in", ARS, CHE, { h: 1, details: [goalDetail] })];
    await poll();
    expect(screen.queryByRole("region", { name: "New alerts" })).toBeNull();
  });

  it("asks ESPN nothing when nothing followed or pinned is on", async () => {
    setPrefs({ on: true });
    render(<Alerts />);
    await act(async () => {});
    expect(requests.filter((u) => /scoreboard/.test(u))).toEqual([]);
  });
});

describe("alert choices", () => {
  const open = () => {
    render(<AlertSettings />);
    fireEvent.click(screen.getByRole("button", { name: /^Alerts/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Turn on alerts" }));
  };
  const press = () => fireEvent.click(screen.getByRole("button", { name: "Turn on browser notifications" }));
  const stub = (permission, answer = permission, constructor = vi.fn()) => {
    constructor.permission = permission;
    constructor.requestPermission = vi.fn(async () => {
      constructor.permission = answer;
      return answer;
    });
    vi.stubGlobal("Notification", constructor);
    return constructor;
  };

  it("never asks for permission before the button is pressed", () => {
    const N = stub("default", "granted");
    open();
    expect(getPrefs().on).toBe(true);
    expect(N.requestPermission).not.toHaveBeenCalled();
  });

  it("turns browser notifications on when granted", async () => {
    const N = stub("default", "granted");
    open();
    press();
    expect(await screen.findByText("Browser notifications are on.")).toBeTruthy();
    expect(N).toHaveBeenCalledTimes(1);
    expect(getPrefs().browser).toBe(true);
  });

  it.each([
    ["denied", "denied", /has blocked notifications/],
    ["default", "default", /No permission was given/],
  ])("stays off when the answer is %s", async (permission, answer, text) => {
    stub(permission, answer);
    open();
    press();
    expect(await screen.findByText(text)).toBeTruthy();
    expect(getPrefs().browser).toBe(false);
  });

  it("says when the browser has no notifications, or cannot show one from a page", async () => {
    vi.stubGlobal("Notification", undefined);
    open();
    expect(screen.getByText(/cannot show notifications from a web page/)).toBeTruthy();
    press();
    expect(getPrefs().browser).toBe(false);
  });

  it("keeps browser notifications off when the constructor throws", async () => {
    const Throws = function () {
      throw new TypeError("Illegal constructor");
    };
    stub("granted", "granted", Throws);
    open();
    press();
    expect(await screen.findByText(/cannot show notifications from a web page/)).toBeTruthy();
    expect(getPrefs().browser).toBe(false);
  });
});
