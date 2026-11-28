// Shared by the spec files: the accessibility and layout checks, and a guard that fails a test on any console
// error, uncaught exception, broken image, failed same-origin request or request to an unexpected host.
import { expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mockAll } from "./mock.js";

/** Hosts the site is allowed to call (CLAUDE.md "Data"); everything is answered from fixtures. */
const ALLOWED = [
  "localhost",
  "site.api.espn.com",
  "site.web.api.espn.com",
  "sports.core.api.espn.com",
  "a.espncdn.com",
];

export const axeClean = async (page) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
};

export const noOverflow = async (page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

/**
 * Every image on the page can be loaded and decoded. Lazy images are made eager first: under the fixed test
 * clock they are not reliably requested, and one not yet requested looks the same as a broken one.
 */
export const noBrokenImages = async (page) =>
  expect(
    await page.evaluate(async () => {
      const images = [...document.images];
      for (const i of images) i.loading = "eager";
      const results = await Promise.all(
        images.map((i) =>
          i.decode().then(
            () => null,
            () => (i.isConnected ? i.src : null),
          ),
        ),
      );
      return results.filter(Boolean);
    }),
  ).toEqual([]);

const watched = new WeakMap();

/** Mocks every request and records problems; call from beforeEach. */
export async function watch(page) {
  const problems = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.protocol.startsWith("http") && !ALLOWED.includes(url.hostname)) problems.push(`unexpected call: ${url}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 400 && new URL(r.url()).hostname === "localhost") problems.push(`${r.status()} ${r.url()}`);
  });
  watched.set(page, problems);
  await mockAll(page);
}

/** Call from afterEach. A test that provokes errors on purpose annotates itself "expects-console-errors". */
export function expectNoProblems(page, info) {
  if (info.annotations.some((a) => a.type === "expects-console-errors")) return;
  expect(watched.get(page) ?? []).toEqual([]); // nothing watched when the test was skipped
}
