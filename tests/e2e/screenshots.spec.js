// README screenshots and the Open Graph image, taken from the production build with the recorded
// fixtures. Not a test: skipped unless SHOTS=1 (`npm run screenshots`). Club crests are the one
// thing fetched live (from ESPN's CDN), so the pictures show real crests.
import { readFileSync } from "node:fs";
import { test } from "@playwright/test";
import { parseFpl } from "../../src/lib/fpl.js";
import { applyTransfers } from "../../src/lib/squad.js";
import { mockAll, RECORDED } from "./mock.js";
import { sampleSquad } from "./seed-squad.js";
import { seedFollows } from "./seed-follows.js";
import { CLUBS } from "../../src/config/clubs.js";

const OUT = "docs/screenshots";

test.skip(!process.env.SHOTS, "set SHOTS=1 (npm run screenshots)");

test.beforeEach(async ({ page }) => {
  await mockAll(page);
  await page.route(/espncdn\.com/, (route) => route.continue());
});

/** @param {import("@playwright/test").Page} page */
const settle = async (page) => {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  // Lazy images below the fold never load, so wait only for those in view.
  await page.waitForFunction(() =>
    [...document.images].filter((i) => i.getBoundingClientRect().top < innerHeight).every((i) => i.complete),
  );
  const broken = await page.evaluate(() =>
    [...document.images]
      .filter((i) => i.getBoundingClientRect().top < innerHeight && !i.naturalWidth)
      .map((i) => i.src),
  );
  if (broken.length) console.warn("crests that didn't load:", broken);
};

/** For full-page shots: scroll through so lazy crests below the first screen load too. */
const settleFull = async (page) => {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 50));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForFunction(() => [...document.images].every((i) => i.complete));
  await settle(page);
};

test("desktop pages", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop");
  await page.goto("./");
  await page.locator("section[aria-labelledby=transfers-heading] li").first().waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/home.png` });
  await page.locator("section[aria-labelledby=transfers-heading]").screenshot({ path: `${OUT}/transfers.png` });
  await page.locator("section[aria-labelledby=fixtures-heading]").screenshot({ path: `${OUT}/gameweek.png` });
  await page.locator("section[aria-labelledby=leaders-heading]").screenshot({ path: `${OUT}/leaders.png` });

  await page.goto(`./#/club/${RECORDED.club}`);
  const note = page.getByRole("link", { name: /Reported injured/ });
  await note.waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/club.png` });
  await note.evaluate((el) => el.closest("li")?.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: `${OUT}/squad-injury.png` });

  await page.goto(`./#/player/${RECORDED.playerId}`);
  await page.locator("section[aria-labelledby=recent-heading] tbody tr").first().waitFor();
  await settleFull(page);
  await page.screenshot({ path: `${OUT}/player.png`, fullPage: true });

  await page.goto(`./#/compare?a=${RECORDED.playerId}&b=${RECORDED.otherPlayerId}`);
  await page.locator("#compare-heading").waitFor();
  await settleFull(page);
  await page.screenshot({ path: `${OUT}/compare.png`, fullPage: true });

  await page.goto(`./#/stats?club=${RECORDED.club}&metric=possession`);
  await page.getByRole("img", { name: /^Bar chart/ }).waitFor();
  await settleFull(page);
  await page.screenshot({ path: `${OUT}/stats-teams.png`, fullPage: true });

  await page.goto(`./#/stats?view=progression`);
  await page.getByRole("img", { name: /^Line chart/ }).waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/stats-progression.png` });

  await page.goto(`./#/match/${RECORDED.eventId}`);
  await page.getByRole("heading", { name: "Commentary", exact: true }).waitFor();
  await settleFull(page);
  await page.screenshot({ path: `${OUT}/match.png`, fullPage: true });

  // Transfer assistant: the top midfielder by form out, £1.5m in the bank.
  await page.goto("./#/fpl?pos=MID");
  const top = page
    .getByRole("table", { name: /FPL players sorted by/ })
    .locator("tbody tr")
    .first();
  await top.getByRole("link", { name: /^Replace/ }).click();
  await page.getByLabel("Money in the bank (£m)").fill("1.5");
  await page.getByRole("table", { name: /Possible replacements for/ }).waitFor();
  await settleFull(page);
  await page.screenshot({ path: `${OUT}/fpl-assistant.png`, fullPage: true });

  // Matchday with a played gameweek, the squad planner and the line-ups.
  await page.goto("./#/matches?gw=10");
  await page.getByRole("article", { name: "Arsenal v Hull" }).waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/matchday.png` });

  await page.goto(`./#/match/${RECORDED.eventId}`);
  await page.locator("section[aria-labelledby=lineups-heading]").screenshot({ path: `${OUT}/lineups.png` });

  const squad = sampleSquad();
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), squad);
  await page.goto("./#/fpl?view=squad");
  await page.getByText("Valid squad under FPL’s rules.").waitFor();
  await settle(page);
  await page.getByRole("group", { name: /^Starting XI/ }).evaluate((el) => el.scrollIntoView());
  await page.screenshot({ path: `${OUT}/fpl-squad.png` });
  await page.goto("./#/fpl?view=fixtures");
  await page.getByRole("table", { name: /Fixture difficulty by club/ }).evaluate((el) => el.scrollIntoView());
  await settle(page);
  await page.screenshot({ path: `${OUT}/fpl-fixtures.png` });
});

