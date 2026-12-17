// @ts-check
/**
 * Builds the historical archive from ESPN into public/data/archive/ (one file per completed season plus
 * index.json). Run once, locally or in a manual pipeline; the 4-hourly run only carries these files over.
 *   node scripts/build-archive.mjs                 every completed season from 2002-03
 *   node scripts/build-archive.mjs 2003 2009       just those seasons (the start year)
 *   node scripts/build-archive.mjs --out=tmp/archive
 * An existing file is replaced only when its season is listed. The index always describes the files present.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { buildIndex, seasonFile } from "./lib/archive.mjs";
import { buildArchive } from "./lib/archive-build.mjs";
import { validateArchiveSeason } from "./lib/validate-data.mjs";

const args = process.argv.slice(2);
const out = args.find((a) => a.startsWith("--out="))?.slice(6) ?? "public/data/archive";
const years = args.filter((a) => /^\d{4}$/.test(a)).map(Number);
const now = new Date();
// Seasons from 2002-03 to the one that started last year; one still in progress is reported as not built.
const lastYear = now.getUTCFullYear() - 1;

/** @param {string} url */
async function getJson(url) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          "user-agent": "premier-league-hub/1.0 (unofficial fan site; archive build)",
          accept: "application/json",
        },
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (attempt >= 2) throw err;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
}

const started = Date.now();
const built = await buildArchive({ years: years.length ? years : undefined, lastYear, now, getJson, log: console.log });
await mkdir(out, { recursive: true });
let bad = 0;
for (const f of built.files) {
  const invalid = validateArchiveSeason(f);
  if (invalid.length) {
    bad++;
    console.error(`${f.label}: fails validation, not written: ${invalid.slice(0, 3).join("; ")}`);
    continue;
  }
  await writeFile(join(out, seasonFile(f.year)), JSON.stringify(f));
}
// The index covers every valid season file in the folder, not only the ones built now.
const present = [];
for (const name of await readdir(out)) {
  if (!/^\d{4}\.json$/.test(name)) continue;
  const f = JSON.parse(await readFile(join(out, name), "utf8"));
  if (!validateArchiveSeason(f).length) present.push(f);
}
if (present.length) await writeFile(join(out, "index.json"), JSON.stringify(buildIndex(present, now)));
console.log(
  `${built.files.length - bad} built, ${built.failed.length} not built, ${present.length} in the index; ` +
    `${built.requests} requests in ${((Date.now() - started) / 1000).toFixed(1)} s`,
);
for (const f of built.failed) console.log(`  ${f.year}: ${f.error}`);
process.exitCode = bad || (built.failed.length && !built.files.length) ? 1 : 0;
