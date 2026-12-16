import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SearchPage from "../../src/components/SearchPage.jsx";
import { CLUBS } from "../../src/config/clubs.js";
import { clearMemo, resetSourceState } from "../../src/lib/data.js";
import { resetFollows } from "../../src/lib/follows.js";

const [club] = CLUBS;
const recorded = (name) => readFileSync(`tests/e2e/fixtures/${name}`, "utf8");

beforeEach(() => {
  localStorage.clear();
  resetFollows();
  clearMemo();
  resetSourceState();
  window.history.replaceState(null, "", "#/search");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) => {
      const file = /(news|league)\.json/.exec(String(url));
      return file
        ? new Response(recorded(file[0]), { headers: { "content-type": "application/json" } })
        : new Response("{}", { status: 404 });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const open = async (props = {}) => {
  render(<SearchPage query={club.name} {...props} />);
  await screen.findByRole("heading", { name: "Fixtures" });
};
const filters = () => screen.getByRole("group", { name: "Show" });

describe("search filters", () => {
  it("shows every kind of result, then only the chosen one, and keeps it in the address", async () => {
    await open();
    expect(screen.getByRole("heading", { name: "Clubs" })).toBeTruthy();
    act(() =>
      within(filters())
        .getByRole("button", { name: /^Fixtures/ })
        .click(),
    );
    expect(screen.queryByRole("heading", { name: "Clubs" })).toBeNull();
    expect(
      within(filters())
        .getByRole("button", { name: /^Fixtures/ })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(window.location.hash).toBe(`#/search?q=${encodeURIComponent(club.name)}&type=fixtures`);
  });

  it("opens on the type from the address, and links each fixture to its gameweek", async () => {
    await open({ type: "fixtures" });
    expect(screen.queryByRole("heading", { name: "Clubs" })).toBeNull();
    const list = screen.getByRole("region", { name: "Fixtures" });
    const links = within(list).getAllByRole("link");
    expect(links.length).toBeGreaterThan(10);
    expect(links[0].getAttribute("href")).toMatch(/^#\/matches\?gw=\d+$/);
  });
});

describe("a fixture the pipeline saw in play", () => {
  it("shows no score, which could be hours old, and says the result isn't confirmed", async () => {
    const data = JSON.parse(recorded("league.json"));
    const f = data.fixtures.find((x) => x.home === club.slug && !x.finished);
    Object.assign(f, { started: true, finished: false, homeScore: 7, awayScore: 0 });
    const usual = globalThis.fetch;
    vi.stubGlobal("fetch", async (url) =>
      String(url).includes("league.json")
        ? new Response(JSON.stringify(data), { headers: { "content-type": "application/json" } })
        : usual(url),
    );
    await open({ type: "fixtures" });
    const list = screen.getByRole("region", { name: "Fixtures" });
    expect(list.textContent).not.toContain("7–0");
    expect(list.textContent).toContain("Result not confirmed");
  });
});

describe("moving through results with the arrow keys", () => {
  it("goes from the box to the first result, on to the next, and back", async () => {
    await open();
    const box = screen.getByRole("searchbox");
    box.focus();
    fireEvent.keyDown(box, { key: "ArrowDown" });
    const first = document.activeElement;
    expect(first.getAttribute("href")).toBe(`#/club/${club.slug}`);
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(document.activeElement).not.toBe(first);
    expect(document.activeElement.tagName).toBe("A");
    fireEvent.keyDown(document.activeElement, { key: "ArrowUp" });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: "ArrowUp" });
    expect(document.activeElement).toBe(box);
  });
});
