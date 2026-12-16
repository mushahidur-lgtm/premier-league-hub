// @ts-check
/**
 * Figures for choosing a captain. There is deliberately no score: each figure is FPL's own (or, for share of
 * minutes, derived from FPL's), and the visitor picks which one to order by. Pure functions.
 */
import { availability, fromGameweek, minutesShare } from "./fpl.js";

/**
 * @typedef {import("./fpl.js").Fpl} Fpl
 * @typedef {import("./fpl.js").FplPlayer} FplPlayer
 */

/** Under three full matches this season, a player's figures are a small sample. */
export const SMALL_SAMPLE_MINUTES = 270;

/** @param {Fpl} fpl @param {FplPlayer[]} players @param {Set<string>} [reported] */
export function captainRows(fpl, players, reported = new Set()) {
  const gw = fromGameweek(fpl);
  return players.map((player) => {
    const club = fpl.clubs[player.club];
    const next = (club?.fixtures ?? []).filter((f) => f.gw === gw);
    const rated = next.flatMap((f) => (f.fdr == null ? [] : [f.fdr]));
    const figures = {
      ep: player.ep,
      form: player.form,
      minutes: player.minutes,
      share: minutesShare(player, club),
      goals: player.goals,
      assists: player.assists,
      xg: player.xg,
      xa: player.xa,
      difficulty: rated.length ? Math.round((rated.reduce((s, x) => s + x, 0) / rated.length) * 10) / 10 : null,
    };
    const values = Object.values(figures);
    return {
      player,
      ...figures,
      next,
      availability: availability(player, player.espn != null && reported.has(player.espn)),
      coverage: { have: values.filter((v) => v != null).length, of: values.length },
      small: player.minutes == null || player.minutes < SMALL_SAMPLE_MINUTES,
    };
  });
}

/** @typedef {ReturnType<typeof captainRows>[number]} CaptainRow */

export const CAPTAIN_SORTS = {
  ep: { label: "FPL’s projected points", high: true },
  form: { label: "Form (FPL)", high: true },
  share: { label: "Share of minutes", high: true },
  goals: { label: "Goals", high: true },
  assists: { label: "Assists", high: true },
  xg: { label: "Expected goals (xG)", high: true },
  xa: { label: "Expected assists (xA)", high: true },
  difficulty: { label: "Easiest next fixture", high: false },
};
/** @typedef {keyof typeof CAPTAIN_SORTS} CaptainSort */

/** Ordered by one figure; unknowns last, ties by name. @param {CaptainRow[]} rows @param {CaptainSort} key */
export function sortCaptains(rows, key) {
  const { high } = CAPTAIN_SORTS[key];
  return [...rows].sort((a, b) => {
    const va = a[key];
    const vb = b[key];
    if (va == null || vb == null) {
      if (va != null) return -1;
      if (vb != null) return 1;
    } else if (va !== vb) return high ? vb - va : va - vb;
    return a.player.name.localeCompare(b.player.name);
  });
}
