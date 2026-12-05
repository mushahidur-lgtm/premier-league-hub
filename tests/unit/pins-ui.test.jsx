import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { MatchCard } from "../../src/components/MatchCard.jsx";
import { PinButton, PinnedBar, usePins } from "../../src/components/Pins.jsx";
import { addPin, getPins, MAX_PINS, PINS_KEY, resetPins } from "../../src/lib/pins.js";
import { isPinned } from "../../src/lib/pins.js";

const NOW = Date.now();
const match = (extra = {}) => ({
  id: "401",
  fplId: 7,
  state: "pre",
  postponed: false,
  date: new Date(NOW + 86400e3),
  venue: "Ground",
  home: { id: "359", short: "Reds", name: "Reds FC", logo: null, score: null },
  away: { id: "363", short: "Blues", name: "Blues FC", logo: null, score: null },
  details: [],
  ...extra,
});

function Connected({ m, gw = 3 }) {
  const pins = usePins();
  return <PinButton match={m} gw={gw} pinned={isPinned(pins, m)} labelled />;
}

beforeEach(() => {
  localStorage.clear();
  resetPins();
  window.location.hash = "#/matches";
});

describe("pin button", () => {
  it("is a toggle with a stable name; pressing it pins, then unpins, and the state is also in words", () => {
    render(<Connected m={match()} />);
    const button = screen.getByRole("button", { name: "Pin Reds v Blues" });
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(button.textContent).toContain("Pin this match");
    act(() => button.click());
    expect(screen.getByRole("button", { name: "Pin Reds v Blues" }).getAttribute("aria-pressed")).toBe("true");
    expect(button.textContent).toContain("Pinned");
    expect(JSON.parse(localStorage.getItem(PINS_KEY)).pins).toHaveLength(1);
    act(() => button.click());
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(getPins()).toEqual([]);
  });

  it("is at least 44 px and a plain button (it cannot submit or navigate)", () => {
    render(<Connected m={match()} />);
    const button = screen.getByRole("button", { name: /Pin Reds/ });
    expect(button.className).toContain("min-h-11");
    expect(button.getAttribute("type")).toBe("button");
  });
});

describe("pin on a match card", () => {
  it("pinning does not navigate, and a pinned card says so", () => {
    const m = match();
    const { rerender } = render(<MatchCard m={m} now={NOW} gw={3} pinnable pinned={false} />);
    act(() => screen.getByRole("button", { name: "Pin Reds v Blues" }).click());
    expect(window.location.hash).toBe("#/matches");
    expect(getPins()).toHaveLength(1);
    rerender(<MatchCard m={m} now={NOW} gw={3} pinnable pinned />);
    expect(screen.getByRole("article", { name: "Reds v Blues" }).getAttribute("data-pinned")).toBe("true");
    expect(screen.getByRole("button", { name: "Pin Reds v Blues" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("has no pin button unless it is pinnable", () => {
    render(<MatchCard m={match()} now={NOW} />);
    expect(screen.queryByRole("button", { name: /^Pin/ })).toBeNull();
  });
});

describe("pinned bar", () => {
  it("explains pinning when nothing is pinned", () => {
    render(<PinnedBar matches={[match()]} />);
    expect(screen.getByRole("heading", { name: "Pinned matches" })).toBeTruthy();
    expect(screen.getByText(/Use the pin button on a match/)).toBeTruthy();
  });

  it("counts pins on this page and lists the others, with a way to unpin them", () => {
    let pins = addPin([], match(), { gw: 3, now: NOW });
    pins = addPin(pins, match({ id: "500", fplId: 50, date: new Date(NOW + 5 * 86400e3) }), { gw: 4, now: NOW });
    localStorage.setItem(PINS_KEY, JSON.stringify({ version: 1, pins }));
    resetPins();
    render(<PinnedBar matches={[match()]} />);
    expect(screen.getByText(/1 pinned match is listed first/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Gameweek 4" }).getAttribute("href")).toBe("#/matches?gw=4");
    expect(screen.getByRole("link", { name: "Match centre" }).getAttribute("href")).toBe("#/match/500");
    act(() => screen.getByRole("button", { name: /^Unpin/ }).click());
    expect(getPins()).toHaveLength(1);
    expect(screen.queryByRole("link", { name: "Gameweek 4" })).toBeNull();
  });

  it("says so when the most pins allowed are in use, and not before", () => {
    const many = (n) =>
      Array.from({ length: n }, (_, i) => ({
        id: String(1000 + i),
        fplId: null,
        home: "A",
        away: "B",
        gw: null,
        kickoff: null,
        pinnedAt: i,
        ended: null,
      }));
    localStorage.setItem(PINS_KEY, JSON.stringify({ version: 1, pins: many(MAX_PINS - 1) }));
    resetPins();
    const { unmount } = render(<PinnedBar matches={[]} />);
    expect(screen.queryByText(/most matches allowed/)).toBeNull();
    unmount();
    localStorage.setItem(PINS_KEY, JSON.stringify({ version: 1, pins: many(MAX_PINS) }));
    resetPins();
    render(<PinnedBar matches={[]} />);
    expect(screen.getByText(/most matches allowed \(50\)\. Pinning another removes the oldest pin/)).toBeTruthy();
  });
});
