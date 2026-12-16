import { describe, expect, it } from "vitest";
import { CLUBS } from "../../src/config/clubs.js";
import { fixtureAsMatch } from "../../src/lib/league.js";
import { clubMatches, followedMatches, resolvePlayer } from "../../src/lib/myfootball.js";
import { buildStories } from "../../src/lib/news.js";
import { filterFeed, followFeed } from "../../src/lib/personal.js";

const [A, B, C, D] = CLUBS;
const NOW = Date.parse("2026-11-20T12:00:00Z");
const HOUR = 3600e3;

const item = (id, title, { ageH = 2, clubs = [], players = [], outlet = "bbc" } = {}) => ({
  id,
  title,
  link: `https://example.test/${id}`,
  date: new Date(NOW - ageH * HOUR),
  excerpt: "",
  author: "",
  outlet,
  clubs,
  players,
});

const ITEMS = [
  item("p", "Zed Quill scan after hamstring injury", { ageH: 20, players: ["11"], clubs: [C.slug] }),
  item("c", "Manager praises midfield balance", { ageH: 1, clubs: [A.slug] }),
  item("t", "Ferryman signs new contract", { ageH: 30, clubs: [B.slug], players: ["99"] }),
  item("o", "Stadium expansion plans approved", { ageH: 1, clubs: [D.slug] }),
  item("old", "Ancient derby remembered", { ageH: 24 * 9, clubs: [A.slug] }),
  item("round", "Ten things to watch this weekend", { ageH: 1, clubs: CLUBS.map((c) => c.slug) }),
];
const stories = buildStories(ITEMS, { now: NOW });
const follows = { clubs: [A, B], primary: B.slug, players: [{ id: "11", name: "Zed Quill" }] };
const ids = (entries) => entries.map((e) => e.story.lead.id);

describe("followFeed", () => {
  const feed = followFeed(stories, follows, NOW);

  it("keeps only recent stories about what is followed, and keeps the rest apart", () => {
    expect(ids(feed.personal).sort()).toEqual(["c", "p", "round", "t"]);
    expect(ids(feed.league)).toEqual(["o"]);
  });

  it("says why each story is there", () => {
    const why = Object.fromEntries(feed.personal.map((e) => [e.story.lead.id, e.reasons.map((r) => r.label)]));
    expect(why.p).toEqual(["Followed player: Zed Quill"]);
    expect(why.c).toEqual([`Followed club: ${A.shortName}`]);
    expect(why.t).toEqual([`Your club: ${B.shortName}`]);
  });

  it("ranks a followed player's news and focused stories above a round-up of every club", () => {
    const order = ids(feed.personal);
    expect(order.indexOf("round")).toBe(order.length - 1);
    expect(order.indexOf("p")).toBeLessThan(order.indexOf("t"));
  });

  it("is the same whatever order the stories arrive in, ties included", () => {
    const tied = buildStories(
      [item("b", "Alpha keeper speaks", { clubs: [A.slug] }), item("a", "Bravo coach speaks", { clubs: [A.slug] })],
      { now: NOW },
    );
    const one = ids(followFeed(tied, follows, NOW).personal);
    expect(ids(followFeed([...tied].reverse(), follows, NOW).personal)).toEqual(one);
    expect(ids(followFeed([...stories].reverse(), follows, NOW).personal)).toEqual(ids(feed.personal));
  });

  it("filters by follow kind and by the classifier's categories", () => {
    expect(ids(filterFeed(feed, "all"))).toEqual(ids(feed.personal));
    expect(ids(filterFeed(feed, "players"))).toEqual(["p"]);
    expect(ids(filterFeed(feed, "clubs")).sort()).toEqual(["c", "round", "t"]);
    expect(ids(filterFeed(feed, "injury"))).toEqual(["p"]);
    expect(ids(filterFeed(feed, "transfer"))).toEqual(["t"]);
    expect(ids(filterFeed(feed, "league"))).toEqual(["o"]);
  });

  it("marks a transfer or contract story confirmed or reported", () => {
    expect(feed.personal.find((e) => e.story.lead.id === "t").transfer).toBe("confirmed");
    expect(feed.personal.find((e) => e.story.lead.id === "c").transfer).toBe(null);
  });

  it("is empty when nothing is followed, leaving every story league-wide", () => {
    const none = followFeed(stories, { clubs: [], primary: null, players: [] }, NOW);
    expect(none.personal).toEqual([]);
    expect(none.league.length).toBeGreaterThan(0);
  });
});

