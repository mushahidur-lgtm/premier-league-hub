// The data status page, end to end: reached from the footer, and honest when the pipeline had trouble.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { axeClean, expectNoProblems, noOverflow, watch } from "./support.js";

const meta = () => JSON.parse(readFileSync(new URL("./fixtures/meta.json", import.meta.url), "utf8"));
const serve = (page, body, status = 200) =>
  page.route(/\/data\/meta\.json/, (route) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }),
  );
const card = (page, name) =>
  page.locator("main li", { has: page.getByRole("heading", { level: 3, name, exact: true }) });

test.beforeEach(async ({ page }) => watch(page));
test.afterEach(async ({ page }, info) => expectNoProblems(page, info));

test("the footer link opens the status page, by keyboard too", async ({ page }) => {
  await page.goto("./");
  const link = page.getByRole("contentinfo").getByRole("link", { name: "Data status" });
  expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Data status" })).toBeVisible();
  await expect(page).toHaveTitle(/^Data status/);
  await expect(page.locator("#main")).toBeFocused();
  await expect(link).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("All of the pipeline’s data is up to date.")).toBeVisible();
  await expect(page.getByText("57 of 57")).toBeVisible();
  await noOverflow(page);
  await axeClean(page);
});

test("a troubled run is described without feed addresses or error messages", async ({ page }) => {
  const m = meta();
  m.status = "degraded";
  m.problems = ["2 of 57 feeds failed"];
  m.counts.feedsOk = 55;
  Object.assign(m.feeds[0], { ok: false, error: "getaddrinfo ENOTFOUND (ENOTFOUND)" });
  m.fpl.carriedOver = true;
  m.league.missing = ["leaders"];
  m.stats.asOf.previous = "2026-11-18T08:00:00.000Z";
  await serve(page, m);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("./#/status");
  await expect(card(page, "News headlines")).toContainText("Degraded");
  await expect(card(page, "Fantasy players and prices")).toContainText("Carried over from an earlier update");
  await expect(card(page, "Gameweeks, form and leaders")).toContainText("Unavailable");
  await expect(card(page, "Season statistics")).toContainText("Delayed");
  await expect(page.getByText("Some data has not been refreshed for longer than usual.")).toBeVisible();
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(/https?:|ENOTFOUND|feeds failed|rss/i);
  await noOverflow(page);
  await axeClean(page);
});

test("an older report is shown as not reported, not as healthy", async ({ page }) => {
  const { generatedAt, counts, feeds } = meta();
  await serve(page, { generatedAt, counts, feeds });
  await page.goto("./#/status");
  await expect(card(page, "Season statistics")).toContainText("Not reported");
  await expect(page.getByText("All of the pipeline’s data is up to date.")).toHaveCount(0);
});

test("a report that fails to load says so and can be retried", async ({ page }, info) => {
  info.annotations.push({ type: "expects-console-errors" });
  await serve(page, {}, 500);
  await page.goto("./#/status");
  await expect(page.getByRole("alert")).toContainText("the update report didn’t load");
  await page.unroute(/\/data\/meta\.json/);
  await serve(page, meta());
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("All of the pipeline’s data is up to date.")).toBeVisible();
});

test("developer diagnostics stay in the console and reset only when asked", async ({ page }) => {
  await page.goto("./#/status");
  await expect(page.getByText("57 of 57")).toBeVisible();
  const before = await page.evaluate(() => Object.keys(window.plhDiagnostics().providers));
  expect(before.length).toBeGreaterThan(0);
  const after = await page.evaluate(() => {
    window.plhDiagnostics.reset();
    return Object.keys(window.plhDiagnostics().providers);
  });
  expect(after).toEqual([]);
});
