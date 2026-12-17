// Synthetic ESPN athlete-season statistics for the comparison tests. SYNTHETIC: the invented figures below sit on top
// of the recorded season (tests/e2e/fixtures/athlete-season.json), so a re-recording cannot change what the tests
// assert. They are not ESPN's figures for any real player.
//
// `full`: a regular outfield player with every group tracked. `untracked`: the same player's season with the
// defending group left at zero, as ESPN does for figures it did not track.

/** ESPN's response shape: categories of named stats. @param {object} recorded @param {Record<string, Record<string, number>>} byCategory */
function withStats(recorded, byCategory) {
  const out = structuredClone(recorded);
  for (const [category, stats] of Object.entries(byCategory)) {
    let cat = out.splits.categories.find((c) => c.name === category);
    if (!cat) out.splits.categories.push((cat = { name: category, stats: [] }));
    for (const [name, value] of Object.entries(stats)) {
      const hit = cat.stats.find((s) => s.name === name);
      if (hit) hit.value = value;
      else cat.stats.push({ name, value });
    }
  }
  return out;
}

const FULL = {
  general: { foulsCommitted: 35, foulsSuffered: 30 },
  defensive: { totalTackles: 80, effectiveTackles: 50, interceptions: 40, totalClearance: 30, blockedShots: 10 },
  offensive: {
    totalPasses: 1800,
    accuratePasses: 1500,
    totalLongBalls: 150,
    accurateLongBalls: 100,
    totalCrosses: 40,
    accurateCrosses: 10,
    shotAssists: 25,
  },
};

/** @param {object} recorded the recorded athlete-season.json */
export const syntheticSeasons = (recorded) => ({
  full: withStats(recorded, FULL),
  untracked: withStats(recorded, {
    general: { minutes: 1400, appearances: 20 },
    defensive: { totalTackles: 0, effectiveTackles: 0, interceptions: 0, totalClearance: 0, blockedShots: 0 },
    offensive: {
      totalGoals: 9,
      goalAssists: 6,
      totalShots: 50,
      shotsOnTarget: 20,
      totalPasses: 600,
      accuratePasses: 450,
    },
  }),
});
