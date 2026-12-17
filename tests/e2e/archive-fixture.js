// Synthetic archive files for tests: invented clubs and players, valid by scripts/lib/validate-data.mjs. Nothing here
// comes from ESPN, so no season data is committed with the tests.
import { buildIndex, reconcile, tally } from "../../scripts/lib/archive.mjs";

const NAMES = [
  "Ashford Albion",
  "Brookhaven Town",
  "Cobalt Rovers",
  "Dunmore United",
  "Eastvale City",
  "Fernwick Athletic",
  "Glenrock Wanderers",
  "Harbourside",
  "Ironbridge Town",
  "Juniper Park",
  "Kestrel Albion",
  "Lakemoor City",
  "Marlowe United",
  "Northgate",
  "Oakridge Rovers",
  "Pinecroft Town",
  "Quarry Hill",
  "Ravensworth",
  "Stonebridge Athletic",
  "Thornfield",
];

/**
 * One complete season of 380 matches between the 20 invented clubs. `deducted`: club 3 had 4 points taken and ESPN
 * recorded it; `silent`: club 5's points are 6 short with no deduction recorded; `leaders`: the status.
 * @param {number} year
 * @param {{ deducted?: boolean, silent?: boolean, leaders?: "checked" | "unchecked" | "rejected" | "none",
 *   fromSchedules?: number }} [o]
 */
export function makeSeason(year, { deducted = false, silent = false, leaders = "checked", fromSchedules = 0 } = {}) {
  const clubs = NAMES.map((name, i) => ({
    id: String(9001 + i),
    name,
    short: name.split(" ")[0],
    abbr: name.slice(0, 3).toUpperCase(),
  }));
  const results = [];
  let n = 0;
  for (let h = 0; h < 20; h++)
    for (let a = 0; a < 20; a++) {
      if (h === a) continue;
      const at = new Date(Date.UTC(year, 7, 10, 14) + Math.floor(n * 0.7 * 864e5) + (n % 3) * 3600e3);
      results.push([at.toISOString().slice(0, 16) + "Z", h, a, (h * 3 + a * 7 + year) % 4, (h * 5 + a + year) % 3]);
      n++;
    }
  results.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1]));
  const t = tally(results, 20);
  const rows = t.map((x, i) => {
    const ded = deducted && i === 3 ? 4 : 0;
    const skew = silent && i === 5 ? 6 : 0;
    return { club: i, pos: 0, ...x, pts: x.w * 3 + x.d - ded - skew, ded };
  });
  rows.sort((p, q) => q.pts - p.pts || q.gf - q.ga - (p.gf - p.ga) || q.gf - p.gf || p.club - q.club);
  rows.forEach((r, i) => (r.pos = i + 1));
  const table = rows.map(({ club, pos, gp, w, d, l, gf, ga, pts, ded }) => ({
    club,
    pos,
    gp,
    w,
    d,
    l,
    gf,
    ga,
    pts,
    ded,
  }));
  const flags = reconcile(table, results, clubs);
  const list = (offset) =>
    Array.from({ length: 8 }, (_, i) => ({
      id: String(70000 + offset + i),
      name: `Player ${String.fromCharCode(65 + i)}${offset}`,
      club: i % 4 === 0 ? null : (i * 3) % 20,
      value: 24 - i * 2,
      apps: 30 + i,
    }));
  return {
    version: 1,
    year,
    label: `${year}-${String((year + 1) % 100).padStart(2, "0")}`,
    builtAt: "2026-11-18T12:00:00.000Z",
    source: "ESPN",
    clubs,
    table,
    results,
    leaders: leaders === "checked" || leaders === "unchecked" ? { goals: list(0), assists: list(100) } : null,
    coverage: {
      expected: 380,
      results: 380,
      fromSchedules,
      ignored: { shells: fromSchedules, unplayed: 3, foreign: 0, duplicates: 0 },
      conflicts: 0,
      tableAgrees: !flags.some((f) => f.kind === "results"),
      leaders,
      leadersNote: leaders === "rejected" ? "ESPN lists Player A0 with 60 goals, more than a season has games" : null,
    },
    flags,
  };
}

/** The three seasons the e2e and component tests use: clean, with notes, and with rejected scorers. */
export const FIXTURE_SEASONS = {
  2025: () => makeSeason(2025),
  2009: () => makeSeason(2009, { deducted: true, silent: true, fromSchedules: 2, leaders: "unchecked" }),
  2002: () => makeSeason(2002, { leaders: "rejected" }),
};

export const fixtureFiles = () => Object.values(FIXTURE_SEASONS).map((make) => make());
export const fixtureIndex = () => buildIndex(fixtureFiles(), new Date("2026-11-18T12:00:00.000Z"));
