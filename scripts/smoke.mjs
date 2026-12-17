// @ts-check
/**
 * Checks the live site after a deploy: this commit's build is the one served, and the data files load, pass
 * their schema checks and are recent. No browser and no dependencies. Exit 0: fine. Exit 2: working but the data
 * is degraded (a CI warning). Exit 1: broken.
 *   node scripts/smoke.mjs            (in CI, expects CI_COMMIT_SHORT_SHA; locally, any build)
 */
import { SITE_URL } from "../src/config/site.js";
import { DATA_FILES, judgeDeploy } from "./lib/smoke.mjs";

const expected = process.env.CI_COMMIT_SHORT_SHA || null;
// In a pipeline, the data served should be newer than the pipeline itself.
const since = Date.parse(process.env.CI_PIPELINE_CREATED_AT ?? "") || null;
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

/** @param {string} path */
async function getText(path) {
  try {
    const res = await fetch(`${SITE_URL}${path}?smoke=${Date.now()}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

const served = async () => ({
  version: await getJson("version.json"),
  meta: since ? await getJson("data/meta.json") : null,
});
/** Is the site still showing what it had before this pipeline? */
const behind = (/** @type {{ version: any, meta: any }} */ s) =>
  s.version?.build !== expected || (since != null && !(Date.parse(s.meta?.generatedAt) >= since));

let first = await served();
for (let i = 1; i < ATTEMPTS && expected && behind(first); i++) {
  await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
  first = await served();
}
const { version } = first;

const files = Object.fromEntries(
  await Promise.all(Object.keys(DATA_FILES).map(async (name) => [name, await getJson(`data/${name}`)])),
);
const shell = { worker: await getText("sw.js"), manifest: await getJson("manifest.json") };
const { errors, warnings } = judgeDeploy({ expected, version, files, since, shell });

console.log(`Checked ${SITE_URL} (build ${version?.build ?? "unknown"})`);
for (const w of warnings) console.log(`WARNING: ${w}`);
for (const e of errors) console.log(`ERROR: ${e}`);
if (!errors.length && !warnings.length) console.log("All good.");
process.exitCode = errors.length ? 1 : warnings.length ? 2 : 0;
