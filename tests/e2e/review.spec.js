// Design review shots of the main routes at desktop, tablet and phone sizes, from the production build with the
// recorded fixtures (crests are live from ESPN's CDN so the pictures are real). Not a test: skipped unless
// REVIEW=<name> is set, and written to review/<name>/ (git-ignored). A folder that already has shots is never
// overwritten, so a baseline stays a baseline.
//   REVIEW=baseline npx playwright test review --project=desktop
import { existsSync } from "node:fs";
import { test } from "@playwright/test";
import { mockAll, RECORDED } from "./mock.js";
import { sampleSquad } from "./seed-squad.js";

const NAME = process.env.REVIEW;
const SIZES = [
  [1440, 900],
  [768, 1024],
  [375, 812],
];
const ROUTES = {
  home: "#/",
  matches: "#/matches",
  match: `#/match/${RECORDED.eventId}`,
  "fpl-players": "#/fpl",
  "fpl-assistant": "#/fpl?view=assistant&out=1&bank=15",
  "fpl-squad": "#/fpl?view=squad",
  "fpl-fixtures": "#/fpl?view=fixtures",
  "fpl-insights": "#/fpl?view=insights",
  player: `#/player/${RECORDED.playerId}`,
  compare: `#/compare?a=${RECORDED.playerId}&b=${RECORDED.otherPlayerId}`,
  stats: "#/stats",
};

test.skip(!NAME, "set REVIEW=<name> to take design review shots");
test.skip(({ viewport }) => viewport?.width !== 1280, "sizes are set here; run once, in the desktop project");

for (const [width, height] of SIZES) {
  test(`review shots at ${width}`, async ({ page }) => {
    test.setTimeout(180_000);
    await mockAll(page);
    // A filled planner, so the squad view is shown as a visitor with a squad sees it.
    await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), sampleSquad());
    await page.route(/espncdn\.com/, (route) => route.continue());
    await page.setViewportSize({ width, height });
    for (const [name, hash] of Object.entries(ROUTES)) {
      const path = `review/${NAME}/${name}-${width}.png`;
      if (existsSync(path)) continue;
      await page.goto(`./${hash}`);
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => document.fonts.ready);
      // Scroll through once so lazy crests load before the full-page shot.
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 30));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path, fullPage: true });
      await page.screenshot({ path: path.replace(".png", "-fold.png") });
    }
  });
}
