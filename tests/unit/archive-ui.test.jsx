import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ArchivePage from "../../src/components/ArchivePage.jsx";
import { CACHE_KEY, clearMemo, resetSourceState } from "../../src/lib/data.js";
import { parseHash } from "../../src/lib/route.js";
import { FIXTURE_SEASONS, fixtureIndex } from "../e2e/archive-fixture.js";

/** Serves the synthetic archive; `index` and `season` can be overridden with a status or body. */
const serve = ({ index, seasons = {} } = {}) => {
  const fetch = vi.fn(async (url) => {
    const u = String(url);
    if (/archive\/index\.json/.test(u)) return index ?? new Response(JSON.stringify(fixtureIndex()));
    const y = /archive\/(\d{4})\.json/.exec(u)?.[1];
    if (y && seasons[y]) return seasons[y];
    if (y && FIXTURE_SEASONS[y]) return new Response(JSON.stringify(FIXTURE_SEASONS[y]()));
    return new Response("{}", { status: 404 });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
};
let current = null;
const show = (hash) => {
  current?.unmount();
  window.location.hash = hash;
  current = render(<ArchivePage route={parseHash(hash)} />);
  return current;
};
const matches = (n) => (_, el) =>
  el?.tagName === "P" && el.textContent === `${n} ${n === 1 ? "match" : "matches"}. Dates are in your time zone.`;

beforeEach(() => {
  current = null;
  clearMemo();
  resetSourceState();
  window.location.hash = "";
});

describe("archive page", () => {
  it("shows the newest season's table as ESPN lists it, with the coverage line, and saves nothing", async () => {
    serve();
    show("#/archive");
    const table = await screen.findByRole("table", { name: /2025-26 Premier League final table/ });
    expect(within(table).getAllByRole("row")).toHaveLength(21);
    expect(screen.getByText(/380 of 380 results · the results add up to ESPN’s table/)).toBeTruthy();
    expect(document.title).toBeDefined();
    expect(localStorage.getItem(CACHE_KEY)).toBeNull();
    expect(screen.getByRole("link", { name: "Table" }).getAttribute("aria-current")).toBe("page");
  });

  it("loads one season file at a time, not all of them", async () => {
    const fetch = serve();
    show("#/archive?season=2009");
    await screen.findByRole("table", { name: /2009-10/ });
    expect(fetch.mock.calls.map(([u]) => String(u).replace(/^.*data\//, ""))).toEqual([
      "archive/index.json",
      "archive/2009.json",
    ]);
  });

  it("explains a season's notes: filled from schedules, a deduction, and ESPN points that do not add up", async () => {
    serve();
    show("#/archive?season=2009");
    await screen.findByRole("table", { name: /2009-10/ });
    expect(screen.getByText(/2 of them from club schedules/)).toBeTruthy();
    expect(screen.getByText(/Points deducted: .* 4\. ESPN’s points already include them/)).toBeTruthy();
    const note = screen.getByRole("note");
    expect(within(note).getByText(/ESPN records no deduction/)).toBeTruthy();
    expect(screen.getByRole("option", { name: "2009-10 (with notes)" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "2025-26" })).toBeTruthy();
  });

  it("lists every season's coverage, and what is left out", async () => {
    serve();
    show("#/archive");
    await screen.findByRole("table", { name: /final table/ });
    const all = screen.getByRole("table", { name: "Coverage of each archived season" });
    expect(within(all).getByText("Not shown: failed a check")).toBeTruthy();
    expect(within(all).getByText("380/380 (2 from schedules)")).toBeTruthy();
    expect(screen.getByText(/Matchweek numbers: ESPN has none/)).toBeTruthy();
    expect(screen.getByText(/Team statistics .* none are shown/)).toBeTruthy();
  });

  it("groups results by month, and narrows to one club and then to one rival", async () => {
    serve();
    show("#/archive?season=2025&view=results");
    await screen.findByText(matches(380));
    show("#/archive?season=2025&view=results&club=9001");
    await screen.findByText(matches(38));
    show("#/archive?season=2025&view=results&club=9001&vs=9002");
    await screen.findByText(matches(2));
  });

  it("puts a filter in the address when it changes", async () => {
    serve();
    show("#/archive?season=2025&view=results");
    const club = await screen.findByLabelText("Club");
    act(() => fireEvent.change(club, { target: { value: "9003" } }));
    expect(window.location.hash).toBe("#/archive?season=2025&view=results&club=9003");
  });

  it("works a club's figures out from its results, and shows its history from the index", async () => {
    serve();
    show("#/archive?season=2025&view=clubs&club=9001");
    await screen.findByText(/Worked out from the results/);
    expect(screen.getByText(/2025-26: finished/)).toBeTruthy();
    expect(screen.getByText("Every season in the archive")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: /2025-26|2009-10|2002-03/ }).length).toBeGreaterThan(2);
  });

  it("shows top scorers with their status, and says why a list is missing", async () => {
    serve();
    show("#/archive?season=2025&view=leaders");
    await screen.findByText(/The top scorer matches a published Golden Boot list/);
    expect(screen.getByRole("heading", { level: 3, name: "Goals" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "Assists" })).toBeTruthy();
    expect(screen.getByText(/latest club/)).toBeTruthy();
    show("#/archive?season=2002&view=leaders");
    await screen.findByText(/Not shown: ESPN’s list did not pass a check/);
    expect(screen.queryByRole("heading", { level: 3, name: "Goals" })).toBeNull();
  });

  it("falls back to the newest season, and says so, when the address names one that is not there", async () => {
    serve();
    show("#/archive?season=1990");
    await screen.findByText("1990 is not in the archive. Showing 2025-26.");
  });

  it("says so, not that nothing happened, when the site has no archive", async () => {
    serve({ index: new Response("{}", { status: 404 }) });
    show("#/archive");
    await screen.findByText("The archive has not been built on this site yet.");
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows an error with a retry when a season file fails, keeping the season picker", async () => {
    serve({ seasons: { 2025: new Response("{}", { status: 500 }) } });
    show("#/archive?season=2025");
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.getByLabelText("Season")).toBeTruthy();
  });
});
