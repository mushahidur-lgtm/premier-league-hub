import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { axeClean, expectNoProblems, noOverflow, watch } from "./support.js";

const fpl = JSON.parse(readFileSync(new URL("./fixtures/fpl.json", import.meta.url), "utf8"));
const KEY = "plh-fpl-squad-v1";

test.beforeEach(async ({ page }) => watch(page));
test.afterEach(async ({ page }, info) => expectNoProblems(page, info));

const money = (text) => Number(/-?£([\d.]+)m/.exec(text)[1]);
const figure = (page, label) =>
  page.locator("dl div", { has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }) }).locator("dd");

/** Adds the cheapest allowed players of one position through the interface. */
async function addCheapest(page, position, count) {
  await page.getByLabel("Position to add").selectOption(position);
  await page.getByLabel("Sort by").selectOption("price");
  const list = page.getByRole("list", { name: "Players you can add" });
  for (let i = 0; i < count; i++) await list.locator("button:enabled").first().click();
}

async function buildSquad(page) {
  await addCheapest(page, "GKP", 2);
  await addCheapest(page, "DEF", 5);
  await addCheapest(page, "MID", 5);
  await addCheapest(page, "FWD", 3);
}

const pitch = (page) => page.getByRole("group", { name: /^Starting XI/ });
const bench = (page) => page.getByRole("group", { name: /^Bench/ });

async function pickArmbands(page) {
  const tokens = pitch(page).getByRole("button");
  await tokens.nth(1).click();
  await page.getByRole("button", { name: "Make captain" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await tokens.nth(2).click();
  await page.getByRole("button", { name: "Make vice-captain" }).click();
  await page.getByRole("button", { name: "Close" }).click();
}

test("Fantasy: the dashboard names FPL, and the sections switch with the address", async ({ page }) => {
  test.slow(); // axe on every section
  await page.goto("./#/fpl");
  await expect(page.getByRole("heading", { level: 1, name: "Fantasy Premier League" })).toBeVisible();
  await expect(figure(page, "Players listed")).toHaveText(String(fpl.players.length));
  const nav = page.getByRole("navigation", { name: "Fantasy Premier League views" });
  for (const [label, view, heading] of [
    ["My squad", "squad", "Add players"],
    ["Fixtures", "fixtures", null],
    ["Insights", "insights", "Best value"],
    ["Transfer assistant", "assistant", null],
    ["Compare", "compare", null],
  ]) {
    await nav.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`view=${view}`));
    await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
    if (heading) await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.getByText(/Source: Fantasy Premier League public data/)).toBeVisible();
    await noOverflow(page);
    await axeClean(page);
  }
});

test("Fantasy fixtures: five gameweeks for all 20 clubs, difficulty in numbers", async ({ page }) => {
  await page.goto("./#/fpl?view=fixtures");
  const table = page.getByRole("table", { name: /Fixture difficulty by club/ });
  await expect(table.locator("tbody tr")).toHaveCount(20);
  await expect(table.getByRole("columnheader", { name: /^GW\d+$/ })).toHaveCount(5);
  await expect(table.getByText(/difficulty [1-5]/).first()).toBeAttached();
  const averages = (await table.locator("tbody tr td:last-child").allTextContents()).map(Number);
  expect(averages).toEqual([...averages].sort((a, b) => a - b));
  await noOverflow(page);
  await axeClean(page);
});

test("squad planner: build a valid 15, with budget maths, captain, vice and persistence", async ({ page }) => {
  test.slow();
  await page.goto("./#/fpl?view=squad");
  await expect(page.getByText("Not a valid squad yet")).toBeVisible();
  await expect(figure(page, "In the bank")).toHaveText("£100.0m");

  await buildSquad(page);
  await expect(figure(page, "Players")).toHaveText("15 / 15");
  await expect(pitch(page).getByRole("button")).toHaveCount(11);
  await expect(bench(page).getByRole("button")).toHaveCount(4);
  const cost = money(await figure(page, "Squad cost").textContent());
  const bank = money(await figure(page, "In the bank").textContent());
  expect(cost + bank).toBeCloseTo(100, 5);

  // Fifteen players without a captain is still not a valid squad.
  await expect(page.getByText("Not a valid squad yet")).toBeVisible();
  await expect(page.getByText("Choose a captain from the starting XI.")).toBeVisible();
  await pickArmbands(page);
  await expect(page.getByText("Valid squad under FPL’s rules.")).toBeVisible();
  await expect(pitch(page).getByRole("button", { name: /, captain$/ })).toHaveCount(1);
  await expect(pitch(page).getByRole("button", { name: /, vice-captain$/ })).toHaveCount(1);

  // Nothing else can be added: the squad is full.
  const adds = page.getByRole("list", { name: "Players you can add" }).locator("button");
  await expect(adds.first()).toBeVisible();
  await expect(page.getByRole("list", { name: "Players you can add" }).locator("button:enabled")).toHaveCount(0);
  await noOverflow(page);
  await axeClean(page);

  await page.reload();
  await expect(page.getByText("Valid squad under FPL’s rules.")).toBeVisible();
  await expect(figure(page, "In the bank")).toHaveText(`£${bank.toFixed(1)}m`);

  // A substitution through the player's options keeps a legal formation and is remembered.
  const subName = await bench(page).getByRole("button").nth(1).getAttribute("data-player");
  await bench(page).getByRole("button").nth(1).click();
  await page.getByText("Bring into the XI for").locator("..").getByRole("button").first().click();
  await expect(pitch(page).locator(`button[data-player="${subName}"]`)).toHaveCount(1);

  // Reset asks first.
  await page.getByRole("button", { name: "Reset squad" }).click();
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(figure(page, "Players")).toHaveText("15 / 15");
  await page.getByRole("button", { name: "Reset squad" }).click();
  await page.getByRole("button", { name: "Yes, clear it" }).click();
  await expect(figure(page, "Players")).toHaveText("0 / 15");
  await page.reload();
  await expect(figure(page, "Players")).toHaveText("0 / 15");
});

