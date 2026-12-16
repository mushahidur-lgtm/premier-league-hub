// Version 4 Phase 3: transfer scenarios, captaincy figures, the chip planner and squad snapshots.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { parseFpl } from "../../src/lib/fpl.js";
import { applyTransfers, parseSavedSquad } from "../../src/lib/squad.js";
import { sampleSquad } from "./seed-squad.js";
import { axeClean, expectNoProblems, noOverflow, watch } from "./support.js";

const file = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const fpl = parseFpl(file("fpl.json"));
const league = file("league.json");
const seeded = sampleSquad();
const squad = parseSavedSquad(JSON.parse(seeded.value));

test.beforeEach(async ({ page }) => watch(page));
test.afterEach(async ({ page }, info) => expectNoProblems(page, info));

/** Opens a view with the sample squad saved (once: reloads keep what the test has changed). */
async function open(page, view) {
  await page.goto("./#/fpl");
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [seeded.key, seeded.value]);
  await page.goto(`./#/fpl?view=${view}`);
  await page.reload();
}

const saved = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const figure = (page, label) =>
  page.locator("dl div", { has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }) }).locator("dd");

/** A midfielder in the squad and a same-position replacement that passes every rule. */
function goodMove() {
  const out = squad.picks.find((p) => p.pos === "MID" && p.start);
  const into = [...fpl.players]
    .sort((a, b) => a.price - b.price)
    .find(
      (p) =>
        p.pos === "MID" &&
        p.name.length > 4 &&
        !squad.picks.some((x) => x.id === p.id) &&
        applyTransfers(squad, [{ out: out.id, in: p.id }], fpl).problems.length === 0,
    );
  return { out, into };
}

async function choose(page, out, into) {
  await page.getByLabel("Sell a player").selectOption(String(out.id));
  await page.getByLabel(`Replacement for ${out.name}`).fill(into.fullName);
  await page
    .getByRole("button", { name: new RegExp(into.fullName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) })
    .first()
    .click();
}

