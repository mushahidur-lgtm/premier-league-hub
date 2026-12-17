// @ts-check
/**
 * Judges what a deployed site serves. Pure; scripts/smoke.mjs does the fetching.
 *
 * An error means broken: the wrong build, a file that should be there and isn't, a file that fails the same
 * schema checks the pipeline runs, news below the health floor, or data nobody has refreshed for a day.
 * A warning means degraded but usable: the site works and says so on #/status.
 */
import { CLUBS } from "../../src/config/clubs.js";
import {
  MIN_ITEMS,
  validateArchiveIndex,
  validateFpl,
  validateLeague,
  validateMeta,
  validateNews,
  validateStats,
} from "./validate-data.mjs";

/** The data files a deploy serves, with the list each must not leave empty. */
export const DATA_FILES = /** @type {const} */ ({
  "news.json": "items",
  "meta.json": "feeds",
  "league.json": "fixtures",
  "stats.json": "seasons",
  "fpl.json": "players",
  "archive/index.json": "seasons",
});

/**
 * Files the pipeline may leave out when their source fails and the live site has no earlier copy; meta.json says
 * so with `asOf: null`. Name → meta.json's block for it.
 */
const OPTIONAL = /** @type {Record<string, string>} */ ({
  "league.json": "league",
  "stats.json": "stats",
  "fpl.json": "fpl",
  "archive/index.json": "archive",
});

const clubSlugs = new Set(CLUBS.map((c) => c.slug));
/** @type {Record<string, (data: any) => string[]>} */
const VALIDATORS = {
  "news.json": (d) => validateNews(d, { clubSlugs }),
  "meta.json": validateMeta,
  "league.json": (d) => validateLeague(d, { clubSlugs }),
  "stats.json": (d) => validateStats(d, { clubSlugs }),
  "fpl.json": (d) => validateFpl(d, { clubSlugs }),
  "archive/index.json": validateArchiveIndex,
};

const HOUR = 3600e3;
/** Two missed 4-hourly runs: the same point the site calls data delayed. */
export const DELAYED_AFTER_MS = 10 * HOUR;
/** A day with no refresh: the pipeline has stopped. */
export const BROKEN_AFTER_MS = 24 * HOUR;

/**
 * @param {{ expected: string | null, version: any, files: Record<string, any>, now?: number,
 *   since?: number | null, shell?: { worker: string | null, manifest: any } | null }} served `files` holds each
 *   data file's parsed JSON, or null when it couldn't be fetched or parsed; `since` is when this pipeline was
 *   created, if in one; `shell` is the service worker's text and the parsed manifest, when they were fetched
 * @returns {{ errors: string[], warnings: string[] }}
 */
export function judgeDeploy({ expected, version, files, now = Date.now(), since = null, shell = null }) {
  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} */
  const warnings = [];
  if (!version?.build) errors.push("version.json is missing or has no build id");
  else if (expected && version.build !== expected)
    errors.push(`the live build is ${version.build}, not this commit (${expected})`);

  if (shell) errors.push(...judgeShell(shell, version?.build ?? expected));

  const meta = files["meta.json"];
  for (const [name, list] of Object.entries(DATA_FILES)) {
    const data = files[name];
    if (!data || typeof data !== "object") {
      const block = OPTIONAL[name];
      if (block && meta?.[block] && meta[block].asOf === null)
        warnings.push(`data/${name} was not written: its source failed and there was no earlier copy`);
      else errors.push(`data/${name} is missing or not JSON`);
      continue;
    }
    const invalid = VALIDATORS[name](data);
    if (invalid.length) {
      errors.push(`data/${name} fails its schema check: ${invalid.slice(0, 3).join("; ")}`);
      continue;
    }
    if (!(Array.isArray(data[list]) && data[list].length)) {
      // A part league.json couldn't get is listed in `missing`: degraded, not broken.
      const listed = Array.isArray(data.missing) && data.missing.length;
      (listed ? warnings : errors).push(`data/${name} has no ${list}`);
    } else if (name === "news.json" && data.items.length < MIN_ITEMS)
      errors.push(`data/news.json has ${data.items.length} stories (at least ${MIN_ITEMS} expected)`);
    if (data.missing?.length) warnings.push(`data/${name} is missing: ${data.missing.join(", ")}`);
    if (data.carriedOver === true || data.carriedOver?.length)
      warnings.push(`data/${name} was carried over from the previous deploy`);
  }

  if (meta?.status === "degraded")
    warnings.push(`the data pipeline reports "degraded": ${(meta.problems ?? []).join("; ") || "no detail"}`);

  const at = Date.parse(meta?.generatedAt);
  if (!Number.isNaN(at)) {
    const age = now - at;
    const hours = Math.floor(age / HOUR);
    if (age > BROKEN_AFTER_MS) errors.push(`the data was last refreshed ${hours} hours ago`);
    else if (age > DELAYED_AFTER_MS) warnings.push(`the data was last refreshed ${hours} hours ago`);
    if (since != null && at < since) warnings.push("the data being served is older than this pipeline");
  }
  return { errors, warnings };
}

/**
 * The installable side of a deploy: sw.js is served and carries this build's id (a worker from another build would
 * keep an old app shell), and the manifest names the site and its icons.
 * @param {{ worker: string | null, manifest: any }} shell @param {string | null | undefined} build
 */
export function judgeShell({ worker, manifest }, build) {
  /** @type {string[]} */
  const errors = [];
  if (!worker) errors.push("sw.js is missing: the site cannot work offline");
  else if (build && !worker.includes(JSON.stringify(build)))
    errors.push("sw.js is from a different build than version.json");
  const sizes = new Set((manifest?.icons ?? []).map((/** @type {any} */ i) => i?.sizes));
  if (!manifest || typeof manifest !== "object") errors.push("manifest.json is missing or not JSON");
  else if (!manifest.name || !manifest.start_url || !sizes.has("192x192") || !sizes.has("512x512"))
    errors.push("manifest.json lacks a name, a start_url or the 192 and 512 px icons");
  return errors;
}
