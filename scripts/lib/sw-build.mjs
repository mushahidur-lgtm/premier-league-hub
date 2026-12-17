// @ts-check
// Fills in the service worker template (src/sw/sw.js). Pure, so the unit tests build the same file the site ships.

/** Files outside the bundle that the shell keeps: paths under the site base. */
export const STATIC_SHELL = ["manifest.json", "icons/icon-192.png"];

/**
 * @param {string[]} names every file of the bundle, relative to the base ("assets/index-x.js", "index.html", …)
 * @returns {{ entry: string, precache: string[] }}
 */
export function shellFiles(names, entry) {
  const assets = names.filter(
    (n) =>
      n.startsWith("assets/") &&
      (n.endsWith(".js") || n.endsWith(".css") || /-latin-\d+-normal-[\w-]+\.woff2$/.test(n)),
  );
  return { entry, precache: ["", ...STATIC_SHELL, ...assets.sort()] };
}

/** @param {string} template @param {{ build: string, entry: string, precache: string[] }} p */
export function buildServiceWorker(template, { build, entry, precache }) {
  const out = template
    .replace('"__BUILD_ID__"', JSON.stringify(build))
    .replace('"__ENTRY__"', JSON.stringify(entry))
    .replace('["__PRECACHE__"]', JSON.stringify(precache));
  if (out.includes("__BUILD_ID__") || out.includes("__ENTRY__") || out.includes("__PRECACHE__"))
    throw new Error("sw.js template placeholder left unfilled");
  return out;
}
