// Every major route at 1440, 1280, 1024, 768, 390 and 375 px: no horizontal overflow, the header's controls apart, form
// controls and buttons at least 44 px tall, no broken images, console errors or unexpected requests.
// axe (WCAG 2.1 AA) runs on every route in the dark theme at phone width and the light theme at desktop width.
import { expect, test } from "@playwright/test";
import { axeClean, expectNoProblems, noBrokenImages, noOverflow, watch } from "./support.js";
import { RECORDED } from "./mock.js";
import { sampleSquad } from "./seed-squad.js";
import { seedFollows } from "./seed-follows.js";

const ROUTES = [
  "#/",
  "#/matches",
  "#/matches?gw=10",
  "#/table",
  "#/archive",
  "#/archive?season=2009&view=results&club=9003",
  "#/archive?season=2009&view=clubs&club=9003",
  "#/archive?season=2025&view=leaders",
  "#/clubs",
  `#/club/${RECORDED.club}`,
  `#/match/${RECORDED.eventId}`,
  `#/player/${RECORDED.playerId}`,
  `#/compare?a=${RECORDED.playerId}&b=${RECORDED.otherPlayerId}`,
  "#/stats",
  "#/stats?view=players",
  "#/stats?view=progression",
  "#/fpl",
  "#/fpl?view=squad",
  "#/fpl?view=planner",
  "#/fpl?view=captain",
  "#/fpl?view=chips",
  "#/fpl?view=assistant&out=1&bank=15",
  "#/fpl?view=fixtures",
  "#/fpl?view=insights",
  "#/fpl?view=compare&a=1&b=2",
  "#/search?q=ar",
  "#/search?q=ar&type=fixtures",
  "#/?home=mine",
  "#/status",
];

// One project is enough: each test sets its own width.
test.skip(({ viewport }) => viewport?.width !== 1280, "widths are set here");
test.beforeEach(async ({ page }) => {
  await watch(page);
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), sampleSquad());
  await seedFollows(page); // so #/?home=mine is checked full of cards; #/ stays the league overview
});
test.afterEach(async ({ page }, info) => expectNoProblems(page, info));

async function open(page, hash) {
  await page.goto(`./${hash}`);
  await expect(page.locator("main h1").first()).toBeAttached();
  await page.waitForLoadState("networkidle");
  await expect(page.locator("main [role=status] .animate-pulse")).toHaveCount(0);
}

/** Buttons, selects and text boxes shorter than 44 px, by their text or label. */
const smallControls = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("button, select, input:not([type=checkbox]):not([type=radio]), summary")]
      .map((el) => ({ el, box: el.getBoundingClientRect() }))
      .filter(
        ({ el, box }) => box.width > 1 && box.height > 1 && box.height < 43.5 && getComputedStyle(el).opacity !== "0",
      )
      .map(
        ({ el, box }) =>
          `${el.tagName} "${(el.textContent || el.getAttribute("aria-label") || "").slice(0, 30)}" ${box.height}`,
      ),
  );

/** Header controls that overlap one another. */
const headerOverlaps = (page) =>
  page.evaluate(() => {
    const items = [...document.querySelectorAll("header a, header button, header select")]
      .filter((el) => !el.closest("nav"))
      .map((el) => el.getBoundingClientRect())
      .filter((b) => b.width > 1);
    let n = 0;
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++) {
        const [a, b] = [items[i], items[j]];
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) n++;
      }
    return n;
  });

/** Text cut off with an ellipsis. */
const truncated = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("main .truncate, header .truncate")]
      .filter((el) => el.getClientRects().length && el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.textContent),
  );

/** Links that stand on their own (not inside a sentence or paragraph) and are shorter than 44 px. */
const smallLinks = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("main a, header a")]
      .filter((a) => !a.closest("p, caption"))
      .map((a) => ({ a, box: a.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 1 && box.height > 1 && box.height < 43.5)
      .map(({ a, box }) => `"${(a.textContent ?? "").trim().slice(0, 40)}" ${Math.round(box.height)}`),
  );

for (const [width, height, scheme] of [
  [1440, 900, "light"],
  [1280, 900, null],
  [1024, 768, null],
  [768, 1024, null],
  [390, 844, null],
  [375, 812, "dark"],
]) {
  test(`every route at ${width}px${scheme ? `, with axe in the ${scheme} theme` : ""}`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width, height });
    if (scheme) await page.emulateMedia({ colorScheme: scheme });
    for (const hash of ROUTES) {
      await test.step(hash, async () => {
        await open(page, hash);
        await noOverflow(page);
        expect(await headerOverlaps(page), hash).toBe(0);
        expect(await smallControls(page), hash).toEqual([]);
        await noBrokenImages(page);
        if (width === 375) {
          expect.soft(await truncated(page), hash).toEqual([]);
          expect.soft(await smallLinks(page), hash).toEqual([]);
        }
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        if (scheme) await axeClean(page);
      });
    }
  });
}

test("the phone's club picker shows where keyboard focus is", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("./");
  const select = page.getByRole("combobox", { name: /club/i });
  for (let i = 0; i < 8 && !(await select.evaluate((el) => el === document.activeElement)); i++)
    await page.keyboard.press("Tab");
  await expect(select).toBeFocused();
  const outline = await select.evaluate((el) => {
    const s = getComputedStyle(el.parentElement);
    return [s.outlineStyle, parseFloat(s.outlineWidth)];
  });
  expect(outline).toEqual(["solid", 3]);
});

test("keyboard: the main navigation, matchday and the squad planner work without a mouse", async ({ page }) => {
  await page.goto("./");
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: "Matches" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: /Gameweek/ })).toBeVisible();
  await expect(page.locator("#main")).toBeFocused();
  await page.getByRole("button", { name: "Previous gameweek" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/gw=10/);
  // Focus stays on the control that changed the gameweek.
  await expect(page.getByRole("button", { name: "Previous gameweek" })).toBeFocused();

  await page.goto("./#/fpl?view=squad");
  const token = page
    .getByRole("group", { name: /^Starting XI/ })
    .getByRole("button")
    .first();
  await token.focus();
  await page.keyboard.press("Enter");
  await expect(token).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /Make captain|Captain/ })).toBeVisible();
});
