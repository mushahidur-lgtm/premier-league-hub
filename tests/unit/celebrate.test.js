import { describe, expect, it } from "vitest";
import { announcement, createCelebrationTracker, matchFromSummary } from "../../src/lib/celebrate.js";

const T0 = Date.parse("2026-11-21T15:00:00Z");
const min = (n) => T0 + n * 60e3;
// Real ESPN ids (Arsenal 359, Chelsea 363) so the team colour lookup is exercised.
const team = (id, name, score) => ({ id, name, short: name, logo: null, score });
const goal = (teamId, name, minute, kind = "goal") => ({ kind, minute, teamId, playerId: null, name });
const match = (extra = {}) => ({
  id: "m1",
  state: "in",
  postponed: false,
  completed: false,
  statusDetail: "45'",
  home: team("359", "Home", 0),
  away: team("363", "Away", 0),
  details: [],
  ...extra,
});
const scoreAndGoals = (h, a, details, extra = {}) =>
  match({ home: team("359", "Home", h), away: team("363", "Away", a), details, ...extra });

describe("goal celebrations", () => {
  it("stays quiet on the first look, however many goals are already in", () => {
    const t = createCelebrationTracker();
    const live = scoreAndGoals(2, 1, [goal("359", "A", "10'"), goal("363", "B", "20'"), goal("359", "C", "30'")]);
    expect(t.observe([live], { at: min(0) })).toEqual([]);
    expect(t.observe([live], { at: min(1) })).toEqual([]);
  });

  it("celebrates a new goal with scorer, minute, side and the updated score, once", () => {
    const t = createCelebrationTracker();
    t.observe([match()], { at: min(0) });
    const next = scoreAndGoals(1, 0, [goal("359", "Saka", "12'")]);
    const [c, ...rest] = t.observe([next], { at: min(1) });
    expect(rest).toEqual([]);
    expect(c).toMatchObject({ type: "goal", side: "home", scorer: { name: "Saka", minute: "12'", kind: "goal" } });
    expect(c.home.score).toBe(1);
    expect(c.before).toEqual({ home: 0, away: 0 });
    expect(c.home.colour).toBe("#EF0107");
    expect(t.observe([next], { at: min(2) })).toEqual([]); // same data again (polling, re-render)
    expect(t.observe([next], { at: min(3) })).toEqual([]);
  });

  it("celebrates a later goal as a new celebration", () => {
    const t = createCelebrationTracker();
    t.observe([match()], { at: min(0) });
    const first = t.observe([scoreAndGoals(1, 0, [goal("359", "A", "5'")])], { at: min(1) });
    const second = t.observe([scoreAndGoals(1, 1, [goal("359", "A", "5'"), goal("363", "B", "50'")])], { at: min(2) });
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(second[0]).toMatchObject({ side: "away", before: { home: 1, away: 0 } });
    expect(second[0].id).not.toBe(first[0].id);
  });

  it("handles several goals in one look in minute order, with a running score", () => {
    const t = createCelebrationTracker();
    t.observe([match()], { at: min(0) });
    const out = t.observe(
      [scoreAndGoals(2, 1, [goal("359", "A", "10'"), goal("363", "B", "11'"), goal("359", "C", "12'")])],
      { at: min(1) },
    );
    expect(out.map((c) => [c.scorer.name, c.home.score, c.away.score])).toEqual([
      ["A", 1, 0],
      ["B", 1, 1],
      ["C", 2, 1],
    ]);
  });

  it("works from the score alone when ESPN sends no goal details, and does not repeat when details arrive", () => {
    const t = createCelebrationTracker();
    t.observe([match()], { at: min(0) });
    const [c] = t.observe([scoreAndGoals(0, 1, [])], { at: min(1) });
    expect(c).toMatchObject({ side: "away", scorer: null });
    expect(announcement(c)).toBe("Goal for Away. Home 0, Away 1.");
    expect(t.observe([scoreAndGoals(0, 1, [goal("363", "B", "30'")])], { at: min(2) })).toEqual([]);
  });

  it("does not take a score that has no goal behind it as a goal once goal details are being sent", () => {
    const t = createCelebrationTracker();
    t.observe([scoreAndGoals(1, 0, [goal("359", "A", "5'")])], { at: min(0) });
    // Score says 2-0 but ESPN has not listed the second goal yet: wait for it.
    expect(t.observe([scoreAndGoals(2, 0, [goal("359", "A", "5'")])], { at: min(1) })).toEqual([]);
    const [c] = t.observe([scoreAndGoals(2, 0, [goal("359", "A", "5'"), goal("359", "B", "40'")])], { at: min(2) });
    expect(c.scorer.name).toBe("B");
  });

  it("labels own goals and penalties, and credits an own goal to the side it counts for", () => {
    const t = createCelebrationTracker();
    t.observe([match()], { at: min(0) });
    const [og] = t.observe([scoreAndGoals(0, 1, [goal("363", "Defender", "33'", "own-goal")])], { at: min(1) });
    expect(og.side).toBe("away");
    expect(announcement(og)).toContain("(own goal)");
    const [pen] = t.observe(
      [scoreAndGoals(1, 1, [goal("363", "Defender", "33'", "own-goal"), goal("359", "Taker", "60'", "penalty")])],
      { at: min(2) },
    );
    expect(announcement(pen)).toContain("(penalty)");
  });

  it("ignores a goal ruled out by VAR and still celebrates the next real one", () => {
    const t = createCelebrationTracker();
    t.observe([match()], { at: min(0) });
    expect(t.observe([scoreAndGoals(1, 0, [goal("359", "A", "5'")])], { at: min(1) })).toHaveLength(1);
    expect(t.observe([scoreAndGoals(0, 0, [])], { at: min(2) })).toEqual([]);
    expect(t.observe([scoreAndGoals(1, 0, [goal("359", "B", "9'")])], { at: min(3) })).toHaveLength(1);
  });

  it("ignores score changes on matches that are not live, have no valid score or come from FPL", () => {
    const t = createCelebrationTracker();
    t.observe([match({ state: "pre" }), match({ id: "m2", source: "fpl" })], { at: min(0) });
    const out = t.observe(
      [
        match({ state: "pre", home: team("359", "Home", 3) }),
        match({ id: "m2", source: "fpl", home: team("359", "Home", 1) }),
      ],
      { at: min(1) },
    );
    expect(out).toEqual([]);
    const bad = createCelebrationTracker();
    bad.observe([match({ home: team("359", "Home", null) })], { at: min(0) });
    expect(bad.observe([scoreAndGoals(1, 0, [goal("359", "A", "5'")])], { at: min(1) })).toEqual([]);
  });

  it("an older look at a match (a saved copy from another page) never rewinds or replays a goal", () => {
    const t = createCelebrationTracker();
    const goal1 = scoreAndGoals(1, 0, [goal("359", "A", "5'")]);
    t.observe([match()], { at: min(0) });
    expect(t.observe([goal1], { at: min(2) })).toHaveLength(1);
    expect(t.observe([match()], { at: min(1) })).toEqual([]);
    expect(t.observe([goal1], { at: min(3) })).toEqual([]);
  });

  it("a goal listed after the score fell back is not celebrated again", () => {
    const t = createCelebrationTracker();
    t.observe([match()], { at: min(0) });
    expect(t.observe([scoreAndGoals(1, 0, [goal("359", "A", "5'")])], { at: min(1) })).toHaveLength(1);
    // Score back to 0-0 but ESPN still lists the goal.
    expect(t.observe([scoreAndGoals(0, 0, [goal("359", "A", "5'")])], { at: min(2) })).toEqual([]);
    expect(t.observe([scoreAndGoals(0, 0, [goal("359", "A", "5'")])], { at: min(3) })).toEqual([]);
  });

  it("starts again quietly when the match was not watched for a while", () => {
    const t = createCelebrationTracker();
    t.observe([match()], { at: min(0) });
    expect(t.observe([scoreAndGoals(2, 0, [goal("359", "A", "5'"), goal("359", "B", "9'")])], { at: min(30) })).toEqual(
      [],
    );
  });

  it("a second tracker (a page reload) treats the current score as the baseline", () => {
    const live = scoreAndGoals(1, 0, [goal("359", "A", "5'")]);
    expect(createCelebrationTracker().observe([live], { at: min(5) })).toEqual([]);
  });
});

