import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { axeClean, expectNoProblems, noOverflow, watch } from "./support.js";

// The fixture calendar. The page clock is pinned to Thursday 19 November 2026.
test.use({ timezoneId: "Europe/London" });
test.beforeEach(async ({ page }) => watch(page));
test.afterEach(async ({ page }, info) => expectNoProblems(page, info));

/** How many matches the page says it shows. */
const shown = async (page) => {
  const text = await page.getByText(/^\d+ matches? shown$/).textContent();
  return Number(text.split(" ")[0]);
};
const cell = (page, name) => page.getByRole("link", { name });

test("month: a day's matches, difficulty, and the month asked for once", async ({ page }) => {
  const months = [];
  page.on("request", (r) => /dates=\d{6}&limit=/.test(r.url()) && months.push(r.url()));
  await page.goto("./#/calendar");
  await expect(page.getByRole("heading", { level: 1, name: "Fixture calendar" })).toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();
  // Saturday, November 21, 2026 has the recorded round.
  await cell(page, /^Saturday, November 21, 2026, \d+ matches/).click();
  await expect(page).toHaveURL(/date=2026-11-21/);
  await expect(page.getByRole("heading", { level: 2, name: "Saturday, November 21, 2026" })).toBeVisible();
  await expect(page.getByRole("article", { name: "Man City v Fulham" })).toBeVisible();
  await expect(page.getByText(/FPL difficulty \(1 easiest, 5 hardest\)/).first()).toBeVisible();
  await expect(page.getByRole("article", { name: "Man City v Fulham" }).getByText("Gameweek 11")).toBeVisible();
  expect(months).toHaveLength(1);
  await expect(page.getByRole("link", { name: /Match centre/ }).first()).toBeVisible();
});

test("month and agenda list the same fixtures; filters survive switching, reload and Back", async ({ page }) => {
  await page.goto("./#/calendar?month=2026-11");
  await expect(page.getByRole("table")).toBeVisible();
  const monthTotal = await shown(page);
  expect(monthTotal).toBeGreaterThan(9);
  await page.getByRole("combobox", { name: "Club", exact: true }).selectOption("arsenal");
  await expect(page).toHaveURL(/club=arsenal/);
  const arsenal = await shown(page);
  expect(arsenal).toBeGreaterThan(0);
  expect(arsenal).toBeLessThan(monthTotal);
  await page.getByRole("link", { name: "Agenda" }).click();
  await expect(page).toHaveURL(/view=agenda.*span=month|span=month.*view=agenda/);
  await expect(page).toHaveURL(/club=arsenal/);
  await expect.poll(() => shown(page)).toBe(arsenal);
  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect.poll(() => shown(page)).toBe(monthTotal);
  await page.reload();
  await expect.poll(() => shown(page)).toBe(monthTotal);
  await page.goBack();
  await expect(page).toHaveURL(/club=arsenal/);
  await expect.poll(() => shown(page)).toBe(arsenal);
  await page.getByRole("link", { name: "Month", exact: true }).click();
  await expect.poll(() => shown(page)).toBe(arsenal);
});

test("agenda ranges, status and home or away filters, and the next gameweeks for a club", async ({ page }) => {
  await page.goto("./#/calendar?view=agenda&span=range&from=2026-11-21&to=2026-11-22");
  await expect(page.getByRole("heading", { level: 2, name: "Saturday, November 21, 2026" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(9);
  await page.getByRole("combobox", { name: "Club", exact: true }).selectOption("man-city");
  await expect(page.getByRole("article")).toHaveCount(1);
  await page.getByRole("combobox", { name: "Home or away" }).selectOption("away");
  await expect(page.getByText("No matches fit these filters.")).toBeVisible();
  await page.getByRole("combobox", { name: "Home or away" }).selectOption("home");
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: /Man City: next 3 gameweeks/ })).toBeVisible();
  await page.getByRole("link", { name: "Next 5" }).click();
  await expect(page).toHaveURL(/gws=5/);
  await expect(page.getByRole("heading", { name: /Man City: next 5 gameweeks/ })).toBeVisible();
  await page.getByRole("combobox", { name: "Status" }).selectOption("completed");
  await expect(page.getByText("No matches fit these filters.")).toBeVisible();
});