test("squad planner: a transfer shows before and after, then moves the money", async ({ page }) => {
  test.slow();
  await page.goto("./#/fpl?view=squad");
  await buildSquad(page);
  const first = pitch(page).getByRole("button").nth(3);
  const outName = await first.getAttribute("data-player");
  await first.click();
  await page.getByRole("button", { name: "Transfer out" }).click();
  await expect(page).toHaveURL(/out=\d+/);
  await expect(page.getByRole("heading", { name: `Replace ${outName}` })).toBeVisible();
  const options = page.getByRole("table", { name: `Transfer options for ${outName}` });
  await page.getByLabel("Sort by").selectOption("points");
  await options
    .getByRole("button", { name: /^Choose/ })
    .first()
    .click();
  const preview = page.getByRole("table", { name: "Before and after this transfer" });
  await expect(preview.getByRole("rowheader", { name: "Share of minutes" })).toBeVisible();
  const line = await page.getByText(/left$/).textContent();
  const left = Number([...line.matchAll(/£([\d.]+)m/g)].at(-1)[1]);
  await noOverflow(page);
  await axeClean(page);
  await page.getByRole("button", { name: "Confirm transfer in my planner" }).click();
  await expect(figure(page, "In the bank")).toHaveText(`£${left.toFixed(1)}m`);
  await expect(figure(page, "Players")).toHaveText("15 / 15");
  await expect(page.locator(`button[data-player="${outName}"]`)).toHaveCount(0);
});

test("squad planner: rules are enforced, with the reason shown", async ({ page }) => {
  await page.goto("./#/fpl?view=squad");
  await addCheapest(page, "GKP", 2);
  const list = page.getByRole("list", { name: "Players you can add" });
  await expect(list.locator("button:enabled")).toHaveCount(0);
  await expect(list.getByText("You already have 2 in this position").first()).toBeVisible();

  // Three from one club, then no fourth.
  const club = "arsenal";
  await page.getByLabel("Position to add").selectOption("");
  await page.getByLabel("From club").selectOption(club);
  while (
    (await list.getByText("Already 3 from this club").count()) === 0 &&
    (await list.locator("button:enabled").count())
  )
    await list.locator("button:enabled").first().click();
  await expect(list.getByText("Already 3 from this club").first()).toBeVisible();
  await expect(page.getByText("Not a valid squad yet")).toBeVisible();
});

test("squad planner: bad saved data is ignored, a departed player and overspending are flagged", async ({ page }) => {
  await page.goto("./#/fpl");
  await page.evaluate((key) => localStorage.setItem(key, "{not json"), KEY);
  await page.goto("./#/fpl?view=squad");
  await expect(figure(page, "Players")).toHaveText("0 / 15");

  const p = fpl.players.find((x) => x.pos === "DEF");
  const saved = {
    v: 1,
    bank: -5,
    captain: null,
    vice: null,
    picks: [
      { id: 999999, pos: "MID", name: "Departed", paid: 55, start: true },
      { id: p.id, pos: "DEF", name: p.name, paid: p.price - 3, start: true },
    ],
  };
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify(saved)]);
  await page.reload();
  const problems = page.getByRole("list", { name: "What is still wrong" });
  await expect(problems).toContainText("Departed: no longer in FPL’s player list");
  await expect(problems).toContainText("You have spent more than the budget.");
  await expect(page.getByText("1 price change since you added them")).toBeVisible();
  await expect(page.getByText("Valid squad under FPL’s rules.")).toHaveCount(0);
  await pitch(page).locator('button[data-player="Departed"]').click();
  await page.getByRole("button", { name: /^Remove \(£5\.5m back\)/ }).click();
  await expect(figure(page, "In the bank")).toHaveText("£5.0m");
  await noOverflow(page);
  await axeClean(page);
});
