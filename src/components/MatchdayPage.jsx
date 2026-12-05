import { useMemo, useState } from "react";
import { CLUBS, clubBySlug } from "../config/clubs.js";
import { useSource } from "../lib/data.js";
import { fmtDay, fmtFull, fmtLongDay, tzShort } from "../lib/format.js";
import { defaultGameweek, filterCounts, filterMatches } from "../lib/league.js";
import { blankAndDouble, dateRange, groupMatches, orderMatches, summariseGameweek } from "../lib/matchday.js";
import { toHash } from "../lib/route.js";
import { matchKey } from "./blocks.jsx";
import { GameweekSummary } from "./GameweekSummary.jsx";
import { FilterButtons, GameweekPicker, GameweekSources, useGameweekMatches } from "./league.jsx";
import { CelebrationLayer, useCelebrations } from "./Celebration.jsx";
import { EventsList } from "./EventsList.jsx";
import { liveEvents } from "../lib/events.js";
import { LiveWall } from "./LiveWall.jsx";
import { MatchCard } from "./MatchCard.jsx";
import { PinnedBar, usePins, useSyncPins } from "./Pins.jsx";
import { isPinned } from "../lib/pins.js";
import { Board, Section } from "./ui.jsx";

const GROUPS = [
  ["live", "Live now"],
  ["upcoming", "Coming up"],
  ["awaiting", "Awaiting status"],
  ["completed", "Results"],
  ["postponed", "Postponed"],
];
const SEGMENT = {
  completed: "bg-ink",
  live: "bg-live",
  upcoming: "bg-line",
  awaiting: "bg-warn/50",
  postponed: "bg-warn",
};

