import { act, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { EventsList } from "../../src/components/EventsList.jsx";
import { CountsLine, GameweekSummary } from "../../src/components/GameweekSummary.jsx";
import { LiveWall } from "../../src/components/LiveWall.jsx";
import { liveEvents } from "../../src/lib/events.js";
import { summariseGameweek } from "../../src/lib/matchday.js";
import { addPin, PINS_KEY, resetPins } from "../../src/lib/pins.js";

const T = Date.parse("2026-11-21T15:00:00Z");
const side = (id, short, score) => ({ id, short, name: `${short} FC`, logo: null, score });
const live = (id, h, a, details = []) => ({
  id,
  state: "in",
  postponed: false,
  clock: "60'",
  statusDetail: "60'",
  date: new Date(T - 3600e3),
  venue: "Ground",
  home: side("359", `H${id}`, h),
  away: side("363", `A${id}`, a),
  details,
});

beforeEach(() => {
  localStorage.clear();
  resetPins();
});

describe("GameweekSummary", () => {
  const done = (id, h, a) => ({
    id,
    state: "post",
    completed: true,
    home: { score: h },
    away: { score: a },
    date: new Date(T - 3600e3),
  });

  it("shows the seven figures as a labelled list", () => {
    const s = summariseGameweek(
      [done("1", 2, 1), done("2", 1, 1), live("3", 0, 0), { id: "4", state: "pre", date: new Date(T + 1e6) }],
      T,
    );
    render(<GameweekSummary summary={s} />);
    const figure = (label) => screen.getByText(label).parentElement.querySelector("dd").textContent;
    expect(["Played", "Live", "Remaining", "Goals", "Draws", "Home wins", "Away wins"].map(figure)).toEqual([
      "2",
      "1",
      "1",
      "5",
      "1",
      "1",
      "0",
    ]);
  });

  it("says what it leaves out: loading, missing scores, FPL results, postponed matches, live goals", () => {
    const s = summariseGameweek(
      [
        done("1", null, null),
        { ...done("2", 1, 0), source: "fpl", fplId: 2 },
        { id: "3", state: "pre", postponed: true, statusDetail: "Postponed", date: new Date(T) },
        live("4", 2, 0),
      ],
      T,
    );
    render(<GameweekSummary summary={s} scoresStatus="loading" />);
    for (const text of [
      /scores are loading/,
      /1 result from Fantasy Premier League/,
      /1 finished match without a score/,
      /2 goals in live matches/,
      /1 match postponed or cancelled/,
    ]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
  });

  it("with no matches shows zeros, never NaN", () => {
    const { container } = render(<GameweekSummary summary={summariseGameweek([], T)} scoresStatus="error" />);
    expect(container.textContent).not.toMatch(/NaN|undefined/);
    expect(screen.getByText(/ESPN live scores are unavailable/)).toBeTruthy();
  });
});

describe("LiveWall", () => {
  it("renders one card per live match with its links, and nothing when none are live", () => {
    const { container, rerender } = render(<LiveWall matches={[]} now={T} gw={5} pins={[]} />);
    expect(container.textContent).toBe("");
    rerender(<LiveWall matches={[live("1", 1, 0), live("2", 0, 2), live("3", 2, 2)]} now={T} gw={5} pins={[]} />);
    expect(screen.getByRole("heading", { name: /Live now 3/ })).toBeTruthy();
    expect(screen.getAllByRole("article")).toHaveLength(3);
    expect(screen.getAllByRole("link", { name: /^Match centre/ })[0].getAttribute("href")).toBe("#/match/1");
    expect(screen.getAllByText(/^LIVE/)).toHaveLength(3);
  });

  it("marks a pinned match, and copes with a missing crest, score or scorer", () => {
    localStorage.setItem(PINS_KEY, JSON.stringify({ version: 1, pins: addPin([], live("2", 0, 0), { now: T }) }));
    resetPins();
    const pins = JSON.parse(localStorage.getItem(PINS_KEY)).pins;
    const noScore = { ...live("2", null, null), details: [{ kind: "goal", minute: "", teamId: "359", name: null }] };
    render(<LiveWall matches={[live("1", 1, 0), noScore]} now={T} gw={5} pins={pins} />);
    const cards = screen.getAllByRole("article");
    expect(cards.map((c) => c.getAttribute("data-pinned"))).toEqual([null, "true"]);
  });
});

describe("EventsList", () => {
  const events = liveEvents(
    [
      live("1", 1, 0, [{ kind: "goal", minute: "12'", teamId: "359", name: "Saka" }]),
      live("2", 0, 0, [{ kind: "red", minute: "30'", teamId: "363", name: "Back" }]),
    ],
    T,
  );

  it("is collapsed by default, with the state exposed, and opens and closes from the keyboard-capable button", () => {
    render(<EventsList events={events.events} total={events.total} />);
    const button = screen.getByRole("button", { name: /Latest events/ });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById(button.getAttribute("aria-controls")).hidden).toBe(true);
    act(() => button.click());
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(button.getAttribute("aria-controls")).hidden).toBe(false);
    act(() => button.click());
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("lists newest first with type in words, name, minute and a link to the match centre", () => {
    render(<EventsList events={events.events} total={events.total} defaultOpen />);
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain("30'");
    expect(items[0].textContent).toContain("Red card");
    expect(items[0].textContent).toContain("Back");
    expect(items[1].textContent).toMatch(/Goal · Saka · \(1–0\)/);
    expect(within(items[0]).getByRole("link").getAttribute("href")).toBe("#/match/2");
  });

  it("has no match links on the match centre, and says when there is nothing yet", () => {
    const { rerender } = render(<EventsList events={events.events} total={2} showMatch={false} defaultOpen />);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    rerender(<EventsList events={[]} total={0} defaultOpen emptyText="Nothing yet." />);
    expect(screen.getByText("Nothing yet.")).toBeTruthy();
  });

  it("marks a row with no minute or name as such", () => {
    const e = liveEvents([live("1", 1, 0, [{ kind: "goal", minute: "", teamId: "359", name: null }])], T);
    render(<EventsList events={e.events} total={e.total} defaultOpen />);
    expect(screen.getByLabelText("no minute given")).toBeTruthy();
    const pending = liveEvents([live("1", 1, 0, [])], T);
    render(<EventsList events={pending.events} total={pending.total} defaultOpen />);
    expect(screen.getByText(/score changed, scorer not listed yet/)).toBeTruthy();
  });
});

describe("CountsLine (home slab): the same counts as the Match Day summary", () => {
  const pre = (id, minutes) => ({
    id,
    state: "pre",
    completed: false,
    postponed: false,
    date: new Date(T + minutes * 60e3),
    home: side("1", "A", null),
    away: side("2", "B", null),
  });
  const done = (id) => ({
    id,
    state: "post",
    completed: true,
    postponed: false,
    date: new Date(T - 3 * 3600e3),
    home: side("1", "A", 1),
    away: side("2", "B", 0),
  });

  it("counts to play from future kick-offs only and reports awaiting status apart", () => {
    const matches = [done("1"), pre("2", 60), pre("3", 120), pre("4", -30), pre("5", -400)];
    const s = summariseGameweek(matches, T);
    const { container } = render(<CountsLine summary={s} />);
    expect(container.textContent).toBe("1 played, 2 to play, 2 awaiting status");
    // The Match Day summary shows the same Remaining figure.
    const { unmount } = render(<GameweekSummary summary={s} />);
    expect(screen.getByText("Remaining").parentElement.querySelector("dd").textContent).toBe("2");
    unmount();
  });

  it("says nothing about awaiting when none is, and keeps live and the unavailable note", () => {
    const s = summariseGameweek([done("1"), live("2", 0, 0), pre("3", 30)], T);
    const { container } = render(<CountsLine summary={s} scoresUnavailable />);
    expect(container.textContent).toBe("1 live now. 1 played, 1 to play (live scores unavailable)");
    expect(container.textContent).not.toMatch(/awaiting/);
  });
});

describe("EventsList: the score never breaks across lines", () => {
  it("puts the score in a no-wrap span and keeps the row text unchanged", () => {
    const e = liveEvents([live("1", 1, 0, [{ kind: "goal", minute: "12'", teamId: "359", name: "Saka" }])], T);
    render(<EventsList events={e.events} total={e.total} defaultOpen />);
    const item = within(screen.getByRole("list")).getAllByRole("listitem")[0];
    expect(item.textContent).toMatch(/Goal · Saka · \(1–0\)/);
    const score = [...item.querySelectorAll("span")].find((s) => s.textContent === "(1–0)");
    expect(score?.className).toContain("whitespace-nowrap");
  });
});