describe("full-time celebrations", () => {
  const live = (h, a) => scoreAndGoals(h, a, []);
  const over = (h, a, extra = {}) =>
    scoreAndGoals(h, a, [], { state: "post", completed: true, statusDetail: "FT", ...extra });

  it("celebrates a match seen in play that has now finished, once", () => {
    const t = createCelebrationTracker();
    t.observe([live(2, 1)], { at: min(0) });
    const out = t.observe([over(2, 1)], { at: min(1) });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ type: "fulltime", winner: "home" });
    expect(t.observe([over(2, 1)], { at: min(2) })).toEqual([]);
    expect(t.observe([live(2, 1)], { at: min(3) })).toEqual([]);
    expect(t.observe([over(2, 1)], { at: min(4) })).toEqual([]); // ESPN flapping back and forth
  });

  it("does not celebrate a match that was already finished when first seen", () => {
    const t = createCelebrationTracker();
    expect(t.observe([over(3, 0)], { at: min(0) })).toEqual([]);
    expect(t.observe([over(3, 0)], { at: min(1) })).toEqual([]);
  });

  it("names the away side as winner when it wins", () => {
    const t = createCelebrationTracker();
    t.observe([live(0, 1)], { at: min(0) });
    const c = t.observe([over(0, 2)], { at: min(1) }).find((x) => x.type === "fulltime");
    expect(c.winner).toBe("away");
    expect(announcement(c)).toBe("Full time. Away win. Home 0, Away 2.");
  });

  it("names no winner for a draw", () => {
    const t = createCelebrationTracker();
    t.observe([live(1, 1)], { at: min(0) });
    const [c] = t.observe([over(1, 1)], { at: min(1) });
    expect(c.winner).toBeNull();
    expect(announcement(c)).toBe("Full time. A draw. Home 1, Away 1.");
  });

  it.each([
    ["postponed", { postponed: true }],
    ["abandoned", { statusDetail: "Abandoned" }],
    ["suspended", { statusDetail: "Suspended" }],
    ["cancelled", { statusDetail: "Cancelled" }],
    ["not completed", { completed: false }],
    ["from FPL", { source: "fpl" }],
  ])("does not celebrate a match that is %s", (_, extra) => {
    const t = createCelebrationTracker();
    t.observe([live(1, 0)], { at: min(0) });
    expect(t.observe([over(1, 0, extra)], { at: min(1) }).filter((c) => c.type === "fulltime")).toEqual([]);
  });

  it("does not celebrate when the final score is missing or invalid", () => {
    const t = createCelebrationTracker();
    t.observe([live(1, 0)], { at: min(0) });
    const broken = over(1, 0, { home: team("359", "Home", null) });
    expect(t.observe([broken], { at: min(1) })).toEqual([]);
  });

  it("celebrates the last-minute goal and then full time when both arrive in one look", () => {
    const t = createCelebrationTracker();
    t.observe([live(0, 0)], { at: min(0) });
    const out = t.observe([over(1, 0)], { at: min(1) });
    expect(out.map((c) => c.type)).toEqual(["goal", "fulltime"]);
  });
});

