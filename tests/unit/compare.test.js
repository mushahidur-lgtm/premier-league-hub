import { describe, expect, it } from "vitest";
import {
  applyMinimum,
  archiveGoals,
  compareGroup,
  groupFigures,
  MIN_MINUTES,
  positionWarning,
  seasonLabel,
  seasonOptions,
  summaryNotes,
  yearOf,
} from "../../src/lib/compare.js";

/** A season's figures as parseAthleteSeason returns them; only what a test sets, the rest null. */
const figures = (o = {}) => ({
  apps: null,
  minutes: null,
  goals: null,
  assists: null,
  shots: null,
  shotsOnTarget: null,
  shotAssists: null,
  passes: null,
  passesAccurate: null,
  longBalls: null,
  longBallsAccurate: null,
  crosses: null,
  crossesAccurate: null,
  tackles: null,
  tacklesWon: null,
  interceptions: null,
  clearances: null,
  blockedShots: null,
  foulsCommitted: null,
  saves: null,
  goalsConceded: null,
  cleanSheets: null,
  shotsFaced: null,
  yellowCards: null,
  redCards: null,
  ...o,
});
const row = (rows, key) => rows.find((r) => r.key === key);
const player = (name, position, f) => ({ name, position, figures: f });

describe("season helpers", () => {
  it("labels seasons and reads the first year", () => {
    expect(seasonLabel(2025)).toBe("2025-26");
    expect(seasonLabel(1999)).toBe("1999-00");
    expect(yearOf("2026-27")).toBe(2026);
    expect(yearOf(null)).toBeNull();
  });
  it("offers the current season once, then the archive, newest first", () => {
    const archived = [
      { year: 2024, label: "2024-25" },
      { year: 2025, label: "2025-26" },
    ];
    expect(seasonOptions(2026, archived).map((s) => s.year)).toEqual([2026, 2025, 2024]);
    expect(seasonOptions(2025, archived).map((s) => s.year)).toEqual([2025, 2024]);
    expect(seasonOptions(null, archived).map((s) => s.year)).toEqual([2025, 2024]);
  });
});

describe("per-90 and percentage rules", () => {
  it("shows per-90 rates only from the minimum minutes", () => {
    const enough = groupFigures("attack", figures({ minutes: 900, goals: 9, shots: 40 }), "Forwards");
    expect(row(enough.rows, "goalsPer90").value).toBe(0.9);
    const short = groupFigures("attack", figures({ minutes: MIN_MINUTES - 1, goals: 9, shots: 40 }), "Forwards");
    expect(row(short.rows, "goalsPer90").value).toBeNull();
    expect(row(short.rows, "goals").value).toBe(9);
    expect(short.belowMinimum).toBe(true);
  });
  it("needs enough attempts for a percentage and never divides by zero", () => {
    const few = groupFigures("attack", figures({ minutes: 900, shots: 10, shotsOnTarget: 5 }), "Forwards");
    expect(row(few.rows, "shotAccuracy").value).toBeNull();
    const many = groupFigures("attack", figures({ minutes: 900, shots: 40, shotsOnTarget: 14 }), "Forwards");
    expect(row(many.rows, "shotAccuracy").value).toBe(35);
  });
  it("treats a group ESPN left at zero for a regular player as unavailable, not zero", () => {
    const g = groupFigures(
      "defending",
      figures({ minutes: 2000, tackles: 0, interceptions: 0, clearances: 0, blockedShots: 0, foulsCommitted: 0 }),
      "Defenders",
    );
    expect(g.status).toBe("untracked");
    expect(g.rows.every((r) => r.value === null)).toBe(true);
    // The same zeros for a player with few minutes are just a small sample, not "untracked".
    expect(groupFigures("defending", figures({ minutes: 90, tackles: 0 }), "Defenders").status).toBe("ok");
  });
  it("tells a group ESPN didn't send apart from one it left at zero", () => {
    const blank = groupFigures("defending", figures({ minutes: 2000 }), "Defenders");
    expect(blank.status).toBe("unprovided");
    expect(blank.rows.every((r) => r.value === null)).toBe(true);
    const text = compareGroup(
      "defending",
      player("Old", "Defenders", figures({ minutes: 2000 })),
      player("Old", "Defenders", figures({ minutes: 2000 })),
      "2008-09",
    ).notes[0].text;
    expect(text).toBe("ESPN doesn’t provide defending figures for Old for 2008-09, so they are shown as “–”.");
    expect(text).not.toMatch(/zero/);
  });
  it("keeps a real zero where the group was tracked", () => {
    const g = groupFigures(
      "defending",
      figures({ minutes: 2000, tackles: 30, interceptions: 0, clearances: 4 }),
      "Defenders",
    );
    expect(g.status).toBe("ok");
    expect(row(g.rows, "interceptions").value).toBe(0);
  });
  it("treats zero shots faced as not recorded, so no save percentage", () => {
    const g = groupFigures(
      "keeping",
      figures({ minutes: 3000, saves: 60, goalsConceded: 26, shotsFaced: 0 }),
      "Goalkeepers",
    );
    expect(row(g.rows, "shotsFaced").value).toBeNull();
    expect(row(g.rows, "saveRate").value).toBeNull();
    expect(row(g.rows, "saves").value).toBe(60);
  });
  it("shows goalkeeping figures for goalkeepers only, and none when ESPN has no season", () => {
    expect(groupFigures("keeping", figures({ minutes: 900, saves: 30 }), "Defenders").status).toBe("not-keeper");
    expect(groupFigures("keeping", null, "Goalkeepers").status).toBe("none");
  });
});

