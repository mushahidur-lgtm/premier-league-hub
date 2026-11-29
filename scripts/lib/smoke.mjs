// @ts-check
/**
 * Judges what a freshly deployed site serves. Pure; scripts/smoke.mjs does the fetching.
 * An error means the deploy is broken. A warning means the site works but the data pipeline had trouble.
 */

/** The data files every deploy must serve, with the list each must not leave empty. */
export const DATA_FILES = /** @type {const} */ ({
  "news.json": "items",
  "meta.json": "feeds",
  "league.json": "fixtures",
  "stats.json": null,
  "fpl.json": "players",
});

/**
 * @param {{ expected: string | null, version: any, files: Record<string, any> }} served `files` holds each data
 *   file's parsed JSON, or null when it couldn't be fetched or parsed
 * @returns {{ errors: string[], warnings: string[] }}
 */
export function judgeDeploy({ expected, version, files }) {
  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} */
  const warnings = [];
  if (!version?.build) errors.push("version.json is missing or has no build id");
  else if (expected && version.build !== expected)
    errors.push(`the live build is ${version.build}, not this commit (${expected})`);
  for (const [name, list] of Object.entries(DATA_FILES)) {
    const data = files[name];
    if (!data || typeof data !== "object") errors.push(`data/${name} is missing or not JSON`);
    else if (list && !(Array.isArray(data[list]) && data[list].length)) {
      // A part league.json couldn't get is listed in `missing`: degraded, not broken.
      const listed = Array.isArray(data.missing) && data.missing.length;
      (listed ? warnings : errors).push(`data/${name} has no ${list}`);
    }
  }
  const meta = files["meta.json"];
  if (meta?.status === "degraded")
    warnings.push(`the data pipeline reports "degraded": ${(meta.problems ?? []).join("; ") || "no detail"}`);
  for (const name of ["league.json", "stats.json", "fpl.json"]) {
    const data = files[name];
    if (data?.missing?.length) warnings.push(`data/${name} is missing: ${data.missing.join(", ")}`);
    if (data?.carriedOver === true || data?.carriedOver?.length)
      warnings.push(`data/${name} was carried over from the previous deploy`);
  }
  return { errors, warnings };
}