test("agenda: this weekend, today with nothing on, a bad link falls back", async ({ page }) => {
  await page.goto("./#/calendar?view=agenda&span=weekend");
  await expect(page.getByRole("article")).toHaveCount(9);
  await page.getByRole("link", { name: "Today" }).click();
  await expect(page.getByText(/No Premier League matches in these dates/)).toBeVisible();
  await page.goto("./#/calendar?view=sideways&month=2026-13&date=2026-02-30&gw=999&club=NOT%20A%20CLUB");
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Fixture calendar" })).toBeVisible();
});

test("calendar file: valid, unique IDs, CRLF, no long lines, estimate labelled, and the left-out count", async ({
  page,
}) => {
  await page.goto("./#/calendar?view=agenda&span=range&from=2026-11-21&to=2026-11-22");
  await expect(page.getByRole("article")).toHaveCount(9);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /^Download the 9 fixtures shown/ }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^premier-league-.*\.ics$/);
  const text = readFileSync(await download.path(), "utf8");
  expect(text.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
  expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
  expect(text.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  for (const line of text.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  const unfolded = text.replace(/\r\n /g, "");
  const uids = unfolded.match(/^UID:.*$/gm);
  expect(uids).toHaveLength(9);
  expect(new Set(uids).size).toBe(9);
  expect(uids[0]).toMatch(/^UID:plh-2026-27-[a-z-]+-[a-z-]+@mushahidur\.gitlab\.io$/);
  expect(unfolded).toMatch(/DTSTART:20261121T123000Z/);
  expect(unfolded).toMatch(/DTEND:20261121T143000Z/);
  expect(unfolded).toMatch(/end time is an estimate/);
  await expect(page.getByText(/Saved 9 fixtures to a calendar file/)).toBeVisible();
  // The season download needs a club.
  await expect(page.getByText(/Choose a club, or follow one/)).toBeVisible();
  await page.getByRole("combobox", { name: "Club", exact: true }).selectOption("arsenal");
  const [season] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /^Download the rest of the season for/ }).click(),
  ]);
  const body = readFileSync(await season.path(), "utf8").replace(/\r\n /g, "");
  expect(body.match(/^BEGIN:VEVENT$/gm).length).toBeGreaterThan(1);
  expect(body).not.toMatch(/SUMMARY:(?!Arsenal v |.* v Arsenal)/);
});

test("copy link says it did", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  await page.goto("./#/calendar?club=arsenal");
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText(/Link copied|Couldn’t copy automatically/)).toBeVisible();
});

test("keyboard: the grid's days are reachable and open", async ({ page }) => {
  await page.goto("./#/calendar?month=2026-11");
  const day = cell(page, /^Saturday, November 21, 2026/);
  await day.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/date=2026-11-21/);
  await expect(day).toHaveAttribute("aria-current", "date");
});

test("a late kick-off is on the next day further east, and the month still asks for at most two months", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ timezoneId: "Pacific/Auckland", baseURL });
  const page = await context.newPage();
  await watch(page);
  const months = [];
  page.on("request", (r) => /dates=\d{6}&limit=/.test(r.url()) && months.push(r.url()));
  await page.goto("./#/calendar?month=2026-11");
  await expect(page.getByRole("table")).toBeVisible();
  // Saturday 17:30 UTC is Sunday morning in Auckland: 22 November has the late match.
  await expect(cell(page, /^Sunday, November 22, 2026, 7 matches/)).toBeVisible();
  expect(months.length).toBeLessThanOrEqual(2);
  await context.close();
});

test("the matches page links to the calendar", async ({ page }) => {
  await page.goto("./#/matches");
  await page.getByRole("link", { name: "Calendar", exact: true }).first().click();
  await expect(page).toHaveURL(/#\/calendar$/);
});

for (const width of [375, 390, 768, 1024, 1280, 1440]) {
  for (const colorScheme of ["light", "dark"]) {
    test(`calendar: accessible without overflow at ${width}px, ${colorScheme}`, async ({ page }, info) => {
      test.skip(info.project.name !== "desktop", "sets its own width");
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto("./#/calendar?month=2026-11&date=2026-11-21&club=arsenal&gws=3");
      await expect(page.getByRole("table")).toBeVisible();
      await expect(page.getByRole("heading", { name: /Arsenal: next 3 gameweeks/ })).toBeVisible();
      await noOverflow(page);
      await axeClean(page);
      await page.goto("./#/calendar?view=agenda&span=weekend");
      await expect(page.getByRole("article").first()).toBeVisible();
      await noOverflow(page);
      await axeClean(page);
    });
  }
}