test("my football", async ({ page }, info) => {
  test.skip(info.project.name === "tablet");
  await seedFollows(page);
  await page.goto("./#/?home=mine");
  await page.locator("section[aria-labelledby=my-players-heading] h3").first().waitFor();
  await page.getByText("ESPN lists no injury").first().waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/my-football${info.project.name === "mobile" ? "-mobile" : ""}.png` });
});

test("matches by date", async ({ page }, info) => {
  test.skip(info.project.name === "tablet");
  await page.goto("./#/matches?view=date&span=weekend");
  await page.getByRole("article").first().waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/matches-date${info.project.name === "mobile" ? "-mobile" : ""}.png` });
});

test("fixture calendar", async ({ page }, info) => {
  test.skip(info.project.name === "tablet");
  await page.goto("./#/calendar?month=2026-11&date=2026-11-21&club=arsenal&gws=3");
  await page.getByRole("article").first().waitFor();
  await settle(page);
  await page.screenshot({
    path: `${OUT}/calendar${info.project.name === "mobile" ? "-mobile" : ""}.png`,
    fullPage: true,
  });
});

test("mobile home", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile");
  await page.goto("./");
  await page.locator("section[aria-labelledby=table-heading] tbody tr").first().waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/home-mobile.png` });

  await page.goto(`./#/stats?view=progression`);
  await page.getByRole("img", { name: /^Line chart/ }).waitFor();
  await settle(page);
  await page.locator("figure").screenshot({ path: `${OUT}/progression-mobile.png` });
});

// 1200×630 card drawn with the site's own fonts and colours; no league logo or wordmark.
test("open graph image", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop");
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.goto("./");
  await settle(page);
  const stripes = CLUBS.map(
    (c) =>
      `<span style="flex:1;background:linear-gradient(${c.colors.primary} 70%, ${c.colors.secondary} 70%)"></span>`,
  ).join("");
  await page.evaluate((stripes) => {
    document.body.innerHTML = `
      <div style="width:1200px;height:630px;background:#fafbf8;color:#14201b;display:flex;flex-direction:column;
                  justify-content:space-between;font-family:Barlow,sans-serif;box-sizing:border-box">
        <div style="display:flex;height:28px">${stripes}</div>
        <div style="padding:0 80px">
          <div style="font:700 112px/1 'Barlow Condensed',sans-serif;letter-spacing:-1px">Premier League Hub</div>
          <div style="font-size:40px;margin-top:28px;color:#4f5c55;max-width:960px;line-height:1.25">
            Table, fixtures, club pages, squads, news and match centre for all 20 clubs.</div>
        </div>
        <div style="padding:0 80px 56px;font-size:26px;color:#1f5135;font-weight:600">
          Unofficial fan site · data from ESPN · news from BBC Sport, The Guardian and Sky Sports</div>
      </div>`;
    document.body.style.margin = "0";
  }, stripes);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "public/og.png" });
});

