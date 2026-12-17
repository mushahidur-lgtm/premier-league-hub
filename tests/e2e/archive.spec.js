// The archive, end to end: reached from Table and Statistics, every view, its address, and honest about gaps.
import { expect, test } from "@playwright/test";
import { axeClean, expectNoProblems, noBrokenImages, noOverflow, watch } from "./support.js";

const views = (page) => page.getByRole("navigation", { name: "Archive views" });

test.beforeEach(async ({ page }) => watch(page));
test.afterEach(async ({ page }, info) => expectNoProblems(page, info));

test("Table and Statistics both lead to the archive, and the page is titled by season", async ({ page }) => {
  await page.goto("./#/table");
  await page.getByRole("link", { name: /Past seasons: tables, results and top scorers/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Archive: past seasons" })).toBeVisible();
  await expect(page).toHaveTitle(/^Archive: past seasons/);
  await expect(page.getByRole("table", { name: /2025-26 Premier League final table/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Table", exact: true }).first()).toHaveAttribute("aria-current", "true");
  await page.goto("./#/stats");
  await page.getByRole("link", { name: /Past seasons: the archive/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Archive: past seasons" })).toBeVisible();
});

test("a season's notes are on the page, and its file is the only one loaded", async ({ page }) => {
  const seen = [];
  page.on("request", (r) => /\/data\/archive\//.test(r.url()) && seen.push(r.url().replace(/^.*\/data\//, "")));
  await page.goto("./#/archive?season=2009");
  await expect(page).toHaveTitle(/^2009-10 season/);
  await expect(page.getByRole("table", { name: /2009-10 Premier League final table/ })).toBeVisible();
  await expect(page.getByText(/2 of them from club schedules/)).toBeVisible();
  await expect(page.getByRole("note")).toContainText("ESPN records no deduction");
  await expect(page.getByText(/Points deducted:/)).toBeVisible();
  expect(seen.sort()).toEqual(["archive/2009.json", "archive/index.json"]);
  await noOverflow(page);
  await noBrokenImages(page);
  await axeClean(page);
});

test("every view works, keeps its place in the address through a reload and Back, and passes axe", async ({ page }) => {
  await page.goto("./#/archive?season=2025");
  await views(page).getByRole("link", { name: "Results" }).click();
  await expect(page).toHaveURL(/#\/archive\?season=2025&view=results$/);
  await expect(page.getByText(/^380 matches\./)).toBeVisible();
  await page.getByLabel("Club", { exact: true }).selectOption("9003");
  await expect(page.getByText(/^38 matches\./)).toBeVisible();
  await page.getByLabel("Against").selectOption("9004");
  await expect(page.getByText(/^2 matches\./)).toBeVisible();
  await expect(page).toHaveURL(/view=results&club=9003&vs=9004$/);
  await axeClean(page);
  await page.reload();
  await expect(page.getByText(/^2 matches\./)).toBeVisible();
  await expect(page.getByLabel("Against")).toHaveValue("9004");

  await views(page).getByRole("link", { name: "Clubs" }).click();
  await expect(page.getByRole("heading", { name: "Worked out from the results" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Every season in the archive" })).toBeVisible();
  await axeClean(page);

  await views(page).getByRole("link", { name: "Top scorers" }).click();
  await expect(page.getByRole("heading", { level: 3, name: "Goals" })).toBeVisible();
  await expect(page.getByText(/The top scorer matches a published Golden Boot list/)).toBeVisible();
  await axeClean(page);

  await page.getByLabel("Season", { exact: true }).selectOption("2002");
  await expect(page.getByText(/Not shown: ESPN’s list did not pass a check/)).toBeVisible();
  await expect(page.getByRole("heading", { level: 3, name: "Goals" })).toHaveCount(0);
  await page.goBack();
  // Filters replace the history entry, so Back returns to the previous view.
  await expect(page).toHaveURL(/#\/archive\?season=2025&view=clubs&club=9003$/);
});

test("the coverage of every season is on the page, with what is left out", async ({ page }) => {
  await page.goto("./#/archive");
  await page.getByText("Coverage for every season, and what is left out").click();
  const all = page.getByRole("table", { name: "Coverage of each archived season" });
  await expect(all.getByRole("row")).toHaveCount(4);
  await expect(all).toContainText("Not shown: failed a check");
  await expect(page.getByText(/Matchweek numbers: ESPN has none/)).toBeVisible();
  await noOverflow(page);
  await axeClean(page);
});

test("a site with no archive says so", async ({ page }, info) => {
  info.annotations.push({ type: "expects-console-errors" }); // the 404 is the point
  await page.route(/\/data\/archive\/index\.json/, (route) => route.fulfill({ status: 404, body: "{}" }));
  await page.goto("./#/archive");
  await expect(page.getByText("The archive has not been built on this site yet.")).toBeVisible();
  await axeClean(page);
});

test("an unknown season in the address falls back to the newest, and says so", async ({ page }) => {
  await page.goto("./#/archive?season=1990");
  await expect(page.getByText("1990 is not in the archive. Showing 2025-26.")).toBeVisible();
});