const fixture = (id, home, away, offsetH, extra = {}) => ({
  id,
  gameweek: 11,
  kickoff: offsetH == null ? null : new Date(NOW + offsetH * HOUR),
  home: home.slug,
  away: away.slug,
  homeScore: extra.finished ? 1 : null,
  awayScore: extra.finished ? 0 : null,
  started: !!extra.finished,
  finished: false,
  ...extra,
});
const FIXTURES = [
  fixture(1, A, B, -200, { finished: true, started: true }),
  fixture(2, C, A, -30, { finished: true, started: true }),
  fixture(3, A, D, 48),
  fixture(4, B, A, 200),
  fixture(5, A, C, null),
  fixture(6, C, D, -1, { started: true }),
];
/** ESPN's live match for FPL fixture 3, as the scoreboard parser returns it. */
const live = {
  ...fixtureAsMatch(FIXTURES[2]),
  id: "900",
  source: undefined,
  state: "in",
  clock: "12'",
  home: { ...fixtureAsMatch(FIXTURES[2]).home, score: 1 },
  away: { ...fixtureAsMatch(FIXTURES[2]).away, score: 0 },
};

describe("clubMatches", () => {
  it("finds the next fixture and the latest result from the season's list", () => {
    const m = clubMatches(FIXTURES, A.slug, [], NOW);
    expect(m.next.fplId).toBe(3);
    expect(m.last.fplId).toBe(2);
    expect(m.live).toBe(null);
  });

  it("takes ESPN's live state for the same pairing", () => {
    const m = clubMatches(FIXTURES, A.slug, [live], NOW);
    expect(m.live.id).toBe("900");
    expect(m.next.fplId).toBe(4);
  });

  it("is empty when there is no fixture list", () => {
    expect(clubMatches(null, A.slug, [], NOW)).toEqual({ live: null, next: null, last: null });
  });
});

describe("followedMatches", () => {
  const gw = [live, ...[FIXTURES[1], FIXTURES[3], FIXTURES[5]].map(fixtureAsMatch)];

  it("puts live matches of followed clubs first, then what is coming, then results", () => {
    const { mine, otherLive } = followedMatches(gw, [A.espnId], NOW);
    expect(mine.map((m) => m.fplId)).toEqual([3, 4, 2]);
    expect(otherLive).toEqual([]);
  });

  it("lists other live matches apart", () => {
    const { mine, otherLive } = followedMatches(gw, [B.espnId], NOW);
    expect(mine.map((m) => m.fplId)).toEqual([4]);
    expect(otherLive.map((m) => m.fplId)).toEqual([3]);
  });
});

describe("resolvePlayer", () => {
  const follow = { id: "11", name: "Zed Quill", club: A.slug };
  const stats = [{ id: "11", name: "Zed Quill Jr", club: B.slug, position: "Forward", goals: 0 }];
  const fpl = [{ espn: "11", espnName: "Z. Quill", club: C.slug }];

  it("prefers this season's figures for the club and name, which a transfer changes", () => {
    const r = resolvePlayer(follow, stats, fpl);
    expect(r).toMatchObject({ name: "Zed Quill Jr", club: B.slug, listed: true });
    expect(r.figures.goals).toBe(0);
  });

  it("falls back to FPL's club, then the last seen one, without inventing figures", () => {
    expect(resolvePlayer(follow, [], fpl)).toMatchObject({
      name: "Z. Quill",
      club: C.slug,
      figures: null,
      listed: true,
    });
    expect(resolvePlayer(follow, [], [])).toMatchObject({ name: "Zed Quill", club: A.slug, listed: false });
    expect(resolvePlayer(follow, null, null)).toMatchObject({ club: A.slug, listed: false });
  });
});
