import { isPinned } from "../lib/pins.js";
import { matchKey } from "./blocks.jsx";
import { MatchCard } from "./MatchCard.jsx";

/**
 * The matches in play: a grid of scoreboard cards, one per match, two across from tablet width and three on a wide
 * screen, one on a phone. Pinned matches come first (the order is decided by `orderMatches`). Nothing here fetches:
 * the matches are the ones the page already holds, refreshed by its one shared poll.
 */
export function LiveWall({ matches, now, gw, pins }) {
  if (!matches.length) return null;
  return (
    <section aria-labelledby="group-live">
      <h2 id="group-live" className="mb-3 font-display text-2xl font-semibold">
        Live now <span className="num text-live-text">{matches.length}</span>
      </h2>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {matches.map((m) => (
          <MatchCard key={matchKey(m)} m={m} now={now} gw={gw} pinnable pinned={isPinned(pins, m)} />
        ))}
      </div>
    </section>
  );
}
