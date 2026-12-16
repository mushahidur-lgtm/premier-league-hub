// A small hand-made fpl.json (all 2/5/5/3 squad positions, spare players to buy) for the planning tests.
import { CLUBS } from "../../src/config/clubs.js";
import { parseFpl } from "../../src/lib/fpl.js";

export const SLUG = CLUBS.map((c) => c.slug);

/** A player: id, position, club index, price in tenths, and any other field. */
export const player = (id, pos, club, price, more = {}) => ({
  id,
  name: `P${id}`,
  fullName: `Player ${id}`,
  club: SLUG[club],
  pos,
  price,
  owned: 10,
  points: 20,
  goals: 1,
  assists: 1,
  ppg: 4,
  form: 3,
  minutes: 900,
  starts: 10,
  status: "a",
  chance: null,
  news: "",
  xg: 1,
  xa: 1,
  ep: 4,
  espn: null,
  espnName: null,
  espnLast: null,
  ...more,
});

/** Ids 1–15 are the squad (clubs 0–14, one each, £5.0m); 101+ are spares. */
export const squadPlayersList = () => {
  const positions = ["GKP", "GKP", ..."DEF,".repeat(5).split(",").filter(Boolean)];
  positions.push(..."MID,".repeat(5).split(",").filter(Boolean), "FWD", "FWD", "FWD");
  return positions.map((pos, i) => player(i + 1, pos, i, 50));
};

export const spares = () => [
  player(101, "DEF", 15, 55, { ep: 6 }),
  player(102, "MID", 16, 50, { ep: 5 }),
  player(103, "MID", 17, 90, { ep: 7 }),
  player(104, "FWD", 0, 50, { ep: null }),
  player(105, "MID", 2, 40, { ep: 2 }),
];

export function makeFpl({ players = [...squadPlayersList(), ...spares()], rules = {}, clubs = {}, ...more } = {}) {
  return parseFpl({
    generatedAt: "2026-12-16T10:00:00Z",
    asOf: "2026-12-16T10:00:00Z",
    carriedOver: false,
    season: "2026-27",
    rules: {
      squadSize: 15,
      squadPlay: 11,
      perClub: 3,
      budget: 1000,
      sellOnFee: 0.5,
      extraFreeTransfers: 4,
      perPosition: { GKP: 2, DEF: 5, MID: 5, FWD: 3 },
      playLimits: { GKP: [1, 1], DEF: [3, 5], MID: [2, 5], FWD: [1, 3] },
      ...rules,
    },
    chips: [
      { name: "bboost", number: 1, start: 1, stop: 19, type: "team" },
      { name: "wildcard", number: 1, start: 20, stop: 38, type: "transfer" },
    ],
    gameweeks: {
      current: { id: 15, deadline: "2026-12-12T13:30:00Z", finished: true },
      next: { id: 16, deadline: "2026-12-19T11:00:00Z", finished: false },
    },
    players,
    clubs,
    ...more,
  });
}

/** The 15 squad players as a saved planner squad: a 4-4-2 XI, captain 3, vice 8. */
export function makeSquad(fpl, { bank = 20 } = {}) {
  const bench = new Set([2, 7, 12, 15]);
  return {
    v: 1,
    bank,
    captain: 3,
    vice: 8,
    picks: fpl.players
      .filter((p) => p.id <= 15)
      .map((p) => ({ id: p.id, pos: p.pos, name: p.name, paid: p.price, start: !bench.has(p.id) })),
  };
}
