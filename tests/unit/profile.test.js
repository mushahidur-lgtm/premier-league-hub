import { describe, expect, it } from "vitest";
import { profileCards, recentTotals, standout, trend, trendKeys } from "../../src/lib/profile.js";

const game = (id, stats, result = "W") => ({ eventId: String(id), stats, result });
const value = (cards, key) => cards.find((c) => c.key === key)?.value;

describe("profile cards", () => {
  const outfield = { group: "Midfielders", stats: { appearances: 10, subIns: 2, totalGoals: 3, goalAssists: 0 } };

  it("derives starts and per-90 figures, and leaves what isn't given as null", () => {
    const cards = profileCards(outfield, { minutes: 900, starts: 8 });
    expect(value(cards, "starts")).toBe(8);
    expect(value(cards, "goalsPer90")).toBe(0.3);
    expect(value(cards, "assistsPer90")).toBe(0);
    expect(value(cards, "totalShots")).toBeNull();
    // Every figure the profile showed before the redesign is still there.
    for (const key of ["foulsSuffered", "foulsCommitted", "offsides", "yellowCards", "redCards"])
      expect(cards.map((c) => c.key)).toContain(key);
    expect(value(profileCards(outfield, null), "goalsPer90")).toBeNull();
    expect(value(profileCards(null, null), "starts")).toBeNull();
  });

  it("gives a goalkeeper goalkeeping figures; no share of saves without a shot faced", () => {
    const keeper = { group: "Goalkeepers", stats: { appearances: 2, subIns: 0, saves: 3, shotsFaced: 4 } };
    const cards = profileCards(keeper, null);
    expect(value(cards, "savePct")).toBe("75%");
    expect(cards.map((c) => c.key)).not.toContain("totalGoals");
    expect(value(profileCards({ ...keeper, stats: { saves: 0, shotsFaced: 0 } }, null), "savePct")).toBeNull();
    expect(trendKeys(true).map(([k]) => k)).toContain("saves");
  });
});

describe("recent form", () => {
  const newestFirst = [
    game(3, { totalGoals: 2, goalAssists: 1 }),
    game(2, { totalGoals: null, goalAssists: 0 }, "L"),
    game(1, { totalGoals: 0, goalAssists: 0 }, "D"),
  ];

  it("charts oldest first and keeps a missing figure missing, not zero", () => {
    const t = trend(newestFirst, "totalGoals");
    expect(t.points.map((p) => p.value)).toEqual([0, null, 2]);
    expect(t).toMatchObject({ max: 2, total: 2, missing: 1 });
  });

  it("draws nothing from fewer than two figures", () => {
    expect(trend(newestFirst.slice(0, 1), "totalGoals")).toBeNull();
    expect(trend(newestFirst, "saves")).toBeNull();
  });

  it("totals only complete figures", () => {
    const r = recentTotals(newestFirst, ["totalGoals", "goalAssists"]);
    expect(r).toEqual({ played: 3, results: ["D", "L", "W"], totals: { totalGoals: null, goalAssists: 1 } });
    expect(recentTotals([], ["totalGoals"]).totals.totalGoals).toBeNull();
  });

  it("marks goal involvements, and for a keeper only a match with none conceded", () => {
    expect(standout(newestFirst[0], false)).toBe("2 goals, 1 assist");
    expect(standout(newestFirst[2], false)).toBeNull();
    expect(standout(game(4, { goalsConceded: 0 }), true)).toBe("None conceded");
    expect(standout(game(5, { goalsConceded: null }), true)).toBeNull();
  });
});
