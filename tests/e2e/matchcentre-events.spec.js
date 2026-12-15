import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { RECORDED } from "./mock.js";
import { expectNoProblems, noOverflow, watch } from "./support.js";

// The key-events list on the match centre (and its agreement with Match Day), with ESPN's summary answered from
// the recorded fixture altered to be in play with chosen events. The page polls every minute while a match is
// live; the pinned clock is moved on to trigger each poll. No real match is needed.
const raw = JSON.parse(readFileSync(new URL("./fixtures/summary.json", import.meta.url), "utf8"));
const finished = JSON.parse(readFileSync(new URL("./fixtures/scoreboard-finished.json", import.meta.url), "utf8"));
const goalTemplate = raw.keyEvents.find((k) => k.scoringPlay);
const HOME = "359"; // Arsenal
const AWAY = "306"; // Hull

const goal = (id, team, name, minute, wallclock) => ({
  ...structuredClone(goalTemplate),
  id,
  team: { id: team, displayName: team },
  clock: { value: 0, displayValue: minute },
  text: name ? `Goal! ${name}` : "Goal!",
  participants: name ? [{ athlete: { id: `p${id}`, displayName: name } }] : [],
  wallclock,
});
const red = (id, team, name, minute, wallclock) => ({
  id,
  type: { id: "93", text: "Red Card", type: "red-card" },
  text: `${name} (red card)`,
  clock: { value: 0, displayValue: minute },
  team: { id: team, displayName: team },
  participants: [{ athlete: { id: `p${id}`, displayName: name } }],
  wallclock,
});

/** The recorded summary, in play, with these key events and this score. */
function summary(events, home = 0, away = 0) {
  const s = structuredClone(raw);
  const comp = s.header.competitions[0];
  Object.assign(comp.status.type, {
    state: "in",
    completed: false,
    name: "STATUS_SECOND_HALF",
    description: "Second Half",
    detail: "60'",
    shortDetail: "60'",
  });
  for (const c of comp.competitors) {
    c.score = String(c.homeAway === "home" ? home : away);
    c.winner = false;
  }
  s.keyEvents = [...raw.keyEvents.filter((k) => !k.scoringPlay), ...events];
  return s;
}

const served = new WeakMap();
async function serve(page, responses) {
  let next = 0;
  served.set(page, () => next);
  await page.route(/\/summary\?event=/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(responses[Math.min(next++, responses.length - 1)]),
    }),
  );
}
/**
 * Moves the clock on one poll and waits until that poll's response has arrived and been read. The test clock jumps
 * a minute in no real time, so without this two polls could be in flight together, which real use never has.
 */
const poll = async (page) => {
  const response = page.waitForResponse((r) => r.url().includes("/summary?event="));
  await page.clock.runFor(61_000);
  await (await response).finished();
  await page.waitForTimeout(250);
};
const toggle = (page) => page.locator("button[aria-expanded][aria-controls]").filter({ hasText: "Key events" });
const rows = async (page) => page.locator(`[id="${await toggle(page).getAttribute("aria-controls")}"] li`);
const open = async (page) => {
  if ((await toggle(page).getAttribute("aria-expanded")) !== "true") await toggle(page).click();
};
const texts = async (page) => (await rows(page)).allTextContents();
const visit = async (page) => {
  await page.goto(`./#/match/${RECORDED.eventId}`);
  await expect(toggle(page)).toBeVisible();
  await open(page);
};

test.beforeEach(async ({ page }) => watch(page));
test.afterEach(async ({ page }, info) => expectNoProblems(page, info));

test("match centre: shows a goal and a red card, newest first, and expands and collapses", async ({ page }) => {
  await serve(page, [
    summary(
      [
        goal("g1", HOME, "Emmanuel Emegha Longname", "12'", "2026-11-19T20:12:00Z"),
        red("r1", AWAY, "Sent Off", "40'", "2026-11-19T20:40:00Z"),
      ],
      1,
      0,
    ),
  ]);
  await page.goto(`./#/match/${RECORDED.eventId}`);
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
  const list = await rows(page);
  await expect(list).toHaveCount(2);
  await expect(list.first()).toContainText("Red card");
  await expect(list.first()).toContainText("Sent Off");
  await expect(list.first()).toContainText("40'");
  await expect(list.last()).toContainText("Goal");
  await expect(list.last()).toContainText("Emmanuel Emegha Longname");
  // The score is one unbroken piece, even on a 375 px screen.
  const score = list.last().locator("span.whitespace-nowrap");
  await expect(score).toHaveText("(1–0)");
  const box = await score.boundingBox();
  expect(box.height).toBeLessThan(30);
  // Real times are recorded, so the list says it is ordered by them.
  await expect(page.getByText("Newest first, by the time ESPN recorded")).toBeVisible();
  // On the match's own page the rows do not link back to the same match.
  await expect(page.locator(`[id="${await toggle(page).getAttribute("aria-controls")}"] a`)).toHaveCount(0);
  await noOverflow(page);
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
});

