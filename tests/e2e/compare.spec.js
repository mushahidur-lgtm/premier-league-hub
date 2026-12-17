// Player comparison (Phase 7): metric groups, season choice, minimum minutes, cross-position warning.
import { expect, test } from "@playwright/test";
import { RECORDED } from "./mock.js";
import { axeClean, expectNoProblems, noOverflow, watch } from "./support.js";

test.beforeEach(async ({ page }) => watch(page));
test.afterEach(async ({ page }, info) => expectNoProblems(page, info));

const base = `./#/compare?a=${RECORDED.playerId}&b=${RECORDED.otherPlayerId}`;
const groups = (page) => page.getByRole("navigation", { name: "Comparison group" });

test("groups are addresses, the default view is unchanged, and the season is chosen from a list", async ({ page }) => {
  await page.goto(base);
  await expect(page.getByRole("table", { name: /season figures/ })).toBeVisible();
  await expect(groups(page).getByRole("link", { name: "Summary" })).toHaveAttribute("aria-current", "page");
  // The default view follows the same rules: a midfielder and a forward are warned about.
  await expect(page.getByText(/Totals and rates reflect different roles/)).toBeVisible();

  await groups(page).getByRole("link", { name: "Passing" }).click();
  await expect(page).toHaveURL(/mode=passing$/);
  const table = page.getByRole("table", { name: /passing figures for 2026-27/ });
  await expect(table.getByRole("rowheader", { name: "Pass accuracy, %" })).toBeVisible();
  // 1500 / 1800 and 450 / 600, derived and labelled as such.
  await expect(table.getByRole("row", { name: /^Pass accuracy, %/ })).toContainText("83.3");
  await expect(table.getByRole("row", { name: /^Pass accuracy, %/ })).toContainText("75");
  await expect(page.getByText(/per-90 rates need 450 minutes/)).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Passing, 2026-27" })).toBeVisible();
  await noOverflow(page);
  await axeClean(page);

  // The season control lists the current season and the archive's; picking one keeps the group in the address.
  await page.getByLabel("Season").selectOption("2025");
  await expect(page).toHaveURL(/mode=passing&season=2025$/);
  await expect(page.getByRole("heading", { level: 2, name: "Passing, 2025-26" })).toBeVisible();
  // The archive's top scorer for that season is shown as a cross-check.
  await expect(page.getByRole("heading", { name: "Archive cross-check" })).toBeVisible();
  await expect(page.getByText(/Top scorer in 2025-26 in this site’s archive/)).toBeVisible();
});

test("defending left at zero by ESPN is unavailable, not zero; positions are warned about", async ({ page }) => {
  await page.goto(`${base}&mode=defending`);
  // The other recorded player has 1400 minutes and every defending figure at zero: shown as unavailable.
  await expect(page.getByText(/recorded no defending figures for .* \(every one is zero over 1400/)).toBeVisible();
  const table = page.getByRole("table", { name: /defending figures/ });
  await expect(table.getByRole("row", { name: /^Tackles \d/ })).toContainText("80");
  await expect(table.getByRole("row", { name: /^Tackles \d/ })).toContainText("–");
  // A midfielder and a forward are different roles.
  await expect(page.getByText(/Totals and rates reflect different roles/)).toBeVisible();
  await axeClean(page);
});

test("goalkeeping figures are for goalkeepers only; an unknown group or season falls back safely", async ({ page }) => {
  await page.goto(`${base}&mode=keeping`);
  await expect(page.getByText(/isn’t a goalkeeper, so goalkeeping figures are not shown/).first()).toBeVisible();
  await expect(page.getByText("No figures to compare for this group and season.")).toBeVisible();

  await page.goto(`${base}&mode=evil&season=20x4`);
  await expect(page.getByRole("table", { name: /season figures/ })).toBeVisible();
});

test("a season ESPN has no record for says so", async ({ page }, info) => {
  info.annotations.push({ type: "expects-console-errors" }); // ESPN answers 404 for a season without a record
  await page.goto(`./#/compare?a=${RECORDED.playerId}&b=${RECORDED.playerId}&mode=attack&season=2002`);
  await expect(page.getByText(/ESPN has no 2002-03 Premier League figures for/).first()).toBeVisible();
});
