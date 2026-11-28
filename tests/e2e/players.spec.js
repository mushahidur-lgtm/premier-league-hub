import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { axeClean, expectNoProblems, noBrokenImages, noOverflow, watch } from "./support.js";
import { RECORDED } from "./mock.js";

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const athlete = fixture("athlete.json").athlete;
const roster = fixture("roster.json");
const fpl = fixture("fpl.json");
const json = (body) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

test.beforeEach(async ({ page }) => watch(page));
test.afterEach(async ({ page }, info) => expectNoProblems(page, info));

test("player profile: identity, season cards, trends, match log and Fantasy record", async ({ page }) => {
  await page.goto(`./#/player/${RECORDED.playerId}`);
  const hero = page.locator("section[aria-labelledby=player-heading]");
  await expect(hero.getByRole("heading", { level: 1, name: athlete.displayName })).toBeVisible();
  await expect(hero.getByText("Shirt number")).toBeVisible();
  await expect(hero.getByText("No photo from ESPN")).toBeVisible();

  const season = page.locator("section[aria-labelledby=season-heading]");
  for (const label of ["Appearances", "Starts", "Goals", "Assists", "Shots", "Goals per 90", "Yellow cards"])
    await expect(season.locator("dt", { hasText: new RegExp(`^${label}$`) })).toBeVisible();

  // One chart per figure, each with its values in words.
  const trends = page.locator("section[aria-labelledby=trends-heading]");
  await expect(trends.getByRole("img", { name: /^Goals by match, oldest first: / })).toBeVisible();
  await expect(trends.getByRole("img")).toHaveCount(4);
  await expect(trends.getByText(/Minutes per match aren’t charted/)).toBeVisible();

  const recent = page.getByRole("table", { name: /Recent league matches/ });
  await expect(recent.locator("tbody tr")).toHaveCount(10);
  // Minutes aren't in ESPN's log: unavailable, never zero.
  await expect(recent.locator("tbody tr").first().locator("td").nth(3)).toContainText("not available");
  await expect(recent.getByRole("link", { name: /match centre/ }).first()).toHaveAttribute("href", /#\/match\/\d+/);

  const record = fpl.players.find((p) => p.espn === RECORDED.playerId);
  const fantasy = page.locator("section[aria-labelledby=fantasy-heading]");
  await expect(fantasy.getByText(`£${(record.price / 10).toFixed(1)}m`)).toBeVisible();
  await expect(fantasy.getByText(/Source: Fantasy Premier League/)).toBeVisible();
  await noOverflow(page);
  await noBrokenImages(page);
  await axeClean(page);
});

test("player profile: ESPN's photo when it supplies one, and no Fantasy figures without a match", async ({ page }) => {
  await page.route(/\/athletes\/\d+$/, (route) =>
    route.fulfill(json({ athlete: { ...athlete, headshot: { href: "https://a.espncdn.com/i/headshot-test.png" } } })),
  );
  await page.route(/\/data\/fpl\.json/, (route) =>
    route.fulfill(json({ ...fpl, players: fpl.players.filter((p) => p.espn !== RECORDED.playerId) })),
  );
  await page.goto(`./#/player/${RECORDED.playerId}`);
  await expect(page.getByRole("img", { name: athlete.displayName, exact: true })).toBeVisible();
  await expect(page.getByText("No photo from ESPN")).toHaveCount(0);
  await expect(page.getByText(/No Fantasy Premier League record could be matched/)).toBeVisible();
  await noBrokenImages(page);
});

test("player profile: a goalkeeper gets goalkeeping figures", async ({ page }) => {
  const keeper = roster.athletes.find((a) => a.position?.abbreviation === "G" && a.statistics);
  await page.route(/\/athletes\/\d+$/, (route) =>
    route.fulfill(
      json({
        athlete: { ...athlete, id: keeper.id, displayName: keeper.displayName, position: { name: "Goalkeeper" } },
      }),
    ),
  );
  await page.route(/\/athletes\/\d+\/gamelog$/, (route) =>
    route.fulfill(json({ names: [], events: {}, seasonTypes: [] })),
  );
  await page.goto(`./#/player/${keeper.id}`);
  const season = page.locator("section[aria-labelledby=season-heading]");
  await expect(season.locator("dt", { hasText: /^Saves$/ })).toBeVisible();
  await expect(season.locator("dt", { hasText: /^Shots faced$/ })).toBeVisible();
  await expect(season.locator("dt", { hasText: /^Goals per 90$/ })).toHaveCount(0);
  await expect(page.getByText("No league appearances this season.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recent trends" })).toHaveCount(0);
  await noOverflow(page);
  await axeClean(page);
});

test("comparison: same position first, bars from one baseline, form and Fantasy for both", async ({ page }) => {
  await page.goto(`./#/compare?a=${RECORDED.playerId}`);
  await expect(page.getByText(/are listed first/)).toBeVisible();
  const other = roster.athletes.find((a) => a.id === RECORDED.otherPlayerId);
  await page.getByLabel("Second player").fill(other.lastName);
  await page.getByRole("button", { name: new RegExp(other.displayName) }).click();
  await expect(page).toHaveURL(new RegExp(`a=${RECORDED.playerId}&b=${RECORDED.otherPlayerId}`));
  const table = page.getByRole("table", { name: /season figures/ });
  await expect(table.getByRole("rowheader", { name: "Goals", exact: true })).toBeVisible();
  const context = page.locator("section[aria-labelledby=context-heading]");
  await expect(context.getByRole("heading", { name: "Availability", exact: true })).toHaveCount(2);
  await expect(context.getByRole("heading", { name: "Fantasy (FPL)" })).toHaveCount(2);
  await expect(context.getByText("Totals over the last 5:")).toBeVisible();
  await expect(context.getByText("No league appearances recorded.")).toBeVisible();
  await noOverflow(page);
  await axeClean(page);
});
