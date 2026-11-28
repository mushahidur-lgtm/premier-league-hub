import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { axeClean, expectNoProblems, noBrokenImages, noOverflow, watch } from "./support.js";
import { RECORDED } from "./mock.js";

const finished = JSON.parse(readFileSync(new URL("./fixtures/scoreboard-finished.json", import.meta.url), "utf8"));
const upcoming = JSON.parse(readFileSync(new URL("./fixtures/scoreboard.json", import.meta.url), "utf8"));

test.beforeEach(async ({ page }) => watch(page));
test.afterEach(async ({ page }, info) => expectNoProblems(page, info));

test("matchday: opens on FPL's gameweek and moves between gameweeks with the address", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Matches" }).click();
  await expect(page).toHaveURL(/#\/matches$/);
  await expect(page.getByRole("heading", { level: 1, name: "Gameweek 11" })).toBeVisible();
  await expect(page).toHaveTitle("Matches · Premier League Hub");
  await expect(page.getByRole("heading", { name: "Coming up" })).toBeVisible();
  await expect(page.getByText(/Kick-off in \d+ days/).first()).toBeAttached();

  await page.getByRole("button", { name: "Previous gameweek" }).click();
  await expect(page).toHaveURL(/#\/matches\?gw=10$/);
  await expect(page.getByRole("heading", { level: 1, name: "Gameweek 10" })).toBeVisible();
  await expect(page).toHaveTitle("Gameweek 10 matches · Premier League Hub");
  await page.getByRole("button", { name: "Next gameweek" }).click();
  await expect(page).toHaveURL(/gw=11$/);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Gameweek 10" })).toBeVisible();
  await page.getByRole("button", { name: "Go to Gameweek 11" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Gameweek 11" })).toBeVisible();

  // A number FPL doesn't list falls back to the gameweek it would open on.
  await page.goto("./#/matches?gw=49");
  await expect(page.getByRole("heading", { level: 1, name: "Gameweek 11" })).toBeVisible();
  await noOverflow(page);
  await axeClean(page);
});

test("matchday: results show scorers, and lead to the match centre and a player", async ({ page }) => {
  await page.goto("./#/matches?gw=10");
  const card = page.getByRole("article", { name: "Arsenal v Hull" });
  await expect(card.getByText("Full time")).toBeVisible();
  const scorer = finished.events
    .find((e) => e.id === RECORDED.eventId)
    .competitions[0].details.find((d) => d.scoringPlay).athletesInvolved[0];
  await expect(card.getByRole("link", { name: scorer.displayName })).toHaveAttribute("href", `#/player/${scorer.id}`);
  await noOverflow(page);
  await noBrokenImages(page);
  await axeClean(page);
  await card.getByRole("link", { name: /^Match centre/ }).click();
  await expect(page).toHaveURL(new RegExp(`#/match/${RECORDED.eventId}$`));
  await expect(page.getByRole("heading", { name: "Commentary", exact: true })).toBeVisible();
});

test("matchday: a live match leads the page, flagged LIVE, with its clock and red card", async ({ page }) => {
  const live = structuredClone(upcoming);
  const event = live.events.find((e) => e.shortName === "FUL @ MNC");
  const comp = event.competitions[0];
  Object.assign(comp.status.type, { state: "in", completed: false });
  comp.status.displayClock = "63'";
  const [home, away] = [
    comp.competitors.find((c) => c.homeAway === "home"),
    comp.competitors.find((c) => c.homeAway === "away"),
  ];
  home.score = "2";
  away.score = "0";
  comp.details = [
    {
      clock: { displayValue: "12'" },
      team: { id: home.team.id },
      scoringPlay: true,
      athletesInvolved: [{ id: "1001", displayName: "Test Scorer" }],
    },
    {
      clock: { displayValue: "40'" },
      team: { id: away.team.id },
      redCard: true,
      athletesInvolved: [{ id: "1002", displayName: "Test Defender" }],
    },
  ];
  let requests = 0;
  // Every day of the gameweek answers with the same round (as the shared mock does), so change them all.
  await page.route(/\/scoreboard\?dates=/, (route) => {
    requests++;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(live) });
  });
  await page.goto("./#/matches");
  await expect(page.getByRole("heading", { name: "Live now" })).toBeVisible();
  const card = page.getByRole("article", { name: "Man City v Fulham" });
  await expect(card.getByText(/^LIVE/)).toBeVisible();
  await expect(card.getByText("63'")).toBeVisible();
  await expect(card.getByRole("link", { name: "Test Scorer" })).toBeVisible();
  await expect(card.getByText("Red card:")).toBeAttached();
  await expect(card.getByRole("link", { name: /^Match centre/ })).toBeVisible();
  // The live match comes before the ones still to be played.
  await expect(page.getByRole("article").first()).toHaveAccessibleName("Man City v Fulham");
  await page.getByRole("button", { name: /^Live/ }).click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await noOverflow(page);
  await axeClean(page);
  // In play: the scoreboard is fetched again within a minute.
  const before = requests;
  await page.clock.runFor(61_000);
  await expect.poll(() => requests).toBeGreaterThan(before);
});

test("table and clubs pages are reachable from the main navigation", async ({ page }) => {
  await page.goto("./");
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: "Table" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Premier League table" })).toBeVisible();
  await expect(page.locator("section[aria-labelledby=table-heading] tbody tr")).toHaveCount(20);
  await expect(nav.getByRole("link", { name: "Table" })).toHaveAttribute("aria-current", "page");
  await noOverflow(page);
  await axeClean(page);
  await nav.getByRole("link", { name: "Clubs" }).click();
  await expect(page.locator("section[aria-labelledby=clubs-heading] li")).toHaveCount(20);
  await expect(page.locator("section[aria-labelledby=clubs-heading]").getByText(/1st/)).toBeVisible();
  await noOverflow(page);
  await axeClean(page);
});

test("home: the matchday slab and the fixtures share one scoreboard poll", async ({ page }) => {
  const live = structuredClone(upcoming);
  Object.assign(live.events[0].competitions[0].status.type, { state: "in", completed: false });
  const requests = [];
  await page.route(/\/scoreboard\?dates=/, (route) => {
    requests.push(new URL(route.request().url()).searchParams.get("dates"));
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(live) });
  });
  await page.goto("./");
  await expect(page.locator("section[aria-labelledby=fixtures-heading] li").first()).toBeVisible();
  await expect(page.getByText("1 live now.")).toBeVisible();
  const days = new Set(requests).size;
  expect(requests).toHaveLength(days);
  for (let minute = 1; minute <= 3; minute++) {
    await page.clock.runFor(61_000);
    await expect.poll(() => requests.length).toBe(days * (minute + 1));
  }
});