describe("match centre summaries", () => {
  it("turns a summary into a match with its goals, keeping own goals and penalties", () => {
    const m = matchFromSummary({
      match: match(),
      status: { completed: false },
      events: [
        { kind: "goal", minute: "5'", teamId: "359", primary: "A" },
        { kind: "yellow", minute: "6'", teamId: "359", primary: "B" },
        { kind: "own-goal", minute: "7'", teamId: "363", primary: "C" },
      ],
    });
    expect(m.details.map((d) => d.name)).toEqual(["A", "C"]);
    expect(matchFromSummary({ match: null })).toBeNull();
  });
});

describe("full time after a gap (hidden tab)", () => {
  const over = (h, a, extra = {}) =>
    scoreAndGoals(h, a, [], { state: "post", completed: true, statusDetail: "FT", ...extra });

  it("celebrates a match last seen not started that has finished while the tab was inactive", () => {
    const t = createCelebrationTracker();
    t.observe([match({ state: "pre" })], { at: min(0) });
    const out = t.observe([over(2, 1)], { at: min(180) });
    expect(out.map((c) => c.type)).toEqual(["fulltime"]);
    expect(out[0].winner).toBe("home");
    expect(t.observe([over(2, 1)], { at: min(181) })).toEqual([]);
  });

  it("celebrates a match last seen in play that finished hours later, without replaying goals scored meanwhile", () => {
    const t = createCelebrationTracker();
    t.observe([scoreAndGoals(0, 0, [])], { at: min(0) });
    const out = t.observe([over(0, 3)], { at: min(120) });
    expect(out.map((c) => c.type)).toEqual(["fulltime"]);
    expect(out[0].winner).toBe("away");
  });

  it("does not celebrate when the earlier look is a day old, or when the match was first seen finished", () => {
    const t = createCelebrationTracker();
    t.observe([match({ state: "pre" })], { at: min(0) });
    expect(t.observe([over(1, 0)], { at: min(24 * 60) })).toEqual([]);
    expect(createCelebrationTracker().observe([over(1, 0)], { at: min(0) })).toEqual([]);
  });

  it.each([
    ["postponed", { postponed: true }],
    ["cancelled", { statusDetail: "Cancelled" }],
    ["abandoned", { statusDetail: "Abandoned" }],
    ["suspended", { statusDetail: "Suspended" }],
    ["invalid score", { home: team("359", "Home", null) }],
  ])("does not celebrate a pre to post change that is %s", (_, extra) => {
    const t = createCelebrationTracker();
    t.observe([match({ state: "pre" })], { at: min(0) });
    expect(t.observe([over(1, 0, extra)], { at: min(180) })).toEqual([]);
  });
});

