// @ts-check
/**
 * Checks the live site after a deploy: this commit's build is the one served, and the data files load.
 * No browser and no dependencies. Exit 0: fine. Exit 2: working but the data is degraded (a CI warning).
 * Exit 1: broken.
 *   node scripts/smoke.mjs            (in CI, expects CI_COMMIT_SHORT_SHA; locally, any build)
 */
import { SITE_URL } from "../src/config/site.js";
import { DATA_FILES, judgeDeploy } from "./lib/smoke.mjs";

const expected = process.env.CI_COMMIT_SHORT_SHA || null;
// Pages can serve the previous files for a while after the deploy job ends.
const ATTEMPTS = expected ? 12 : 1;
const WAIT_MS = 15_000;

/** @param {string} path */
async function getJson(path) {
  try {
    const res = await fetch(`${SITE_URL}${path}?smoke=${Date.now()}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

let version = await getJson("version.json");
for (let i = 1; i < ATTEMPTS && expected && version?.build !== expected; i++) {
  await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
  version = await getJson("version.json");
}

const files = Object.fromEntries(
  await Promise.all(Object.keys(DATA_FILES).map(async (name) => [name, await getJson(`data/${name}`)])),
);
const { errors, warnings } = judgeDeploy({ expected, version, files });

console.log(`Checked ${SITE_URL} (build ${version?.build ?? "unknown"})`);
for (const w of warnings) console.log(`WARNING: ${w}`);
for (const e of errors) console.log(`ERROR: ${e}`);
if (!errors.length && !warnings.length) console.log("All good.");
process.exitCode = errors.length ? 1 : warnings.length ? 2 : 0;