/** Gameweek number, dates, counts and one segment per match, plus the way to the other gameweeks. */
function Header({ league, gameweek, groups, dated, summary, scoresStatus, onPick }) {
  const info = league.gameweeks.find((g) => g.id === gameweek);
  const range = dateRange(dated);
  const standard = defaultGameweek(league.gameweeks);
  const order = ["completed", "live", "upcoming", "awaiting", "postponed"];
  return (
    <Board className="rounded-lg p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Gameweek {gameweek}</h1>
          <p className="mt-1 text-muted">
            {range
              ? range.from.toDateString() === range.to.toDateString()
                ? fmtDay(range.from)
                : `${fmtDay(range.from)} to ${fmtDay(range.to)}`
              : "No dated fixtures"}
            {info?.current ? ". Current gameweek" : info?.next ? ". Next gameweek" : ""}
          </p>
          {info?.deadline && info.deadline.getTime() > Date.now() && (
            <p className="text-sm text-muted">
              FPL deadline <time dateTime={info.deadline.toISOString()}>{fmtFull(info.deadline)}</time>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <GameweekPicker gameweeks={league.gameweeks} value={gameweek} onChange={onPick} />
          {standard != null && gameweek !== standard && (
            <button
              type="button"
              onClick={() => onPick(standard)}
              className="inline-flex min-h-11 items-center rounded-md px-2 font-semibold text-accent underline underline-offset-2"
            >
              Go to Gameweek {standard}
            </button>
          )}
        </div>
      </div>
      <GameweekSummary summary={summary} scoresStatus={scoresStatus} />
      {/* The same counts as a bar, one segment per match; decoration for the numbers above. */}
      <div aria-hidden="true" className="mt-3 flex h-2 gap-1">
        {order.flatMap((g) => groups[g].map((m) => <span key={matchKey(m)} className={`flex-1 ${SEGMENT[g]}`} />))}
      </div>
    </Board>
  );
}

function ClubList({ slugs }) {
  return slugs.map((slug, i) => (
    <span key={slug}>
      {i > 0 && ", "}
      <a href={toHash({ name: "club", slug })} className="underline underline-offset-2">
        {clubBySlug(slug).shortName}
      </a>
    </span>
  ));
}

function Week({ league, gameweek, onPick }) {
  // The filter starts again on another gameweek; the page itself stays mounted so focus stays put.
  const [chosen, setChosen] = useState({ gameweek, filter: "all" });
  const filter = chosen.gameweek === gameweek ? chosen.filter : "all";
  const setFilter = (next) => setChosen({ gameweek, filter: next });
  const { days, scores, dated, undated } = useGameweekMatches(league, gameweek, { poll: true });
  const celebration = useCelebrations(dated, {
    fresh: !scores.stale && scores.status !== "error",
    at: scores.savedAt?.getTime(),
  });
  const now = Date.now();
  const counts = filterCounts(dated, now);
  const groups = groupMatches(dated, now);
  const summary = summariseGameweek(dated, now);
  const pins = usePins();
  useSyncPins(dated, gameweek);
  // The events only change when the data does, or as the clock moves a minute (a finished match ages out).
  const minute = Math.floor(now / 60e3);
  const feed = useMemo(() => liveEvents(dated, minute * 60e3), [dated, minute]);
  const shown = orderMatches(filterMatches(dated, filter, now), (m) => isPinned(pins, m), now);
  const nothing = GROUPS.every(([k]) => !shown[k].length);
  const { blank, double } = blankAndDouble(
    league.fixtures,
    gameweek,
    CLUBS.map((c) => c.slug),
  );
  return (
    <div className="space-y-6">
      <CelebrationLayer {...celebration} />
      <Header
        league={league}
        gameweek={gameweek}
        groups={groups}
        dated={dated}
        summary={summary}
        scoresStatus={scores.status}
        onPick={onPick}
      />
      {(blank.length > 0 || double.length > 0) && (
        <div className="space-y-1 rounded-md border border-line bg-surface p-3">
          {blank.length > 0 && (
            <p>
              <strong>No match this gameweek:</strong> <ClubList slugs={blank} />
            </p>
          )}
          {double.length > 0 && (
            <p>
              <strong>Two matches this gameweek:</strong> <ClubList slugs={double} />
            </p>
          )}
        </div>
      )}
      <PinnedBar matches={dated} />
      <FilterButtons value={filter} onChange={setFilter} counts={counts} />
      {scores.status === "loading" && (
        <p role="status" className="text-sm text-muted">
          Loading live scores…
        </p>
      )}
      {nothing && (
        <p className="rounded-md bg-field px-3 py-6 text-muted">
          {dated.length
            ? `No ${filter} matches in Gameweek ${gameweek}${filter === "live" ? " right now" : ""}.`
            : `No dated fixtures in Gameweek ${gameweek}.`}
        </p>
      )}
      {GROUPS.map(([key, title]) =>
        key === "live" ? (
          <div key={key} className="space-y-4">
            <LiveWall matches={shown.live} now={now} gw={gameweek} pins={pins} />
            {feed.live > 0 || feed.total > 0 ? (
              <EventsList
                events={feed.events}
                total={feed.total}
                emptyText="No goals or red cards reported yet in matches in play."
              />
            ) : null}
          </div>
        ) : shown[key].length ? (
          <section key={key} aria-labelledby={`group-${key}`}>
            <h2 id={`group-${key}`} className="mb-3 font-display text-2xl font-semibold">
              {title}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {shown[key].map((m) => (
                <MatchCard key={matchKey(m)} m={m} now={now} gw={gameweek} pinnable pinned={isPinned(pins, m)} />
              ))}
            </div>
          </section>
        ) : null,
      )}
      {undated.length > 0 && (
        <section aria-labelledby="group-undated">
          <h2 id="group-undated" className="mb-3 font-display text-2xl font-semibold">
            Awaiting a new date
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {undated.map((m) => (
              <MatchCard key={matchKey(m)} m={m} now={now} gw={gameweek} pinnable pinned={isPinned(pins, m)} />
            ))}
          </div>
        </section>
      )}
      <div>
        {dated.length > 0 && (
          <p className="text-sm text-muted">
            Kick-off times in your timezone ({tzShort()}), from {fmtLongDay(dated[0].date)}.
          </p>
        )}
        <GameweekSources league={league} days={days} scores={scores} dated={dated} counts={counts} />
      </div>
    </div>
  );
}

/** #/matches?gw=: one FPL gameweek, live matches first. An unknown number falls back to the current one. */
export default function MatchdayPage({ route }) {
  const league = useSource("league");
  const gameweeks = league.data?.gameweeks ?? null;
  const gameweek = gameweeks?.some((g) => g.id === route.gw) ? route.gw : defaultGameweek(gameweeks);
  /** The gameweek lives in the address, so it can be shared and Back returns to the previous one. */
  const pick = (gw) => {
    window.location.hash = toHash({ name: "matches", gw });
  };
  if (gameweeks?.length && gameweek != null) return <Week league={league.data} gameweek={gameweek} onPick={pick} />;
  return (
    <div className="space-y-6">
      <h1 className="page-title">Matches</h1>
      <Section id="matches-heading" title="Gameweek" state={league} empty="No gameweeks published yet.">
        {() => (
          <p className="rounded-md bg-field px-3 py-6 text-muted">
            Gameweeks are unavailable right now. The <a href="#/">league home</a> still lists ESPN’s current round.
          </p>
        )}
      </Section>
    </div>
  );
}
