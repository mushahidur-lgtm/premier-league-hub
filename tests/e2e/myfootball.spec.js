// Following clubs and players, the My Football home view and the search filters, end to end.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { axeClean, expectNoProblems, noBrokenImages, noOverflow, watch } from "./support.js";
import { RECORDED } from "./mock.js";
import { CLUBS, clubBySlug } from "../../src/config/clubs.js";
import { seedFollows } from "./seed-follows.js";

const club = clubBySlug(RECORDED.club);
const others = CLUBS.filter((c) => c.slug !== club.slug).slice(0, 4);
const squad = JSON.parse(readFileSync(new URL("./fixtures/roster.json", import.meta.url), "utf8")).athletes;

test.beforeEach(async ({ page }) => watch(page));
test.afterEach(async ({ page }, info) => expectNoProblems(page, info));

const view = (page) => page.getByRole("navigation", { name: "Home page view" });
const region = (page, name) => page.getByRole("region", { name, exact: true });
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("plh-follows-v1")));

test("the league overview stays the default until the visitor chooses My Football", async ({ page }) => {
  await page.goto("./");
  await expect(view(page).getByRole("link", { name: "League overview" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("section[aria-labelledby=table-heading] tbody tr")).toHaveCount(20);
  const mine = view(page).getByRole("link", { name: "My Football" });
  await mine.focus();
  await page.keyboard.press("Enter");
  // Switching views keeps the reader's place.
  await expect(mine).toBeFocused();
  await expect(page.getByRole("heading", { level: 1, name: "My Football" })).toBeVisible();
  await expect(page).toHaveTitle(/^My Football/);
  await expect(page).toHaveURL(/#\/\?home=mine$/);
  await page.goto("./");
  await expect(page.getByRole("heading", { level: 1, name: "My Football" })).toBeVisible();
  // A shared link decides the view without changing the choice.
  await page.goto("./#/?home=league");
  await expect(page.locator("section[aria-labelledby=table-heading]")).toBeVisible();
  expect((await stored(page)).homeMode).toBe("mine");
});

test("five clubs and ten players can be followed and are still there after a reload", async ({ page }) => {
  await page.goto("./#/?home=mine");
  const start = region(page, "Start by following");
  for (const c of [club, ...others]) {
    const button = start.getByRole("button", { name: `Follow ${c.name}` });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
  }
  await page.goto(`./#/club/${RECORDED.club}`);
  const list = region(page, "Squad");
  for (const p of squad.slice(0, 10)) await list.getByRole("button", { name: `Follow ${p.displayName}` }).click();
  await page.reload();
  const saved = await stored(page);
  expect(saved.clubs).toHaveLength(5);
  expect(saved.players).toHaveLength(10);
  await page.goto("./#/?home=mine");
  await expect(region(page, "Your clubs").locator("h3")).toHaveCount(5);
  await expect(region(page, "Your players").locator("h3")).toHaveCount(10);
  await expect(page.getByText("Following 5 clubs and 10 players")).toBeVisible();
  await expect(region(page, "Start by following")).toHaveCount(0);
});

test("the dashboard shows matches, standings, players and explained news", async ({ page }) => {
  await seedFollows(page);
  await page.goto("./#/?home=mine");
  await expect(region(page, "Your matches").locator("li").first()).toBeVisible();
  const clubs = region(page, "Your clubs");
  await expect(clubs.getByRole("heading", { name: club.shortName })).toBeVisible();
  await expect(clubs.getByText("Points").first()).toBeVisible();
  await expect(clubs.getByRole("heading", { name: "Next match" }).first()).toBeVisible();
  await expect(clubs.getByRole("heading", { name: "Latest result" }).first()).toBeVisible();

  const players = region(page, "Your players");
  await expect(players.getByRole("link", { name: squad[1].displayName })).toBeVisible();
  await expect(players.getByText("Appearances").first()).toBeVisible();
  await expect(players.getByText(/ESPN lists no injury|ESPN:|Reported/).first()).toBeVisible();

  const news = region(page, "Your news");
  await expect(news.locator("li").first()).toContainText(/Followed (club|player):|Your club:/);
  await news.getByRole("button", { name: "Transfers" }).click();
  await expect(news.getByRole("button", { name: "Transfers" })).toHaveAttribute("aria-pressed", "true");
  await news.getByRole("button", { name: "League-wide" }).click();
  await expect(region(page, "Around the league")).toHaveCount(0);
  await news.getByRole("button", { name: "All" }).click();
  await expect(region(page, "Around the league")).toBeVisible();
  // No story is listed both as yours and as a league headline.
  const hrefs = await page
    .locator("section[aria-labelledby$=news-heading] li > a")
    .evaluateAll((l) => l.map((a) => a.href));
  expect(new Set(hrefs).size).toBe(hrefs.length);

  await page.waitForLoadState("networkidle");
  await noBrokenImages(page);
  await noOverflow(page);
  await axeClean(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await axeClean(page);
});

test("unfollowing updates at once, in this tab and in another", async ({ page, context }) => {
  await seedFollows(page);
  await page.goto("./#/?home=mine");
  const players = region(page, "Your players");
  await expect(players.locator("h3")).toHaveCount(3);
  await players.getByRole("button", { name: `Follow ${squad[1].displayName}` }).click();
  await expect(players.locator("h3")).toHaveCount(2);

  const second = await context.newPage();
  await watch(second);
  await second.goto(`./#/player/${RECORDED.playerId}`); // the one recorded profile
  const follow = second.getByRole("button", { name: /^Follow / });
  await follow.click();
  await expect(follow).toHaveAttribute("aria-pressed", "true");
  await expect(players.locator("h3")).toHaveCount(3);
});

test("search: type filters, fixtures, follow from a result and arrow keys", async ({ page }) => {
  await page.goto("./#/search");
  const box = page.getByRole("searchbox");
  await box.fill(club.shortName);
  const fixtures = region(page, "Fixtures");
  await expect(fixtures.getByRole("link").first()).toHaveAttribute("href", /#\/matches\?gw=\d+/);
  await box.focus();
  await page.keyboard.press("ArrowDown");
  await expect(region(page, "Clubs").getByRole("link", { name: club.name, exact: true })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(box).toBeFocused();

  const show = page.getByRole("group", { name: "Show" });
  await show.getByRole("button", { name: /^Fixtures/ }).click();
  await expect(page).toHaveURL(/type=fixtures/);
  await expect(region(page, "Clubs")).toHaveCount(0);
  await show.getByRole("button", { name: /^Clubs/ }).click();
  await region(page, "Clubs")
    .getByRole("button", { name: `Follow ${club.name}` })
    .click();
  expect((await stored(page)).clubs).toEqual([club.slug]);
  await noOverflow(page);
  await axeClean(page);
  await page.reload();
  await expect(show.getByRole("button", { name: /^Clubs/ })).toHaveAttribute("aria-pressed", "true");
});

test("My Football fits from 375 to 1440 px", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "widths are set here");
  await seedFollows(page);
  for (const width of [375, 390, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("./#/?home=mine");
    await expect(region(page, "Your players").locator("h3")).toHaveCount(3);
    await page.waitForLoadState("networkidle");
    await noOverflow(page);
  }
});

test("when the providers fail, the dashboard says so instead of showing empty or zero values", async ({
  page,
}, info) => {
  info.annotations.push({ type: "expects-console-errors" });
  await page.unrouteAll();
  await watch(page);
  await page.route(/espn\.com|\/data\//, (route) => route.fulfill({ status: 500, body: "{}" }));
  await seedFollows(page);
  await page.goto("./#/?home=mine");
  await expect(region(page, "Your matches").getByRole("alert")).toBeVisible();
  await expect(region(page, "Your news").getByRole("alert")).toBeVisible();
  await expect(region(page, "Your players").getByText("This season’s figures aren’t available.").first()).toBeVisible();
  await expect(region(page, "Your players").getByText("Availability couldn’t be loaded.").first()).toBeVisible();
});
