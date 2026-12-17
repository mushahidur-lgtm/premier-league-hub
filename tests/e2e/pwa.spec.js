// Installable and offline: the manifest, the service worker's lifecycle (first install, update, offline boot, cleared
// copies, a browser with no workers) and the offline labels. Workers are blocked in every other spec (see
// playwright.config.js); here they are on, and `context.route` (not `page.route`) is what sees a worker's requests.
import { createServer } from "node:http";
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { axeClean, expectNoProblems, noOverflow, watch } from "./support.js";
import { RECORDED } from "./mock.js";

const BASE = "/premier-league-hub/";

test.use({ serviceWorkers: "allow" });

/**
 * A second copy of the site, on its own port, that can start serving a different build's sw.js. (A worker's own
 * script fetch cannot be intercepted by Playwright's routes, so the "new release" is made at the server.)
 */
async function releasable(origin) {
  const state = { build: null };
  const server = createServer(async (req, res) => {
    const upstream = await fetch(new URL(req.url, origin));
    let body = Buffer.from(await upstream.arrayBuffer());
    if (state.build && req.url.startsWith(`${BASE}sw.js`))
      body = Buffer.from(body.toString().replace(/const BUILD = "[^"]*";/, `const BUILD = "${state.build}";`));
    res.writeHead(upstream.status, {
      "content-type": upstream.headers.get("content-type") ?? "application/octet-stream",
      "cache-control": "no-store",
    });
    res.end(body);
  });
  await new Promise((resolve) => server.listen(0, "localhost", resolve));
  return { state, url: `http://localhost:${server.address().port}${BASE}`, close: () => server.close() };
}
test.beforeEach(async ({ page }) => watch(page));
test.afterEach(async ({ page }, info) => expectNoProblems(page, info));

/** Opens the site and waits until the worker controls it. */
async function installed(page, hash = "./") {
  await page.goto(hash);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}
const cacheNames = (page) => page.evaluate(() => caches.keys());
const desktopOnly = (name) => test.skip(name !== "desktop", "one browser is enough for the worker's lifecycle");

test("the manifest is valid for this base path, and every icon it names is served", async ({ page, request }) => {
  await page.goto("./");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBe(`${BASE}manifest.json`);
  const res = await request.get(href);
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m).toMatchObject({ name: "Premier League Hub", display: "standalone", start_url: "./", scope: "./" });
  expect(m.short_name.length).toBeLessThanOrEqual(12);
  const purposes = m.icons.map((i) => `${i.sizes}:${i.purpose}`);
  expect(purposes).toEqual(expect.arrayContaining(["192x192:any", "512x512:any", "512x512:maskable"]));
  for (const icon of m.icons) {
    const r = await request.get(new URL(icon.src, new URL(href, page.url())).toString());
    expect(r.status(), icon.src).toBe(200);
    expect(r.headers()["content-type"]).toContain("image/png");
  }
  // start_url and scope resolve to the site's own base.
  expect(new URL(m.start_url, new URL(href, page.url())).pathname).toBe(BASE);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    `${BASE}icons/apple-touch-icon.png`,
  );
});

test("first install: registers at the base path, saves the shell, and never saves data or version.json", async ({
  page,
}, info) => {
  desktopOnly(info.project.name);
  await installed(page);
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).scope);
  expect(scope).toBe(new URL(BASE, page.url()).toString());
  const names = await cacheNames(page);
  expect(names.filter((n) => n.startsWith("plh-shell-"))).toHaveLength(1);
  expect(names.every((n) => n.startsWith("plh-"))).toBe(true);
  // Visit a lazy page and the data it loads, then see what was saved.
  await page.goto("./#/status");
  await expect(page.getByRole("heading", { level: 1, name: "Data status" })).toBeVisible();
  const urls = await page.evaluate(async () => {
    const out = [];
    for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) out.push(r.url);
    return out;
  });
  expect(urls.length).toBeGreaterThan(5);
  expect(urls.filter((u) => /\/data\/|version\.json|sw\.js|espn/.test(u))).toEqual([]);
  expect(urls.some((u) => u.endsWith(BASE))).toBe(true);
  expect(urls.some((u) => u.endsWith("manifest.json"))).toBe(true);
});

/** Uncaught errors on the page, which the offline tests check even though they allow failed-request console noise. */
const uncaught = (page) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
};
const offlineBar = (page) => page.getByRole("status").filter({ hasText: "You’re offline" });

const scoreboard = JSON.parse(readFileSync(new URL("./fixtures/scoreboard.json", import.meta.url), "utf8"));
/** The recorded gameweek with Fulham at Man City in play, 1-0. */
function withLive() {
  const live = structuredClone(scoreboard);
  const comp = live.events.find((e) => e.shortName === "FUL @ MNC").competitions[0];
  Object.assign(comp.status.type, { state: "in", completed: false });
  comp.status.displayClock = "63'";
  comp.competitors.find((c) => c.homeAway === "home").score = "1";
  comp.competitors.find((c) => c.homeAway === "away").score = "0";
  return live;
}