test("match centre: a new event appears after a poll, and identical polls add nothing", async ({ page }) => {
  const one = [goal("g1", HOME, "First Scorer", "12'", "2026-11-19T20:12:00Z")];
  const two = [...one, goal("g2", AWAY, "Second Scorer", "30'", "2026-11-19T20:30:00Z")];
  await serve(page, [summary(one, 1, 0), summary(one, 1, 0), summary(one, 1, 0), summary(two, 1, 1)]);
  await visit(page);
  await expect(await rows(page)).toHaveCount(1);
  await poll(page);
  await poll(page);
  await expect(await rows(page)).toHaveCount(1);
  await poll(page);
  const list = await rows(page);
  await expect(list).toHaveCount(2);
  expect((await texts(page))[0]).toContain("Second Scorer");
  // Reloading with the same data shows the same rows, in the same order.
  const before = await texts(page);
  await page.reload();
  await open(page);
  expect(await texts(page)).toEqual(before);
});

test("match centre: a goal ruled out by VAR leaves the list, and the next goal is attributed to its own team", async ({
  page,
}) => {
  const first = goal("g1", HOME, "Ruled Out", "20'", "2026-11-19T20:20:00Z");
  const next = goal("g2", AWAY, "Real Scorer", "55'", "2026-11-19T20:55:00Z");
  await serve(page, [summary([], 0, 0), summary([first], 1, 0), summary([], 0, 0), summary([next], 0, 1)]);
  await visit(page);
  await poll(page);
  await expect(await rows(page)).toHaveCount(1);
  await expect((await rows(page)).first()).toContainText("Ruled Out");
  await poll(page);
  await expect(page.getByText("No goals or red cards reported yet.")).toBeVisible();
  await poll(page);
  const list = await rows(page);
  await expect(list).toHaveCount(1);
  await expect(list.first()).toContainText("Real Scorer");
  await expect(list.first()).not.toContainText("Ruled Out");
  // Hull (away) scored: the row names the away side, not the home side.
  await expect(list.first()).toContainText(/Hull/);
  await expect(list.first()).not.toContainText(/Arsenal/);
});

test("match centre: an empty summary gives a useful message, and missing names or minutes do not break the row", async ({
  page,
}) => {
  await serve(page, [summary([], 0, 0), summary([goal("g9", HOME, null, "", undefined)], 1, 0)]);
  await visit(page);
  await expect(page.getByText("No goals or red cards reported yet.")).toBeVisible();
  await poll(page);
  const list = await rows(page);
  await expect(list).toHaveCount(1);
  await expect(list.first()).toContainText("Goal");
  await expect(list.first().getByLabel("no minute given")).toBeVisible();
  await noOverflow(page);
});

test("match day and match centre tell the same story about the same goal", async ({ page }) => {
  const scorer = "Martin Ødegaard";
  const live = structuredClone(finished);
  const event = live.events.find((e) => e.id === RECORDED.eventId);
  const comp = event.competitions[0];
  Object.assign(comp.status.type, { state: "in", completed: false, name: "STATUS_SECOND_HALF", detail: "75'" });
  comp.status.displayClock = "75'";
  const home = comp.competitors.find((c) => c.homeAway === "home");
  const away = comp.competitors.find((c) => c.homeAway === "away");
  home.score = "1";
  away.score = "0";
  comp.details = [
    {
      clock: { displayValue: "72'" },
      team: { id: home.team.id },
      scoringPlay: true,
      athletesInvolved: [{ id: "203669", displayName: scorer }],
    },
  ];
  await page.route(/\/scoreboard\?dates=/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(live) }),
  );
  await serve(page, [summary([goal("g1", HOME, scorer, "72'", "2026-11-19T20:50:00Z")], 1, 0)]);

  await page.goto("./#/matches?gw=10");
  await page.getByRole("button", { name: /Latest events/ }).click();
  const dayList = page.locator(
    `[id="${await page.getByRole("button", { name: /Latest events/ }).getAttribute("aria-controls")}"] li`,
  );
  await expect(dayList).toHaveCount(1);
  const dayText = await dayList.first().textContent();
  expect(dayText).toContain(scorer);
  expect(dayText).toContain("72'");
  await dayList.first().getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`#/match/${RECORDED.eventId}$`));
  await open(page);
  const centre = (await texts(page))[0];
  expect(centre).toContain(scorer);
  expect(centre).toContain("72'");
  // Going back and forth shows one goal each time, never two.
  await page.goBack();
  const again = page.getByRole("button", { name: /Latest events/ });
  await again.click();
  await expect(page.locator(`[id="${await again.getAttribute("aria-controls")}"] li`)).toHaveCount(1);
});
