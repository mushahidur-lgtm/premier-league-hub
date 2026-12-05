import { expect, test } from "@playwright/test";
import { RECORDED } from "./mock.js";
import { axeClean, expectNoProblems, noOverflow, watch } from "./support.js";

// Goal and full-time celebrations on the match centre, with ESPN's summary answered from the recorded fixture
// (Arsenal 359 at home to Hull 306) altered to be in play, then to have goals and to be over. The page polls
// every minute while the match is live; the pinned clock is moved on to trigger each poll.
const raw = (await import("./fixtures/summary.json", { with: { type: "json" } })).default;
const recordedGoal = raw.keyEvents.find((k) => k.scoringPlay);

/** The recorded summary with a given state, score and goals (home = 359, away = 306). */
function summary({ state, home, away, goals = [] }) {
  const s = structuredClone(raw);
  const comp = s.header.competitions[0];
  Object.assign(
    comp.status.type,
    state === "post"
      ? { state, completed: true, name: "STATUS_FULL_TIME", description: "Full Time", detail: "FT", shortDetail: "FT" }
      : {
          state,
          completed: false,
          name: "STATUS_SECOND_HALF",
          description: "Second Half",
          detail: "60'",
          shortDetail: "60'",
        },
  );
  for (const c of comp.competitors) {
    c.score = String(c.homeAway === "home" ? home : away);
    c.winner = state === "post" && (c.homeAway === "home" ? home > away : away > home);
  }
  const other = raw.keyEvents.filter((k) => !k.scoringPlay);
  s.keyEvents = [
    ...other,
    ...goals.map((g) => ({
      ...structuredClone(recordedGoal),
      id: g.id,
      team: { id: g.team, displayName: g.team },
      clock: { value: 0, displayValue: g.minute },
      text: `Goal! ${g.name}`,
      participants: [{ athlete: { id: "1", displayName: g.name } }],
    })),
  ];
  return s;
}

const HOME = "359";
const AWAY = "306";
const card = (page) => page.locator(".cele-card");
const announced = (page) => page.getByRole("status").filter({ hasText: /Goal for|Full time/ });

async function serve(page, responses) {
  let next = 0;
  await page.route(/\/summary\?event=/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(responses[Math.min(next++, responses.length - 1)]),
    }),
  );
}
/** Stops the page's clock where it is, so a card's own timer cannot run out while the test is looking at it. */
const freeze = async (page) => page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 500));
/** axe needs the page's timers, so the clock runs again for it (the card may fade meanwhile; axe still checks the rest). */
const axe = async (page) => {
  await page.clock.resume();
  await axeClean(page);
};
const poll = async (page) => page.clock.runFor(61_000);

test.beforeEach(async ({ page }) => watch(page));
test.afterEach(async ({ page }, info) => expectNoProblems(page, info));

