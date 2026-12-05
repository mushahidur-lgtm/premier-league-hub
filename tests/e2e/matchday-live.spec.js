import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { axeClean, expectNoProblems, noOverflow, watch } from "./support.js";
import { RECORDED } from "./mock.js";

// The Match Day centre: gameweek summary, pins, live wall and latest-events list, with ESPN answered from the
// recorded gameweek altered so one match is in play. The page clock is pinned by the shared mock.
const upcoming = JSON.parse(readFileSync(new URL("./fixtures/scoreboard.json", import.meta.url), "utf8"));
const PINS = "plh-pinned-matches-v1";

function withLive() {
  const live = structuredClone(upcoming);
  const comp = live.events.find((e) => e.shortName === "FUL @ MNC").competitions[0];
  Object.assign(comp.status.type, { state: "in", completed: false });
  comp.status.displayClock = "63'";
  const home = comp.competitors.find((c) => c.homeAway === "home");
  const away = comp.competitors.find((c) => c.homeAway === "away");
  home.score = "1";
  away.score = "0";
  comp.details = [
    {
      clock: { displayValue: "12'" },
      team: { id: home.team.id },
      scoringPlay: true,
      athletesInvolved: [{ id: "1001", displayName: "Test Scorer" }],
    },
    {
      clock: { displayValue: "40'" },
      team: { id: away.team.id },
      redCard: true,
      athletesInvolved: [{ id: "1002", displayName: "Test Defender" }],
    },
  ];
  return live;
}
const serveLive = (page) =>
  page.route(/\/scoreboard\?dates=/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(withLive()) }),
  );
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), PINS);

test.beforeEach(async ({ page }) => watch(page));
test.afterEach(async ({ page }, info) => expectNoProblems(page, info));

test("match day: the summary counts played, live and remaining separately", async ({ page }) => {
  await serveLive(page);
  await page.goto("./#/matches");
  const summary = page
    .getByRole("region", { name: /summary/i })
    .or(page.locator("dl").filter({ hasText: "Remaining" }));
  // The figures settle once the live scores arrive, so each is asserted with a retry.
  const figure = (label) => summary.first().getByText(label, { exact: true }).locator("xpath=..").locator("dd");
  await expect(summary.first()).toBeVisible();
  await expect(figure("Live")).toHaveText("1");
  await expect(figure("Played")).toHaveText("0");
  await expect(figure("Remaining")).not.toHaveText("0");
  // Goals in a live match are kept apart from the completed total, and said so.
  await expect(figure("Goals")).toHaveText("0");
  await expect(page.getByText(/1 goal in live matches/)).toBeVisible();
});

test("match day: pinning persists across a reload, moves the match first, and unpinning clears it", async ({
  page,
}) => {
  await page.goto("./#/matches");
  const articles = page.getByRole("article");
  await expect(articles.first()).toBeVisible();
  const last = articles.last();
  const name = await last.getAttribute("aria-label");
  const [home, away] = name.split(" v ");
  const button = page.getByRole("article", { name }).getByRole("button", { name: `Pin ${home} v ${away}` });
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  expect((await stored(page)).version).toBe(1);
  expect((await stored(page)).pins).toHaveLength(1);
  await page.reload();
  await expect(page.getByRole("article").first()).toHaveAccessibleName(name);
  await expect(page.getByRole("article").first()).toHaveAttribute("data-pinned", "true");
  await page
    .getByRole("article")
    .first()
    .getByRole("button", { name: `Pin ${home} v ${away}` })
    .click();
  expect((await stored(page)).pins).toHaveLength(0);
  await noOverflow(page);
  await axeClean(page);
});

