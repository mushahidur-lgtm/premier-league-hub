// Every major route at 1440, 1280, 768 and 375 px: no horizontal overflow, the header's controls apart, form
// controls and buttons at least 44 px tall, no broken images, console errors or unexpected requests.
// axe (WCAG 2.1 AA) runs on every route in the dark theme at phone width and the light theme at desktop width.
import { expect, test } from "@playwright/test";
import { axeClean, expectNoProblems, noBrokenImages, noOverflow, watch } from "./support.js";
import { RECORDED } from "./mock.js";
import { sampleSquad } from "./seed-squad.js";

const ROUTES = [
  "#/",
  "#/matches",
  "#/matches?gw=10",
  "#/table",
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
  "#/fpl?view=assistant&out=1&bank=15",
  "#/fpl?view=fixtures",
  "#/fpl?view=insights",
  "#/fpl?view=compare&a=1&b=2",
  "#/search?q=ar",
];

// One project is enough: each test sets its own width.
test.skip(({ viewport }) => viewport?.width !== 1280, "widths are set here");
test.beforeEach(async ({ page }) => {
  await watch(page);
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), sampleSquad());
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

for (const [width, height, scheme] of [
  [1440, 900, "light"],
  [1280, 900, null],
  [768, 1024, null],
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
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        if (scheme) await axeClean(page);
      });
    }
  });
}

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
