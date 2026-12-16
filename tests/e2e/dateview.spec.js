import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { axeClean, expectNoProblems, noOverflow, watch } from "./support.js";
import { RECORDED } from "./mock.js";

// The date view, event filters and alerts. The page clock is pinned to Thursday 19 November 2026.
const round = JSON.parse(readFileSync(new URL("./fixtures/scoreboard.json", import.meta.url), "utf8"));

test.use({ timezoneId: "Europe/London" });
test.beforeEach(async ({ page }) => watch(page));
test.afterEach(async ({ page }, info) => expectNoProblems(page, info));

/** The recorded round with Fulham at Manchester City in play; `home` goals so far. */
function inPlay(home) {
  const data = structuredClone(round);
  const comp = data.events.find((e) => e.shortName === "FUL @ MNC").competitions[0];
  Object.assign(comp.status.type, { state: "in", completed: false });
  comp.status.displayClock = "63'";
  const side = (ha) => comp.competitors.find((c) => c.homeAway === ha);
  side("home").score = String(home);
  side("away").score = "0";
  comp.details = [
    ...Array.from({ length: home }, (_, i) => ({
      clock: { displayValue: `${12 + i * 20}'` },
      team: { id: side("home").team.id },
      scoringPlay: true,
      athletesInvolved: [{ id: `100${i}`, displayName: `Scorer ${i + 1}` }],
    })),
    {
      clock: { displayValue: "9'" },
      team: { id: side("away").team.id },
      yellowCard: true,
      athletesInvolved: [{ id: "2001", displayName: "Booked Player" }],
    },
  ];
  return data;
}
/** Kick-off of the altered match has passed on this clock. */
const LIVE_AT = "2026-11-21T13:30:00Z";

async function live(page) {
  const state = { goals: 1 };
  await page.route(/\/scoreboard\?dates=/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(inPlay(state.goals)) }),
  );
  await page.route(/\/summary\?event=401879233/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.clock.setSystemTime(new Date(LIVE_AT));
  return state;
}

test("by date: switching, quick links, filters in the address and Back", async ({ page }) => {
  await page.goto("./#/matches");
  await page.getByRole("link", { name: "By date" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
  await expect(page.getByText(/No Premier League matches on/)).toBeVisible();
  await page.getByRole("link", { name: "This weekend" }).click();
  await expect(page).toHaveURL(/view=date&span=weekend$/);
  await expect(page.getByRole("article")).toHaveCount(9);
  await expect(
    page
      .getByRole("article")
      .first()
      .getByText(/^Gameweek \d+$/),
  ).toBeVisible();
  await page.getByRole("combobox", { name: "Club", exact: true }).selectOption("arsenal");
  await expect(page).toHaveURL(/club=arsenal/);
  await expect(page.getByRole("article")).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole("article")).toHaveCount(1);
  await page.goBack();
  await expect(page.getByRole("article")).toHaveCount(9);
  await page.goto("./#/matches?view=date&date=2026-11-07");
  await expect(page.getByRole("article")).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Completed 4" })).toBeVisible();
  await page.getByRole("button", { name: "Previous day" }).click();
  await expect(page).toHaveURL(/date=2026-11-06/);
});

test("by date: keyboard only, a month is asked for once", async ({ page }) => {
  const months = [];
  page.on("request", (r) => /dates=\d{6}&limit=/.test(r.url()) && months.push(r.url()));
  await page.goto("./#/matches?view=date&date=2026-11-07");
  await expect(page.getByRole("article")).toHaveCount(4);
  await page.getByRole("button", { name: "Next day" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/date=2026-11-08/);
  await expect(page.getByRole("button", { name: "Next day" })).toBeFocused();
  expect(months).toHaveLength(1);
});

test("by date: a late kick-off falls on the next day further east", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ timezoneId: "Pacific/Auckland", baseURL });
  const page = await context.newPage();
  await watch(page);
  await page.goto("./#/matches?view=date&date=2026-11-22");
  // Saturday 17:30 UTC is Sunday morning in Auckland.
  await expect(page.getByRole("article")).toHaveCount(7);
  await context.close();
});

