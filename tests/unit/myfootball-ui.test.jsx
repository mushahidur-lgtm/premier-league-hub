import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Home from "../../src/components/Home.jsx";
import { CLUBS } from "../../src/config/clubs.js";
import { clearMemo, resetSourceState } from "../../src/lib/data.js";
import { getFollows, resetFollows, toggleClub, togglePlayer } from "../../src/lib/follows.js";
import { resetPins } from "../../src/lib/pins.js";
import { resetMyClub } from "../../src/lib/storage.js";

const [club] = CLUBS;

/** Every request but the news fails: the dashboard must say what it cannot show, never fill in values. */
beforeEach(() => {
  localStorage.clear();
  resetFollows();
  resetMyClub();
  resetPins();
  clearMemo();
  resetSourceState();
  const item = { id: "1", title: "Headline", link: "https://example.test/1", date: new Date().toISOString() };
  const news = { generatedAt: new Date().toISOString(), outlets: {}, items: [item] };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) =>
      String(url).includes("news.json")
        ? new Response(JSON.stringify(news), { headers: { "content-type": "application/json" } })
        : new Response("{}", { status: 404 }),
    ),
  );
});
afterEach(() => vi.unstubAllGlobals());

const mine = async () => {
  render(<Home myClub={null} mode="mine" />);
  await screen.findByRole("heading", { level: 1, name: "My Football" });
};

describe("home page view", () => {
  it("opens on the league overview for a visitor who has not chosen", () => {
    render(<Home myClub={null} />);
    const nav = screen.getByRole("navigation", { name: "Home page view" });
    expect(within(nav).getByRole("link", { name: "League overview" }).getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("heading", { name: "My Football" })).toBeNull();
    expect(screen.getByText(/Follow clubs and players/)).toBeTruthy();
  });

  it("remembers the view the visitor picks", () => {
    render(<Home myClub={null} />);
    act(() => screen.getByRole("link", { name: "My Football" }).click());
    expect(getFollows().homeMode).toBe("mine");
  });
});

describe("My Football", () => {
  it("guides a visitor who follows nothing, and updates as soon as they follow", async () => {
    await mine();
    expect(screen.getByRole("heading", { name: "Start by following" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Your clubs" })).toBeNull();
    act(() => screen.getByRole("button", { name: `Follow ${club.name}` }).click());
    expect(screen.getByRole("heading", { name: "Your clubs" })).toBeTruthy();
    // The picker stays for this visit, so more clubs can be followed.
    expect(screen.getByRole("heading", { name: "Start by following" })).toBeTruthy();
  });

  it("lists followed players with their saved names and invents nothing when sources fail", async () => {
    togglePlayer({ id: "11", name: "Zed Quill", club: club.slug });
    await mine();
    const list = screen.getByRole("region", { name: "Your players" });
    expect(within(list).getByRole("link", { name: "Zed Quill" }).getAttribute("href")).toBe("#/player/11");
    expect(await within(list).findByText("Availability couldn’t be loaded.")).toBeTruthy();
    expect(list.textContent).toContain("This season’s figures aren’t available.");
    expect(list.textContent).not.toMatch(/\b0\b/);
  });

  it("keeps a followed club that has left the league, says so, and can remove it", async () => {
    localStorage.setItem("plh-follows-v1", JSON.stringify({ version: 1, clubs: ["gone-club"] }));
    await mine();
    expect(screen.getByText(/gone-club is not in the current Premier League/)).toBeTruthy();
    act(() => screen.getByRole("button", { name: "Remove gone-club" }).click());
    expect(getFollows().clubs).toEqual([]);
  });

  it("offers the clubs again once the last follow is removed", async () => {
    toggleClub(club.slug);
    await mine();
    expect(screen.queryByRole("heading", { name: "Start by following" })).toBeNull();
    act(() => {
      toggleClub(club.slug);
    });
    expect(screen.getByRole("heading", { name: "Start by following" })).toBeTruthy();
  });

  it("offers the news filters", async () => {
    toggleClub(club.slug);
    await mine();
    const filters = await screen.findByRole("group", { name: "Filter your news" });
    expect(within(filters).getAllByRole("button")).toHaveLength(8);
    expect(within(filters).getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe("true");
  });
});