test("transfer planner: try a transfer, see the hit, then apply it", async ({ page }) => {
  test.slow();
  const { out, into } = goodMove();
  await open(page, "planner");
  await expect(page).toHaveTitle(/^Transfer planner/);
  await choose(page, out, into);
  await expect(page.getByText("Passes FPL’s squad rules")).toBeVisible();
  await expect(figure(page, "Points hit")).toHaveText("Not worked out");
  await page.getByLabel("Free transfers you have").selectOption("0");
  await expect(figure(page, "Points hit")).toHaveText("−4");
  await page.getByLabel("Points per extra transfer (assumption)").fill("8");
  await expect(figure(page, "Points hit")).toHaveText("−8");
  await noOverflow(page);
  await axeClean(page);

  // A second scenario sits beside the first, and both survive a reload.
  await page.getByRole("button", { name: "Add scenario" }).click();
  await expect(page.getByRole("table", { name: "Scenarios side by side" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Scenario 2" })).toBeVisible();
  await expect(page.getByLabel("Free transfers you have")).toHaveValue("0");

  expect((await saved(page, seeded.key)).picks.some((p) => p.id === into.id)).toBe(false);
  // From the keyboard: focus follows into the confirmation and isn't dropped afterwards.
  await page.getByRole("button", { name: "Apply to my planner squad" }).press("Enter");
  await expect(page.getByRole("button", { name: "Yes, apply" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "What this scenario does" })).toBeFocused();
  await expect.poll(async () => (await saved(page, seeded.key)).picks.some((p) => p.id === into.id)).toBe(true);
});

test("transfer planner: an unaffordable scenario says why, and works from the keyboard", async ({ page }) => {
  const out = [...squad.picks].filter((p) => p.pos === "MID").sort((a, b) => a.paid - b.paid)[0];
  const dear = fpl.players
    .filter((p) => p.pos === "MID" && !squad.picks.some((x) => x.id === p.id))
    .sort((a, b) => b.price - a.price)[0];
  await open(page, "planner");
  // Nothing in the bank, so the dearest midfielder can't be afforded.
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [seeded.key, JSON.stringify({ ...squad, bank: 0 })],
  );
  await page.reload();
  await page.getByLabel("Sell a player").focus();
  await page.getByLabel("Sell a player").selectOption(String(out.id));
  const search = page.getByLabel(`Replacement for ${out.name}`);
  await search.focus();
  await page.keyboard.type(dear.fullName);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  const problems = page.getByRole("list", { name: "What is wrong with this scenario" });
  await expect(problems).toContainText("You have spent more than the budget.");
  await expect(problems).toContainText("short");
  await expect(page.getByRole("button", { name: "Apply to my planner squad" })).toBeDisabled();
});

test("captaincy: figures side by side; the armband moves only when pressed", async ({ page }) => {
  await open(page, "captain");
  const table = page.getByRole("table", { name: "Captain candidates" });
  await expect(table.locator("tbody tr")).toHaveCount(11);
  const before = (await saved(page, seeded.key)).captain;
  await page.getByLabel("Order by").selectOption("form");
  expect((await saved(page, seeded.key)).captain).toBe(before);
  const next = squad.picks.find((p) => p.start && p.id !== squad.captain && p.id !== squad.vice);
  await page.getByRole("button", { name: `Make ${next.name} captain`, exact: true }).click();
  await expect.poll(async () => (await saved(page, seeded.key)).captain).toBe(next.id);
  await noOverflow(page);
  await axeClean(page);
});

test("chips: FPL's windows, the visitor's marks and plan, and a double gameweek", async ({ page }) => {
  // A second match for one club in the next gameweek, so the outlook has a double to show.
  const gw = fpl.next.id;
  const extra = league.fixtures.find((f) => f.gameweek === gw);
  await page.route(/\/data\/league\.json/, (route) =>
    route.fulfill({ json: { ...league, fixtures: [...league.fixtures, { ...extra, id: 99999 }] } }),
  );
  await open(page, "chips");
  await expect(page.getByRole("list", { name: "Chip windows" }).getByRole("listitem")).toHaveCount(fpl.chips.length);
  const used = page.getByLabel("I have used Bench Boost (Gameweeks 1–19)");
  await used.check();
  await page.getByLabel("Plan Bench Boost (Gameweeks 1–19)").selectOption(String(gw));
  await expect(page.getByRole("list", { name: "Problems with this plan" })).toContainText("marked as used");
  const table = page.getByRole("table", { name: /Gameweek outlook/ });
  await expect(table.locator("tbody tr").first()).toContainText("Bench Boost");
  await noOverflow(page);
  await axeClean(page);
  await page.reload();
  await expect(used).toBeChecked();
});

test("chips: a data file without chips says so instead of guessing", async ({ page }) => {
  const old = file("fpl.json");
  delete old.chips;
  await page.route(/\/data\/fpl\.json/, (route) => route.fulfill({ json: old }));
  await page.goto("./#/fpl?view=chips");
  await expect(page.getByText(/chip list isn’t in the latest data/)).toBeVisible();
  await noOverflow(page);
  await axeClean(page);
});

test("snapshots: save, compare, export, delete and import again", async ({ page }) => {
  test.slow();
  await open(page, "squad");
  const list = page.getByRole("list", { name: "Saved snapshots" });
  await page.getByLabel("Snapshot name").fill("Before the deadline");
  await page.getByRole("button", { name: "Save snapshot" }).click();
  await expect(list).toContainText("Before the deadline");
  await page.getByLabel("Compare", { exact: true }).selectOption("current");
  await page.getByLabel("With").selectOption({ label: "Before the deadline" });
  await expect(page.getByRole("table", { name: "Snapshot comparison" })).toBeVisible();
  await noOverflow(page);
  await axeClean(page);

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export all" }).click();
  const path = await (await downloading).path();
  const exported = readFileSync(path, "utf8");
  expect(JSON.parse(exported)).toMatchObject({ type: "fpl-squads", version: 1 });

  await page.getByRole("button", { name: "Delete Before the deadline" }).click();
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await expect(list).toHaveCount(0);

  const input = page.getByLabel("Import a squad file");
  const upload = (text) =>
    input.setInputFiles({ name: "squads.json", mimeType: "application/json", buffer: Buffer.from(text) });
  await upload("{not json");
  await expect(page.getByText("That file isn’t JSON.")).toBeVisible();
  await upload(exported);
  await expect(page.getByText(/Imported 1\./)).toBeVisible();
  await expect(list).toContainText("Before the deadline");
});

test("the planning views fit every width, in light and dark", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one project is enough: the widths are set here");
  test.slow();
  await open(page, "planner");
  const { out, into } = goodMove();
  await choose(page, out, into);
  await page.getByRole("button", { name: "Add scenario" }).click();
  for (const view of ["planner", "captain", "chips", "squad"]) {
    await page.goto(`./#/fpl?view=${view}`);
    await expect(page.getByRole("navigation", { name: "Fantasy Premier League views" })).toBeVisible();
    for (const width of [375, 390, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await noOverflow(page);
    }
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await axeClean(page);
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  }
});
