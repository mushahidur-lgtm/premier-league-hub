import { readFileSync } from "node:fs";
import { act, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import StatusPage from "../../src/components/StatusPage.jsx";
import { CACHE_KEY, clearMemo, refreshAll, resetSourceState } from "../../src/lib/data.js";

const recorded = JSON.parse(readFileSync("tests/e2e/fixtures/meta.json", "utf8"));
const fresh = () => {
  const at = new Date().toISOString();
  return {
    ...recorded,
    generatedAt: at,
    fpl: { ...recorded.fpl, asOf: at },
    league: { ...recorded.league, asOf: { gameweeks: at, form: at, leaders: at, minutes: at } },
    stats: { ...recorded.stats, asOf: { current: at, previous: at, players: at } },
  };
};
const serve = (body, status = 200) => {
  const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};
const card = (name) => screen.getByRole("heading", { level: 3, name }).closest("li");

beforeEach(() => {
  clearMemo();
  resetSourceState();
});

describe("data status page", () => {
  it("shows each dataset as healthy from one request, and saves nothing", async () => {
    const fetch = serve(fresh());
    render(<StatusPage />);
    await screen.findByText("All of the pipeline’s data is up to date.");
    for (const name of [
      "News headlines",
      "Gameweeks, form and leaders",
      "Fantasy players and prices",
      "Season statistics",
    ])
      expect(within(card(name)).getAllByText("Healthy").length).toBeGreaterThan(0);
    expect(fetch.mock.calls.map(([u]) => String(u))).toEqual([expect.stringMatching(/data\/meta\.json$/)]);
    expect(localStorage.getItem(CACHE_KEY)).toBeNull();
    expect(document.body.textContent).not.toMatch(/https?:/);
  });

  it("says what was carried over, missing and failed, without the report's own words", async () => {
    const meta = fresh();
    meta.status = "degraded";
    meta.problems = ["2 of 57 feeds failed"];
    meta.counts = { ...meta.counts, feedsOk: 55 };
    meta.feeds = [{ url: "https://feeds.example/x.xml", error: "HTTP 503", ok: false }];
    meta.fpl.carriedOver = true;
    meta.league.missing = ["leaders"];
    serve(meta);
    render(<StatusPage />);
    await screen.findByText(/part of the data had trouble/);
    expect(within(card("Fantasy players and prices")).getByText(/Carried over from an earlier update/)).toBeTruthy();
    const league = card("Gameweeks, form and leaders");
    expect(within(league).getByText("Unavailable")).toBeTruthy();
    expect(within(league).getByText("No data from the last update")).toBeTruthy();
    expect(within(card("News headlines")).getByText("55 of 57")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/https?:|HTTP 503|feeds failed/);
  });

  it("shows an error in plain words, then recovers on refresh", async () => {
    serve({ nope: true }, 500);
    render(<StatusPage />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("the update report didn’t load");
    expect(alert.textContent).not.toMatch(/HTTP|500/);
    serve(fresh());
    await act(async () => refreshAll());
    await screen.findByText("All of the pipeline’s data is up to date.");
  });

  it("lists what the browser fetches itself without claiming a status for it", () => {
    serve(fresh());
    render(<StatusPage />);
    const live = screen.getByRole("region", { name: "Fetched by your browser" });
    expect(within(live).getByText("League table")).toBeTruthy();
    expect(live.textContent).not.toMatch(/Healthy/);
  });
});
