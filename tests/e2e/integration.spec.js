// Release checks across routes: the same day's fixtures, followed-club filter and gameweek label must agree wherever
// a fixture is shown. The page clock is pinned to Thursday 19 November 2026 (see support.js).
import { expect, test } from "@playwright/test";
import { expectNoProblems, watch } from "./support.js";
import { seedFollows } from "./seed-follows.js";

test.use({ timezoneId: "Europe/London" });
test.beforeEach(async ({ page }) => watch(page));
test.afterEach(async ({ page }, info) => expectNoProblems(page, info));

/** Each fixture article on the page as "title -> match-centre link" (identity), plus its kick-off text. */
async function fixtures(page) {
  return page.locator("article[aria-label]").evaluateAll((els) =>
    els
      .map((el) => ({
        title: el.getAttribute("aria-label"),
        href: el.querySelector('a[href^="#/match/"]')?.getAttribute("href") ?? null,
        gw: /Gameweek \d+/.exec(el.textContent ?? "")?.[0] ?? null,
        time: /\b\d{2}:\d{2}\b/.exec(el.textContent ?? "")?.[0] ?? null,
      }))
      .sort((a, b) => a.title.localeCompare(b.title)),
  );
}

const DAY = "2026-11-21";

test("the date view and the calendar agenda list the same fixtures for a day", async ({ page }) => {
  await page.goto(`./#/matches?view=date&date=${DAY}&span=today`);
  await expect(page.locator("article[aria-label]").first()).toBeVisible();
  const dateView = await fixtures(page);
  expect(dateView.length).toBeGreaterThan(2);
  await page.goto(`./#/calendar?view=agenda&span=range&from=${DAY}&to=${DAY}`);
  await expect(page.locator("article[aria-label]").first()).toBeVisible();
  const agenda = await fixtures(page);
  // Same identity (title and match-centre id), same kick-off, same gameweek label.
  expect(agenda.map((f) => [f.title, f.href, f.time, f.gw])).toEqual(
    dateView.map((f) => [f.title, f.href, f.time, f.gw]),
  );
});

test("followed clubs filter the date view and the calendar the same way", async ({ page }) => {
  await seedFollows(page);
  await page.goto(`./#/matches?view=date&date=${DAY}&span=today&who=followed`);
  await expect(page.locator("article[aria-label]").first()).toBeVisible();
  const dateView = await fixtures(page);
  await page.goto(`./#/calendar?view=agenda&span=range&from=${DAY}&to=${DAY}&who=followed`);
  await expect(page.locator("article[aria-label]").first()).toBeVisible();
  const agenda = await fixtures(page);
  expect(agenda.map((f) => f.href)).toEqual(dateView.map((f) => f.href));
  await page.goto(`./#/calendar?view=agenda&span=range&from=${DAY}&to=${DAY}`);
  await expect(page.locator("article[aria-label]").first()).toBeVisible();
  const all = await fixtures(page);
  expect(agenda.length).toBeLessThan(all.length);
});