test("events: yellow cards are listed and can be filtered out, and are never goals", async ({ page }) => {
  await live(page);
  await page.goto("./#/matches?view=date");
  const events = page.getByRole("button", { name: /^Latest events/ });
  await events.click();
  await expect(events).toHaveText(/2$/);
  await expect(page.getByText(/Yellow card · Booked Player/)).toBeVisible();
  await expect(page.getByRole("list", { name: /goals and red cards/ }).getByText("Booked Player")).toHaveCount(0);
  await page.getByRole("combobox", { name: "Event type" }).selectOption("goals");
  await expect(events).toHaveText(/1$/);
  await expect(page.getByText(/Yellow card ·/)).toHaveCount(0);
  await axeClean(page);
  await noOverflow(page);
});

test("alerts: opted in, a goal in a pinned match is told once, in the page and by the browser", async ({ page }) => {
  await page.addInitScript(() => {
    const sent = [];
    function Fake(title, options) {
      sent.push({ title, ...options });
    }
    Fake.permission = "default";
    Fake.requestPermission = async () => (Fake.permission = "granted");
    Object.assign(window, { Notification: Fake, sent });
  });
  const state = await live(page);
  await page.goto("./#/matches?view=date");
  await page.getByRole("button", { name: /^Alerts/ }).click();
  await page.getByRole("checkbox", { name: "Turn on alerts" }).check();
  expect(await page.evaluate(() => window.Notification.permission)).toBe("default");
  await page.getByRole("button", { name: "Turn on browser notifications" }).click();
  await expect(page.getByText("Browser notifications are on.")).toBeVisible();
  await page.getByRole("article", { name: "Man City v Fulham" }).getByRole("button", { name: /^Pin/ }).click();
  await expect(page.getByRole("region", { name: "New alerts" })).toHaveCount(0);
  await page.clock.runFor(2000);

  state.goals = 2;
  await page.clock.runFor(61_000);
  const alerts = page.getByRole("region", { name: "New alerts" });
  await expect(alerts.getByText("Man City 2–0 Fulham")).toBeVisible();
  expect(await page.evaluate(() => window.sent.map((n) => n.title))).toEqual(["Alerts are on", "Man City 2–0 Fulham"]);
  await axeClean(page);
  await noOverflow(page);

  await page.reload();
  await expect(page.getByRole("article").first()).toBeVisible();
  await page.clock.runFor(61_000);
  await expect(page.getByRole("region", { name: "New alerts" })).toHaveCount(0);
});

for (const width of [375, 390, 768, 1024, 1280, 1440]) {
  for (const colorScheme of ["light", "dark"]) {
    test(`by date: accessible without overflow at ${width}px, ${colorScheme}`, async ({ page }, info) => {
      test.skip(info.project.name !== "desktop", "sets its own width");
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto("./#/matches?view=date&span=weekend");
      await expect(page.getByRole("article")).toHaveCount(9);
      await page.getByRole("button", { name: /^Alerts/ }).click();
      await page.getByRole("checkbox", { name: "Turn on alerts" }).check();
      await noOverflow(page);
      await axeClean(page);
    });
  }
}

test("alerts: what they add to the gameweek page's requests is bounded", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "a request count, the same at any width");
  const asked = [];
  page.on("request", (r) => /scoreboard\?dates=\d{8}$/.test(r.url()) && asked.push(r.url()));
  await live(page);
  await page.goto("./#/matches");
  await page.getByRole("article", { name: "Man City v Fulham" }).getByRole("button", { name: /^Pin/ }).click();
  /** Requests per day asked for, over three minutes. */
  const measure = async () => {
    await page.clock.runFor(30_000);
    asked.length = 0;
    for (let i = 0; i < 3; i++) await page.clock.runFor(60_000);
    return asked.reduce((n, url) => n.set(url.slice(-8), (n.get(url.slice(-8)) ?? 0) + 1), new Map());
  };
  const without = await measure();
  await page.getByRole("button", { name: /^Alerts/ }).click();
  await page.getByRole("checkbox", { name: "Turn on alerts" }).check();
  const withAlerts = await measure();
  console.log("scoreboard requests in 3 minutes, without:", [...without], "with alerts:", [...withAlerts]);
  for (const [day, n] of withAlerts) expect(n - (without.get(day) ?? 0)).toBeLessThanOrEqual(3);
});