test("match day: pins expire a week after a match ended, never while upcoming, and bad data is ignored", async ({
  page,
}) => {
  const now = Date.parse(RECORDED.recordedAt);
  const day = 86400e3;
  const pin = (id, ended) => ({
    id,
    fplId: null,
    home: "Aaa",
    away: "Bbb",
    gw: 3,
    kickoff: now - 30 * day,
    pinnedAt: now - 30 * day,
    ended,
  });
  await page.addInitScript(
    ([key, value]) => !localStorage.getItem(key) && localStorage.setItem(key, value),
    [
      PINS,
      JSON.stringify({
        version: 1,
        pins: [
          pin("90001", { status: "completed", at: now - 8 * day }),
          pin("90002", { status: "completed", at: now - 6 * day }),
          pin("90003", null),
        ],
      }),
    ],
  );
  await page.goto("./#/matches");
  await expect(page.getByRole("article").first()).toBeVisible();
  await expect.poll(async () => (await stored(page)).pins.map((p) => p.id)).toEqual(["90002", "90003"]);
  await page
    .getByRole("button", { name: /^Unpin Aaa v Bbb$/ })
    .first()
    .click();
  await page.reload();
  await expect.poll(async () => (await stored(page)).pins.length).toBe(1);
  // Unreadable storage is treated as empty and the page still works.
  await page.evaluate((k) => localStorage.setItem(k, "{not json"), PINS);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Pinned matches" })).toBeVisible();
});

test("match day: the live wall comes first, and the events list opens, reads in order and links to the match centre", async ({
  page,
}) => {
  await serveLive(page);
  await page.goto("./#/matches");
  const wall = page.locator("section[aria-labelledby=group-live]");
  await expect(wall.getByRole("heading", { name: /Live now/ })).toBeVisible();
  await expect(wall.getByRole("article", { name: "Man City v Fulham" })).toBeVisible();
  await expect(page.getByRole("article").first()).toHaveAccessibleName("Man City v Fulham");

  const toggle = page.getByRole("button", { name: /Latest events/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const items = page.locator(`[id="${await toggle.getAttribute("aria-controls")}"] li`);
  await expect(items.first()).toContainText("Red card");
  await expect(items.last()).toContainText("Test Scorer");
  await expect(items.first().getByRole("link")).toHaveAttribute("href", /#\/match\//);
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await noOverflow(page);
  await axeClean(page);
});

test("match centre: has a pin button that shares the pin with Match Day, and never appears on home", async ({
  page,
}) => {
  await page.goto(`./#/match/${RECORDED.eventId}`);
  const button = page.getByRole("button", { name: /^Pin .* v / }).first();
  await expect(button).toBeVisible();
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  expect((await stored(page)).pins).toHaveLength(1);
  await page.goto("./#/matches?gw=10");
  const arsenal = page.getByRole("article", { name: "Arsenal v Hull" });
  await expect(arsenal).toHaveAttribute("data-pinned", "true");
  await expect(arsenal.getByRole("button", { name: /^Pin Arsenal v Hull/ })).toHaveAttribute("aria-pressed", "true");
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Pinned matches" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Pin / })).toHaveCount(0);
});

test.describe("layouts", () => {
  test.skip(({ viewport }) => viewport?.width !== 1280, "widths are set here");
  for (const width of [1440, 1280, 768, 375]) {
    for (const scheme of ["light", "dark"]) {
      test(`match day: ${width}px ${scheme} has no overflow and passes axe with live data`, async ({ page }) => {
        await page.setViewportSize({ width, height: width < 800 ? 812 : 900 });
        await page.emulateMedia({ colorScheme: scheme });
        await serveLive(page);
        await page.goto("./#/matches");
        await expect(page.getByRole("heading", { name: /Live now/ })).toBeVisible();
        await page.getByRole("button", { name: /Latest events/ }).click();
        await page.getByRole("article").last().getByRole("button", { name: /^Pin / }).click();
        await noOverflow(page);
        await axeClean(page);
        const box = await page.getByRole("button", { name: /^Pin / }).first().boundingBox();
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      });
    }
  }
});

test("match day: reduced motion is respected and status never relies on colour alone", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await serveLive(page);
  await page.goto("./#/matches");
  await expect(page.getByRole("article", { name: "Man City v Fulham" }).getByText(/^LIVE/)).toBeVisible();
  const motion = await page.evaluate(
    () =>
      [...document.querySelectorAll("*")].filter((e) => {
        const s = getComputedStyle(e);
        return parseFloat(s.animationDuration) > 0.05 && s.animationName !== "none" && !e.closest(".cele-root");
      }).length,
  );
  expect(motion).toBe(0);
});

test("match day: a fixture past kick-off with no status is awaiting, not remaining, live or played", async ({
  page,
}) => {
  const data = structuredClone(upcoming);
  const stale = data.events.find((e) => e.shortName === "FUL @ MNC");
  const started = new Date(Date.parse(RECORDED.recordedAt) - 30 * 60e3).toISOString();
  stale.date = started;
  stale.competitions[0].date = started;
  await page.route(/\/scoreboard\?dates=/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) }),
  );
  await page.goto("./#/matches");
  const section = page.locator("section[aria-labelledby=group-awaiting]");
  await expect(section.getByRole("heading", { name: "Awaiting status" })).toBeVisible();
  const total = await page.getByRole("article").count();
  const card = section.getByRole("article", { name: "Man City v Fulham" });
  await expect(card.getByText("Awaiting status")).toBeVisible();
  await expect(card.getByText(/^LIVE/)).toHaveCount(0);
  // Never in two sections.
  await expect(page.getByRole("article", { name: "Man City v Fulham" })).toHaveCount(1);
  await expect(page.locator("section[aria-labelledby=group-upcoming] article")).toHaveCount(total - 1);
  const remaining = await page
    .locator("dl")
    .filter({ hasText: "Remaining" })
    .getByText("Remaining", { exact: true })
    .locator("xpath=..")
    .locator("dd")
    .textContent();
  expect(Number(remaining)).toBe(total - 1);
  await expect(page.getByText(/1 match past kick-off and awaiting a status from ESPN/)).toBeVisible();
  // Pinning it keeps it in its own section.
  await card.getByRole("button", { name: "Pin Man City v Fulham" }).click();
  await expect(section.getByRole("article", { name: "Man City v Fulham" })).toHaveAttribute("data-pinned", "true");
  await noOverflow(page);
  await axeClean(page);
});