test("a new goal is celebrated once, readable and inside the screen, and Escape dismisses it", async ({ page }) => {
  await serve(page, [
    summary({ state: "in", home: 0, away: 0 }),
    summary({ state: "in", home: 1, away: 0, goals: [{ id: "g1", team: HOME, name: "Test Scorer", minute: "61'" }] }),
  ]);
  await page.goto(`./#/match/${RECORDED.eventId}`);
  await expect(page.locator("section[aria-labelledby=match-heading]").getByText("LIVE", { exact: true })).toBeVisible();
  await freeze(page);
  // The first look is only a baseline.
  await expect(card(page)).toHaveCount(0);
  await poll(page);
  await expect(card(page)).toBeVisible();
  await expect(card(page)).toContainText("Goal!");
  await expect(card(page)).toContainText("Test Scorer 61'");
  await expect(announced(page)).toHaveText(/Goal for .*Test Scorer 61'\./);
  const box = await card(page).boundingBox();
  const width = page.viewportSize().width;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  await noOverflow(page);
  await axe(page);
  // Escape dismisses it; the same score on the next polls is not a new goal.
  await page.keyboard.press("Escape");
  await expect(card(page)).toHaveCount(0);
  await poll(page);
  await expect(card(page)).toHaveCount(0);
});

test("a goal and then full time play one after the other, the winner marked in words", async ({ page }) => {
  await serve(page, [
    summary({ state: "in", home: 1, away: 0, goals: [{ id: "g1", team: HOME, name: "First", minute: "10'" }] }),
    summary({
      state: "post",
      home: 2,
      away: 0,
      goals: [
        { id: "g1", team: HOME, name: "First", minute: "10'" },
        { id: "g2", team: HOME, name: "Second", minute: "88'" },
      ],
    }),
  ]);
  await page.goto(`./#/match/${RECORDED.eventId}`);
  await expect(page.locator("section[aria-labelledby=match-heading]").getByText("LIVE", { exact: true })).toBeVisible();
  await freeze(page);
  await poll(page);
  await expect(card(page)).toContainText("Goal!");
  await expect(card(page)).toContainText("Second 88'");
  await page.getByRole("button", { name: "Dismiss celebration" }).click();
  await expect(card(page)).toContainText("Full time");
  await expect(card(page)).toContainText("Winner");
  await expect(announced(page)).toHaveText(/Full time\. .* win\./);
  await expect(card(page).locator("svg.lucide-trophy")).toHaveCount(1);
  await noOverflow(page);
  await axe(page);
  await page.keyboard.press("Escape");
  await expect(card(page)).toHaveCount(0);
});

test("a draw at full time is celebrated without a winner", async ({ page }) => {
  await serve(page, [
    summary({ state: "in", home: 1, away: 1, goals: [] }),
    summary({ state: "post", home: 1, away: 1 }),
  ]);
  await page.goto(`./#/match/${RECORDED.eventId}`);
  await expect(page.locator("section[aria-labelledby=match-heading]").getByText("LIVE", { exact: true })).toBeVisible();
  await freeze(page);
  await poll(page);
  await expect(card(page)).toContainText("Full time");
  await expect(card(page)).toContainText("Honours even");
  await expect(card(page)).not.toContainText("Winner");
});

test("a match that is already over when the page opens is not celebrated", async ({ page }) => {
  await page.goto(`./#/match/${RECORDED.eventId}`);
  await expect(page.getByRole("heading", { name: "Commentary", exact: true })).toBeVisible();
  await poll(page);
  await expect(card(page)).toHaveCount(0);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the celebration is still and complete: no confetti, no flash, no animation, same announcement", async ({
    page,
  }) => {
    await serve(page, [
      summary({ state: "in", home: 0, away: 0 }),
      summary({ state: "in", home: 1, away: 0, goals: [{ id: "g1", team: HOME, name: "Test Scorer", minute: "61'" }] }),
    ]);
    await page.goto(`./#/match/${RECORDED.eventId}`);
    await expect(
      page.locator("section[aria-labelledby=match-heading]").getByText("LIVE", { exact: true }),
    ).toBeVisible();
    await freeze(page);
    await poll(page);
    await expect(card(page)).toBeVisible();
    await expect(page.locator(".cele-confetti, .cele-flash")).toHaveCount(0);
    expect(await card(page).evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
    // The new score is already showing.
    await expect(card(page).locator(".cele-score").first()).toHaveText("1");
    await expect(announced(page)).toHaveText(/Goal for .*Test Scorer 61'\./);
    await axe(page);
  });
});

test("the celebration never blocks the page: a link underneath still works", async ({ page }) => {
  await serve(page, [
    summary({ state: "in", home: 0, away: 0 }),
    summary({ state: "in", home: 1, away: 0, goals: [{ id: "g1", team: HOME, name: "Test Scorer", minute: "61'" }] }),
  ]);
  await page.goto(`./#/match/${RECORDED.eventId}`);
  await expect(page.locator("section[aria-labelledby=match-heading]").getByText("LIVE", { exact: true })).toBeVisible();
  await freeze(page);
  await poll(page);
  await expect(card(page)).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Matches" }).click();
  await expect(page).toHaveURL(/#\/matches$/);
});