describe("penalty shootouts", () => {
  const shoot = (h, a, extra = {}) =>
    scoreAndGoals(1, 1, [], {
      state: "post",
      completed: true,
      statusDetail: "FT-Pens",
      home: { ...team("359", "Home", 1), shootout: h },
      away: { ...team("363", "Away", 1), shootout: a },
      ...extra,
    });
  const run = (final) => {
    const t = createCelebrationTracker();
    t.observe([scoreAndGoals(1, 1, [])], { at: min(0) });
    return t.observe([final], { at: min(1) })[0];
  };

  it("names the home side when it wins on penalties, keeping the match score as it was", () => {
    const c = run(shoot(5, 4));
    expect(c.winner).toBe("home");
    expect(c.penalties).toEqual({ home: 5, away: 4 });
    expect([c.home.score, c.away.score]).toEqual([1, 1]);
    expect(announcement(c)).toBe("Full time. Home win on penalties, 5–4. Home 1, Away 1.");
  });

  it("names the away side when it wins on penalties", () => {
    const c = run(shoot(3, 4));
    expect(c.winner).toBe("away");
    expect(c.penalties).toEqual({ home: 3, away: 4 });
    expect([c.home.score, c.away.score]).toEqual([1, 1]);
  });

  it("is a draw when a level match has no shootout data, or an unusable one", () => {
    for (const final of [shoot(null, null), shoot(4, null), shoot(4, 4)]) {
      const c = run(final);
      expect(c.winner).toBeNull();
      expect(c.penalties).toBeNull();
    }
  });

  it("ignores a shootout when the match was won in normal time", () => {
    const t = createCelebrationTracker();
    t.observe([scoreAndGoals(2, 1, [])], { at: min(0) });
    const c = t.observe(
      [
        scoreAndGoals(2, 1, [], {
          state: "post",
          completed: true,
          home: { ...team("359", "Home", 2), shootout: 1 },
          away: { ...team("363", "Away", 1), shootout: 5 },
        }),
      ],
      { at: min(1) },
    )[0];
    expect(c.winner).toBe("home");
    expect(c.penalties).toBeNull();
  });
});