test("match day: pinned matches lead their own section, live and upcoming alike", async ({ page }) => {
  await serveLive(page);
  await page.goto("./#/matches");
  await expect(page.locator("section[aria-labelledby=group-upcoming] article").first()).toBeVisible();
  const names = await page
    .locator("section[aria-labelledby=group-upcoming] article")
    .evaluateAll((a) => a.map((x) => x.getAttribute("aria-label")));
  const last = names.at(-1);
  await page
    .locator("section[aria-labelledby=group-upcoming]")
    .getByRole("article", { name: last })
    .getByRole("button", { name: /^Pin / })
    .click();
  await expect(page.locator("section[aria-labelledby=group-upcoming] article").first()).toHaveAccessibleName(last);
  await page
    .locator("section[aria-labelledby=group-live]")
    .getByRole("article", { name: "Man City v Fulham" })
    .getByRole("button", { name: /^Pin / })
    .click();
  await expect(page.locator("section[aria-labelledby=group-live] article").first()).toHaveAttribute(
    "data-pinned",
    "true",
  );
  // The same card never appears in two sections.
  const all = await page.getByRole("article").evaluateAll((a) => a.map((x) => x.getAttribute("aria-label")));
  expect(new Set(all).size).toBe(all.length);
});

test("home: the matchday slab does not call an awaiting fixture 'to play'", async ({ page }) => {
  const data = structuredClone(upcoming);
  const stale = data.events.find((e) => e.shortName === "FUL @ MNC");
  const started = new Date(Date.parse(RECORDED.recordedAt) - 30 * 60e3).toISOString();
  stale.date = started;
  stale.competitions[0].date = started;
  await page.route(/\/scoreboard\?dates=/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) }),
  );
  await page.goto("./");
  const slab = page.locator("section[aria-labelledby=matchday-heading]");
  await expect(slab).toContainText(/\d+ played, \d+ to play, 1 awaiting status/);
  const toPlay = Number((await slab.textContent()).match(/(\d+) to play/)[1]);
  await page.goto("./#/matches");
  await expect(
    page
      .locator("dl")
      .filter({ hasText: "Remaining" })
      .getByText("Remaining", { exact: true })
      .locator("xpath=..")
      .locator("dd"),
  ).toHaveText(String(toPlay));
});
