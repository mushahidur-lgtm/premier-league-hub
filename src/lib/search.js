// @ts-check
/**
 * Search across clubs, players, fixtures and news stories. Matching ignores accents and case, and every word of
 * the query must start a word in the text (so "watkins injury" finds stories naming both, and "rice" doesn't
 * match "Price"). A number must match a whole word ("1" is not "12").
 */
import { fold, storyHaystack } from "./news.js";

/** @param {string} s */
const norm = (s) =>
  fold(s)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Query → words (empty for a blank or one-letter query). @param {string} q */
export function queryWords(q) {
  const n = norm(q ?? "");
  return n.length < 2 ? [] : n.split(" ");
}

/** Each word must start a word in `hay` ("rice" finds "Rice", not "Price"). @param {string} hay @param {string} w */
const hasWord = (hay, w) => (/^\d+$/.test(w) ? ` ${hay} `.includes(` ${w} `) : ` ${hay}`.includes(` ${w}`));
/** @param {string} hay @param {string[]} words */
const hasAll = (hay, words) => words.every((w) => hasWord(hay, w));

/**
 * @param {string} q
 * @param {{
 *   clubs?: { slug: string, name: string, shortName: string, abbr: string, aliases: string[] }[],
 *   players?: { player: { id: string, name: string }, clubSlug: string }[],
 *   stories?: any[],
 *   fixtures?: import("./league.js").LeagueFixture[] | null,
 * }} pools
 * @param {{ limit?: number, now?: number }} [opts]
 */
export function search(
  q,
  { clubs = [], players = [], stories = [], fixtures = [] },
  { limit = 20, now = Date.now() } = {},
) {
  const words = queryWords(q);
  if (!words.length) return { words, clubs: [], players: [], fixtures: [], stories: [] };
  const clubText = new Map(clubs.map((c) => [c.slug, norm([c.name, c.shortName, c.abbr, ...c.aliases].join(" "))]));
  const clubHits = clubs.filter((c) => hasAll(clubText.get(c.slug) ?? "", words));
  // A player matches on their own name, or on their name plus their club (surname plus club name).
  const playerHits = players
    .filter(({ player, clubSlug }) => {
      const name = norm(player.name);
      if (!words.some((w) => hasWord(name, w))) return false;
      return hasAll(`${name} ${clubText.get(clubSlug) ?? ""}`, words);
    })
    .slice(0, limit);
  const storyHits = stories
    .filter((s) => hasAll(norm(storyHaystack(s)), words))
    .sort((a, b) => (b.date ?? 0) - (a.date ?? 0))
    .slice(0, limit);
  const fixtureHits = (fixtures ?? []).filter((f) =>
    hasAll(`${clubText.get(f.home) ?? ""} ${clubText.get(f.away) ?? ""} gameweek ${f.gameweek}`, words),
  );
  return {
    words,
    clubs: clubHits,
    players: playerHits,
    fixtures: orderFixtures(fixtureHits, now),
    stories: storyHits,
  };
}

/**
 * Fixtures still to come (soonest first, undated last among them), then results, newest first.
 * @param {import("./league.js").LeagueFixture[]} list @param {number} now
 */
function orderFixtures(list, now) {
  // Not finished, and not long past kick-off: the same 3.5 h the match pages wait before calling it unconfirmed.
  const coming = (/** @type {import("./league.js").LeagueFixture} */ f) =>
    !f.finished && (!f.kickoff || now - f.kickoff.getTime() < 3.5 * 3600e3);
  const at = (/** @type {import("./league.js").LeagueFixture} */ f, /** @type {number} */ none) =>
    f.kickoff?.getTime() ?? none;
  return [
    ...list.filter(coming).sort((a, b) => at(a, Infinity) - at(b, Infinity)),
    ...list.filter((f) => !coming(f)).sort((a, b) => at(b, 0) - at(a, 0)),
  ];
}