/** The highest-scoring midfielder who can replace `out` without breaking a rule. */
function affordable(squad, out) {
  const fpl = parseFpl(JSON.parse(readFileSync(new URL("./fixtures/fpl.json", import.meta.url), "utf8")));
  return [...fpl.players]
    .sort((a, b) => (b.points ?? 0) - (a.points ?? 0))
    .find((p) => p.pos === out.pos && !applyTransfers(squad, [{ out: out.id, in: p.id }], fpl).problems.length);
}

test("fantasy planning", async ({ page }, info) => {
  test.skip(info.project.name === "tablet");
  const phone = info.project.name === "mobile" ? "-mobile" : "";
  const seeded = sampleSquad();
  await page.goto("./#/fpl");
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), seeded);
  await page.goto("./#/fpl?view=planner");
  await page.reload();
  // Sell the first midfielder and buy the first player the search offers.
  const out = JSON.parse(seeded.value).picks.find((p) => p.pos === "MID");
  await page.getByLabel("Sell a player").selectOption(String(out.id));
  const into = affordable(JSON.parse(seeded.value), out);
  await page.getByLabel(`Replacement for ${out.name}`).fill(into.fullName);
  await page.getByRole("button", { name: into.fullName }).first().click();
  await page.getByLabel("Free transfers you have").selectOption("0");
  await settle(page);
  await page.getByRole("group", { name: "Scenarios" }).evaluate((el) => el.scrollIntoView());
  await page.screenshot({ path: `${OUT}/fpl-planner${phone}.png` });
  for (const view of ["captain", "chips"]) {
    await page.goto(`./#/fpl?view=${view}`);
    const table = page.getByRole("table", { name: view === "captain" ? "Captain candidates" : /Gameweek outlook/ });
    await table.waitFor();
    const top =
      view === "captain"
        ? page.getByRole("navigation", { name: "Fantasy Premier League views" })
        : page.getByLabel("Compare the gameweeks in");
    await top.evaluate((el) => el.scrollIntoView());
    await settle(page);
    await page.screenshot({ path: `${OUT}/fpl-${view}${phone}.png` });
  }
});

test("data status", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop");
  await page.goto("./#/status");
  await page.getByText("All of the pipeline’s data is up to date.").waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/data-status.png`, fullPage: true });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({ path: `${OUT}/data-status-mobile.png` });
});

test("archive", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop");
  // Invented clubs and players (tests/e2e/archive-fixture.js): no ESPN season data is committed with the pictures.
  await page.goto("./#/archive?season=2009");
  await page.getByRole("table", { name: /2009-10 Premier League final table/ }).waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/archive-table.png`, fullPage: true });
  await page.goto("./#/archive?season=2009&view=clubs&club=9003");
  await page.getByRole("heading", { name: "Worked out from the results" }).waitFor();
  await page.screenshot({ path: `${OUT}/archive-club.png` });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("./#/archive?season=2025&view=results&club=9003");
  await page.getByText(/^38 matches\./).waitFor();
  await page.screenshot({ path: `${OUT}/archive-results-mobile.png` });
});

test.describe("offline", () => {
  test.use({ serviceWorkers: "allow" });

  test("offline and saved copies", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop");
    await page.goto("./");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.locator("section[aria-labelledby=fixtures-heading]").waitFor();
    await settle(page);
    await page.waitForFunction(() => localStorage.getItem("plh-cache-v9") !== null);
    await page.goto("./#/status");
    await page.getByRole("heading", { name: "Offline use and saved copies" }).waitFor();
    await page.getByRole("heading", { name: "Offline use and saved copies" }).scrollIntoViewIfNeeded();
    await page.locator("section[aria-labelledby=offline-heading]").screenshot({ path: `${OUT}/offline-settings.png` });
    await page.goto("./");
    await settle(page);
    await context.setOffline(true);
    await page.reload();
    await page.getByText("You’re offline.").waitFor();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/offline-home-mobile.png` });
    await context.setOffline(false);
  });
});
