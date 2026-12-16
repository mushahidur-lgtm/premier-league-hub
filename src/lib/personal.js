// @ts-check
/**
 * The personal news feed: which recent stories concern what the visitor follows, why, and in what order.
 * Deterministic: no clock of its own, no randomness, and ties broken by date then story id.
 *
 * score = the story's league-wide relevance (freshness, credibility, category, coverage; lib/news.js)
 *         × (1 + 1 for a followed player + 0.5 for a followed club)
 *         × 0.25 for a round-up naming more than FOCUS_CLUBS clubs and no followed player
 */
import { pickBriefing, relevance, storyMentions } from "./news.js";
import { isTransferStory, transferStatus } from "./transfers.js";

export const FEED_DAYS = 7;
const FOCUS_CLUBS = 4;

export const FEED_FILTERS = [
  { id: "all", label: "All" },
  { id: "clubs", label: "My clubs" },
  { id: "players", label: "My players" },
  { id: "transfer", label: "Transfers" },
  { id: "injury", label: "Injuries" },
  { id: "match", label: "Match news" },
  { id: "analysis", label: "Analysis" },
  { id: "league", label: "League-wide" },
];

/**
 * @typedef {{ kind: "player" | "club", label: string }} Reason
 * @typedef {{ story: any, reasons: Reason[], transfer: "confirmed" | "reported" | null }} FeedEntry
 * @typedef {{ personal: FeedEntry[], league: FeedEntry[] }} Feed
 * @typedef {{ clubs: { slug: string, shortName: string }[], primary: string | null,
 *   players: { id: string, name: string }[] }} FeedFollows
 */

/** @param {any} story @param {Reason[]} reasons @returns {FeedEntry} */
const entry = (story, reasons) => ({
  story,
  reasons,
  transfer: isTransferStory(story) ? transferStatus(story.lead.title) : null,
});

/**
 * @param {any[]} stories from buildStories
 * @param {FeedFollows} follows
 * @param {number} now
 * @param {{ headlines?: number }} [opts]
 * @returns {Feed} `personal`: stories with at least one reason. `league`: the main headlines among the rest.
 */
export function followFeed(stories, { clubs, primary, players }, now, { headlines = 6 } = {}) {
  /** @type {(FeedEntry & { score: number })[]} */
  const personal = [];
  const rest = [];
  for (const story of stories) {
    if (!story.date || now - story.date.getTime() > FEED_DAYS * 86400e3) continue;
    /** @type {Reason[]} */
    const byPlayer = players
      .filter((p) => storyMentions(story, p.id))
      .map((p) => ({ kind: "player", label: `Followed player: ${p.name}` }));
    /** @type {Reason[]} */
    const byClub = clubs
      .filter((c) => story.clubs.includes(c.slug))
      .map((c) => ({ kind: "club", label: `${c.slug === primary ? "Your club" : "Followed club"}: ${c.shortName}` }));
    if (!byPlayer.length && !byClub.length) {
      rest.push(story);
      continue;
    }
    const boost = 1 + (byPlayer.length ? 1 : 0) + (byClub.length ? 0.5 : 0);
    const focus = !byPlayer.length && story.clubs.length > FOCUS_CLUBS ? 0.25 : 1;
    personal.push({ ...entry(story, [...byPlayer, ...byClub]), score: relevance(story, now) * boost * focus });
  }
  personal.sort(
    (a, b) =>
      b.score - a.score ||
      b.story.date.getTime() - a.story.date.getTime() ||
      (a.story.id < b.story.id ? -1 : a.story.id > b.story.id ? 1 : 0),
  );
  return { personal, league: pickBriefing(rest, now, headlines).map((s) => entry(s, [])) };
}

/** @param {Feed} feed @param {string} filter an id from FEED_FILTERS @returns {FeedEntry[]} */
export function filterFeed({ personal, league }, filter) {
  if (filter === "league") return league;
  if (filter === "all") return personal;
  if (filter === "clubs" || filter === "players") {
    const kind = filter === "clubs" ? "club" : "player";
    return personal.filter((e) => e.reasons.some((r) => r.kind === kind));
  }
  return personal.filter((e) => e.story.categories.has(filter));
}