test("offline boot: the saved site opens, says it is offline, and key screens visited before still open", async ({
  page,
  context,
}, info) => {
  desktopOnly(info.project.name);
  info.annotations.push({ type: "expects-console-errors" }); // blocked crest images and the like
  const errors = uncaught(page);
  await installed(page);
  // Visit what will be opened offline, so its code and data are saved.
  const screens = ["./#/table", `./#/club/${RECORDED.club}`, "./#/fpl?view=planner", "./"];
  for (const s of screens) {
    await page.goto(s);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
  }
  await page.waitForFunction(() => localStorage.getItem("plh-cache-v9") !== null);
  await context.setOffline(true);
  await page.reload();
  await expect(offlineBar(page)).toBeVisible();
  await expect(page.getByText(/· saved copy/).first()).toBeVisible();
  for (const s of screens) {
    await page.goto(s);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(offlineBar(page)).toBeVisible();
  }
  expect(errors).toEqual([]);
  // Coming back online clears the bar and refreshes.
  await context.setOffline(false);
  await expect(offlineBar(page)).toHaveCount(0);
});

test("a match in play is LIVE online, and its saved copy is never LIVE offline", async ({ page, context }, info) => {
  desktopOnly(info.project.name);
  info.annotations.push({ type: "expects-console-errors" });
  const errors = uncaught(page);
  await page.route(/\/scoreboard\?dates=/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(withLive()) }),
  );
  await installed(page, "./#/matches");
  await expect(page.getByText(/^LIVE/).first()).toBeVisible();
  await page.waitForFunction(() => localStorage.getItem("plh-cache-v9") !== null);
  await context.setOffline(true);
  await page.reload();
  await expect(offlineBar(page)).toBeVisible();
  await expect(page.getByText(/live scores are unavailable|saved copy/i).first()).toBeVisible();
  await expect(page.getByText(/^LIVE/)).toHaveCount(0);
  await expect(page.getByText(/live now/i)).toHaveCount(0);
  expect(errors).toEqual([]);
  // Back online it is live again, from fresh data.
  await context.setOffline(false);
  await expect(page.getByText(/^LIVE/).first()).toBeVisible();
});

test("a new build waits until the visitor presses Reload, then takes over and removes the old shell", async ({
  page,
  baseURL,
}, info) => {
  desktopOnly(info.project.name);
  const site = await releasable(new URL(baseURL).origin);
  try {
    await installed(page, site.url);
    const before = (await cacheNames(page)).find((n) => n.startsWith("plh-shell-"));
    site.state.build = "e2e-next-build";
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await expect(page.getByText("A new version of this site is available.")).toBeVisible();
    // Not forced: still the old shell, still the same page.
    expect((await cacheNames(page)).sort()).toEqual([before, "plh-shell-e2e-next-build"].sort());
    const button = page.getByRole("button", { name: "Reload" });
    expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await axeClean(page);
    await Promise.all([page.waitForEvent("load"), button.click()]);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await expect.poll(() => cacheNames(page)).toEqual(["plh-shell-e2e-next-build"]);
    await expect(page.getByText("A new version of this site is available.")).toHaveCount(0);
  } finally {
    site.close();
  }
});

test("clearing saved copies keeps every preference, rebuilds the shell, and says what it did", async ({
  page,
}, info) => {
  desktopOnly(info.project.name);
  await installed(page);
  await page.evaluate(() => {
    localStorage.setItem("plh-follows-v1", JSON.stringify({ version: 1, clubs: [], players: [], homeMode: "league" }));
    localStorage.setItem("plh-theme", "dark");
    localStorage.setItem("plh-fpl-squad-v1", '{"keep":true}');
    localStorage.setItem("other-project-key", "keep");
  });
  await page.goto("./#/status");
  await expect(page.getByRole("heading", { name: "Offline use and saved copies" })).toBeVisible();
  await expect(page.getByText("Saved: the site opens without a connection.")).toBeVisible();
  const clear = page.getByRole("button", { name: "Clear saved copies" });
  expect((await clear.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await clear.click();
  await expect(
    page.getByText(/Cleared \d+ saved files? and \d+ saved data cop(y|ies)\. Your choices were kept\./),
  ).toBeVisible();
  expect(
    await page.evaluate(() => ({
      theme: localStorage.getItem("plh-theme"),
      follows: localStorage.getItem("plh-follows-v1"),
      squad: localStorage.getItem("plh-fpl-squad-v1"),
      other: localStorage.getItem("other-project-key"),
    })),
  ).toMatchObject({ theme: "dark", squad: '{"keep":true}', other: "keep" });
  // The worker is registered afresh and saves the shell again.
  await expect.poll(() => cacheNames(page), { timeout: 15_000 }).toEqual([expect.stringMatching(/^plh-shell-/)]);
});

test("a browser without service workers still works as a normal website, and says so", async ({ page }) => {
  await page.addInitScript(() => {
    delete Navigator.prototype.serviceWorker;
  });
  await page.goto("./#/status");
  await expect(page.getByRole("heading", { level: 1, name: "Data status" })).toBeVisible();
  await expect(page.getByText(/can’t keep the site for offline use/)).toBeVisible();
  expect(await page.evaluate(() => "serviceWorker" in navigator)).toBe(false);
  await page.goto("./#/table");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("the offline settings fit and pass axe at this width", async ({ page }) => {
  await page.goto("./#/status");
  await expect(page.getByRole("heading", { name: "Offline use and saved copies" })).toBeVisible();
  await noOverflow(page);
  await axeClean(page);
});

test("the offline bar fits and passes axe, in both themes, at every width", async ({ page, context }, info) => {
  info.annotations.push({ type: "expects-console-errors" });
  await installed(page);
  await context.setOffline(true);
  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.reload();
    await expect(page.getByRole("status").filter({ hasText: "You’re offline" })).toBeVisible();
    await noOverflow(page);
    await axeClean(page);
  }
  await context.setOffline(false);
});