describe("goals ruled out by VAR and goal identity", () => {
  const withId = (id, teamId, name, minute) => ({ ...goal(teamId, name, minute), id });

  it("with ESPN event ids: an overturned goal that stays listed is not the scorer of the next goal", () => {
    const t = createCelebrationTracker();
    t.observe([match()], { at: min(0) });
    const [first] = t.observe([scoreAndGoals(1, 0, [withId("a", "359", "Early", "10'")])], { at: min(1) });
    expect(first.scorer).toMatchObject({ name: "Early", minute: "10'" });
    // VAR: the score drops but ESPN keeps returning the old event.
    expect(t.observe([scoreAndGoals(0, 0, [withId("a", "359", "Early", "10'")])], { at: min(2) })).toEqual([]);
    const [second, ...rest] = t.observe(
      [scoreAndGoals(1, 0, [withId("a", "359", "Early", "10'"), withId("b", "359", "Later", "55'")])],
      { at: min(3) },
    );
    expect(rest).toEqual([]);
    expect(second.scorer).toMatchObject({ name: "Later", minute: "55'" });
    expect(second.id).not.toBe(first.id);
    expect(second.home.score).toBe(1);
    expect(second.before).toEqual({ home: 0, away: 0 });
    // Nothing repeats afterwards.
    expect(
      t.observe([scoreAndGoals(1, 0, [withId("a", "359", "Early", "10'"), withId("b", "359", "Later", "55'")])], {
        at: min(4),
      }),
    ).toEqual([]);
  });

  it("without ids (scoreboard): the same sequence, using the goal's content", () => {
    const t = createCelebrationTracker();
    t.observe([match()], { at: min(0) });
    const [first] = t.observe([scoreAndGoals(1, 0, [goal("359", "Early", "10'")])], { at: min(1) });
    t.observe([scoreAndGoals(0, 0, [goal("359", "Early", "10'")])], { at: min(2) });
    const out = t.observe([scoreAndGoals(1, 0, [goal("359", "Early", "10'"), goal("359", "Later", "55'")])], {
      at: min(3),
    });
    expect(out).toHaveLength(1);
    expect(out[0].scorer).toMatchObject({ name: "Later", minute: "55'" });
    expect(out[0].id).not.toBe(first.id);
  });

  it("when ESPN drops the overturned goal, the next goal is still celebrated with its own scorer", () => {
    const t = createCelebrationTracker();
    t.observe([match()], { at: min(0) });
    t.observe([scoreAndGoals(1, 0, [withId("a", "359", "Early", "10'")])], { at: min(1) });
    t.observe([scoreAndGoals(0, 0, [])], { at: min(2) });
    const [c] = t.observe([scoreAndGoals(1, 0, [withId("b", "359", "Later", "55'")])], { at: min(3) });
    expect(c.scorer).toMatchObject({ name: "Later", minute: "55'" });
  });

  it("moving from the scoreboard to the match centre (ids appear) does not misattribute the next goal", () => {
    const t = createCelebrationTracker();
    t.observe([scoreAndGoals(1, 0, [goal("359", "Early", "10'")])], { at: min(0) });
    t.observe([scoreAndGoals(1, 0, [withId("a", "359", "Early", "10'")])], { at: min(1) });
    const [c] = t.observe(
      [scoreAndGoals(2, 0, [withId("a", "359", "Early", "10'"), withId("b", "359", "Later", "55'")])],
      { at: min(2) },
    );
    expect(c.scorer.name).toBe("Later");
  });
});

describe("goals with missing information", () => {
  it("keeps the minute when the scorer's name is missing, and has no scorer only when both are missing", () => {
    const t = createCelebrationTracker();
    t.observe([match()], { at: min(0) });
    const [c] = t.observe([scoreAndGoals(1, 0, [goal("359", null, "12'")])], { at: min(1) });
    expect(c.scorer).toEqual({ name: null, minute: "12'", kind: "goal" });
    expect(announcement(c)).toBe("Goal for Home. 12'. Home 1, Away 0.");
    const [d] = t.observe([scoreAndGoals(2, 0, [goal("359", null, "12'"), goal("359", null, "")])], { at: min(2) });
    expect(d.scorer).toBeNull();
    expect(announcement(d)).toBe("Goal for Home. Home 2, Away 0.");
  });

  it("matchFromSummary carries ESPN's event ids", () => {
    const m = matchFromSummary({
      match: match(),
      status: {},
      events: [{ id: "9", kind: "goal", minute: "1'", teamId: "359", primary: "A" }],
    });
    expect(m.details[0].id).toBe("9");
  });
});

describe("several matches at once, and a hand-over between pages", () => {
  const at = (id, h, a, details) => scoreAndGoals(h, a, details, { id });

  it("celebrates one goal in each of three live matches seen in a single look, once each", () => {
    const t = createCelebrationTracker();
    t.observe([at("a", 0, 0, []), at("b", 0, 0, []), at("c", 0, 0, [])], { at: min(0) });
    const next = [
      at("a", 1, 0, [goal("359", "A", "5'")]),
      at("b", 0, 1, [goal("363", "B", "6'")]),
      at("c", 1, 0, [goal("359", "C", "7'")]),
    ];
    const out = t.observe(next, { at: min(1) });
    expect(out.map((c) => c.match?.id ?? c.id).length).toBe(3);
    expect(new Set(out.map((c) => c.id)).size).toBe(3);
    expect(t.observe(next, { at: min(2) })).toEqual([]);
  });

  it("does not celebrate a goal again when the same match arrives from the match centre summary", () => {
    const t = createCelebrationTracker();
    t.observe([at("a", 0, 0, [])], { at: min(0) });
    expect(t.observe([at("a", 1, 0, [goal("359", "A", "5'")])], { at: min(1) })).toHaveLength(1);
    const fromCentre = matchFromSummary({
      match: at("a", 1, 0, []),
      status: {},
      events: [{ id: "77", kind: "goal", minute: "5'", teamId: "359", primary: "A" }],
    });
    expect(t.observe([fromCentre], { at: min(2) })).toEqual([]);
  });
});