describe("compareGroup", () => {
  const striker = player(
    "Striker",
    "Forwards",
    figures({ minutes: 2700, goals: 18, assists: 3, shots: 90, shotsOnTarget: 45 }),
  );
  const winger = player(
    "Winger",
    "Forwards",
    figures({ minutes: 1350, goals: 9, assists: 7, shots: 50, shotsOnTarget: 20 }),
  );

  it("marks the better side per row, with lower-is-better for conceded and fouls", () => {
    const { rows } = compareGroup("attack", striker, winger, "2025-26");
    expect(row(rows, "goals").better).toBe("a");
    expect(row(rows, "assists").better).toBe("b");
    const d = compareGroup(
      "defending",
      player("A", "Defenders", figures({ minutes: 2000, tackles: 40, interceptions: 10, foulsCommitted: 30 })),
      player("B", "Defenders", figures({ minutes: 2000, tackles: 40, interceptions: 10, foulsCommitted: 20 })),
      "2025-26",
    );
    expect(row(d.rows, "foulsCommitted").better).toBe("b");
  });
  it("warns about different minutes and compares per 90 like with like", () => {
    const { rows, notes } = compareGroup("attack", striker, winger, "2025-26");
    expect(notes.some((n) => /Minutes differ a lot/.test(n.text))).toBe(true);
    expect(row(rows, "goalsPer90").a).toBe(0.6);
    expect(row(rows, "goalsPer90").b).toBe(0.6);
    expect(row(rows, "goalsPer90").better).toBeNull();
  });
  it("names a player below the minutes rule", () => {
    const sub = player("Sub", "Forwards", figures({ minutes: 200, goals: 2, shots: 5 }));
    const { notes } = compareGroup("attack", striker, sub, "2025-26");
    expect(notes.map((n) => n.text).join(" ")).toMatch(/Sub played 200 minutes in 2025-26\. Per-90 rates need 450/);
  });
  it("says so when ESPN has no figures for a season, and reports no data", () => {
    const none = player("Gone", "Forwards", null);
    const out = compareGroup("attack", none, none, "2003-04");
    expect(out.anyData).toBe(false);
    expect(out.notes[0].text).toBe("ESPN has no 2003-04 Premier League figures for Gone.");
  });
  it("warns across positions, and louder for a goalkeeper against an outfield player", () => {
    const defender = player("Back", "Defenders", figures({ minutes: 2000, tackles: 40 }));
    expect(compareGroup("defending", striker, defender, "2025-26").notes[0]).toMatchObject({ kind: "warn" });
    expect(positionWarning({ name: "A", position: "Goalkeepers" }, { name: "B", position: "Forwards" })).toMatch(
      /different jobs/,
    );
    expect(positionWarning({ name: "A", position: "Forwards" }, { name: "B", position: "Forwards" })).toBeNull();
    expect(positionWarning({ name: "A", position: null }, { name: "B", position: "Forwards" })).toBeNull();
  });
  it("explains an untracked group instead of showing zeros", () => {
    const blank = player("Blank", "Defenders", figures({ minutes: 1800, tackles: 0 }));
    const { notes, anyData } = compareGroup("defending", blank, blank, "2019-20");
    expect(anyData).toBe(false);
    expect(notes[0].text).toMatch(/recorded no defending figures for Blank in 2019-20 \(every one is zero over 1800/);
  });
});

describe("archive top scorers", () => {
  const season = {
    coverage: { leaders: "checked" },
    leaders: {
      goals: [
        { id: "1", name: "Top", club: 0, value: 25, apps: 38 },
        { id: "2", name: "Second", club: 1, value: 24, apps: 36 },
        { id: "3", name: "Tied", club: 2, value: 24, apps: 30 },
      ],
    },
  };
  it("gives the top scorer and the player's shared rank, and whether goals agree", () => {
    const out = archiveGoals(season, "3", 24);
    expect(out.top.name).toBe("Top");
    expect(out.entry).toEqual({ value: 24, rank: 2, agrees: true });
    expect(archiveGoals(season, "3", 22).entry.agrees).toBe(false);
    expect(archiveGoals(season, "3", null).entry.agrees).toBeNull();
    expect(archiveGoals(season, "99", 3).entry).toBeNull();
  });
  it("ignores leaders the archive itself rejected or never had", () => {
    expect(archiveGoals({ ...season, coverage: { leaders: "rejected" } }, "1", 25)).toBeNull();
    expect(archiveGoals({ ...season, coverage: { leaders: "none" }, leaders: null }, "1", 25)).toBeNull();
    expect(archiveGoals(null, "1", 25)).toBeNull();
  });
});

describe("the default view follows the same rules", () => {
  const rows = (minutes) => [
    { key: "minutes", label: "Minutes played", value: minutes, source: "FPL" },
    { key: "goals", label: "Goals", value: 2, source: "ESPN" },
    { key: "goalsPer90", label: "Goals per 90 minutes", value: 0.9, source: "derived" },
  ];
  it("nulls per-90 rows below the minimum, keeping totals", () => {
    const short = applyMinimum(rows(200));
    expect(short.find((r) => r.key === "goalsPer90").value).toBeNull();
    expect(short.find((r) => r.key === "goals").value).toBe(2);
    expect(applyMinimum(rows(MIN_MINUTES)).find((r) => r.key === "goalsPer90").value).toBe(0.9);
    expect(applyMinimum(rows(null)).find((r) => r.key === "goalsPer90").value).toBeNull();
  });
  it("warns across positions and names a player below the minimum", () => {
    const notes = summaryNotes(
      { name: "Keeper", position: "Goalkeepers", minutes: 3000 },
      { name: "Striker", position: "Forwards", minutes: 100 },
    );
    expect(notes[0]).toMatchObject({ kind: "warn" });
    expect(notes[1].text).toMatch(/Striker has 100 minutes/);
    expect(
      summaryNotes(
        { name: "A", position: "Forwards", minutes: null },
        { name: "B", position: "Forwards", minutes: 900 },
      ),
    ).toEqual([]);
  });
});
