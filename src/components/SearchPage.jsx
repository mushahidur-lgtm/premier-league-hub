import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { CLUBS, clubBySlug } from "../config/clubs.js";
import { useSource } from "../lib/data.js";
import { fmtKick } from "../lib/format.js";
import { useAllPlayers } from "./useAllPlayers.js";
import { SEARCH_TYPES, toHash } from "../lib/route.js";
import { search } from "../lib/search.js";
import { clearSearchFocus, searchFocusPending } from "../lib/intent.js";
import { StoryList } from "./blocks.jsx";
import { FollowClubButton, FollowPlayerButton } from "./FollowButtons.jsx";
import { Crest, SourceLine, useStories } from "./ui.jsx";

const TYPE_LABEL = { clubs: "Clubs", players: "Players", fixtures: "Fixtures", stories: "Stories" };
const FIXTURES_IN_ALL = 6;
const action = "inline-flex min-h-11 min-w-11 items-center justify-center text-accent underline underline-offset-2";
/** The links the arrow keys move between: each result's main link. */
const RESULTS = "a[data-result], [data-stories] li > a";

/** Down and up arrows walk from the search box through the results and back. */
function useArrowKeys(box) {
  return (e) => {
    if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || e.ctrlKey || e.metaKey || e.altKey) return;
    const links = [...e.currentTarget.querySelectorAll(RESULTS)];
    const i = links.indexOf(e.target);
    if (i < 0 && e.target !== box.current) return;
    const next = e.key === "ArrowDown" ? links[i + 1] : i > 0 ? links[i - 1] : box.current;
    if (!next) return;
    e.preventDefault();
    next.focus();
  };
}

function ResultSection({ id, title, children }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-2 font-display text-2xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function ClubResults({ clubs }) {
  return (
    <ResultSection id="r-clubs" title="Clubs">
      <ul className="divide-y divide-line">
        {clubs.map((c) => (
          <li key={c.slug} className="flex flex-wrap items-center gap-x-4 py-1.5">
            <a
              data-result
              href={toHash({ name: "club", slug: c.slug })}
              className="mr-auto inline-flex min-h-11 items-center gap-2 font-semibold underline-offset-2 hover:underline"
            >
              <Crest espnId={c.espnId} size={24} /> {c.name}
            </a>
            <a href={`#/stats?club=${c.slug}`} className={action}>
              Statistics <span className="sr-only">for {c.name}</span>
            </a>
            <FollowClubButton club={c} />
          </li>
        ))}
      </ul>
    </ResultSection>
  );
}

function PlayerResults({ players }) {
  return (
    <ResultSection id="r-players" title="Players">
      <ul className="divide-y divide-line">
        {players.map(({ player, clubSlug }) => {
          const club = clubBySlug(clubSlug);
          return (
            <li key={`${clubSlug}-${player.id}`} className="flex flex-wrap items-center gap-x-3 py-1.5">
              <Crest espnId={club?.espnId} size={22} />
              <span className="min-w-0 flex-1">
                <a
                  data-result
                  href={toHash({ name: "player", playerId: player.id })}
                  className="inline-flex min-h-11 items-center font-semibold underline-offset-2 hover:underline"
                >
                  {player.name}
                </a>
                <span className="text-sm text-muted"> · {player.position || "Squad"}</span>
              </span>
              <a href={toHash({ name: "club", slug: clubSlug })} className={action}>
                {club?.shortName}
              </a>
              <a href={toHash({ name: "compare", a: player.id, b: null })} className={action}>
                Compare <span className="sr-only">{player.name}</span>
              </a>
              <FollowPlayerButton compact player={{ id: player.id, name: player.name, club: clubSlug }} />
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-sm text-muted">Source: ESPN squads.</p>
    </ResultSection>
  );
}

function FixtureResults({ fixtures, shown, league }) {
  const name = (slug) => clubBySlug(slug)?.shortName ?? slug;
  return (
    <ResultSection id="r-fixtures" title="Fixtures">
      <ul className="divide-y divide-line">
        {fixtures.slice(0, shown).map((f) => (
          <li key={f.id}>
            <a
              data-result
              href={toHash({ name: "matches", gw: f.gameweek })}
              className="flex min-h-11 flex-wrap items-center gap-x-3 py-1.5 hover:bg-field"
            >
              <span className="mr-auto font-semibold">
                {name(f.home)}{" "}
                {f.finished && f.homeScore != null && f.awayScore != null ? (
                  <span className="num">
                    {f.homeScore}–{f.awayScore}
                  </span>
                ) : (
                  "v"
                )}{" "}
                {name(f.away)}
              </span>
              <span className="text-sm text-muted">
                {f.kickoff ? fmtKick(f.kickoff) : "Date to be confirmed"}
                {f.gameweek != null && ` · Gameweek ${f.gameweek}`}
                {/* The list can be hours old: a match seen in play has no result here yet. */}
                {f.started && !f.finished && " · Result not confirmed"}
              </span>
            </a>
          </li>
        ))}
      </ul>
      {fixtures.length > shown && (
        <p className="mt-2 text-sm text-muted">{fixtures.length - shown} more: choose Fixtures to see them all.</p>
      )}
      <SourceLine state={league} />
    </ResultSection>
  );
}

export default function SearchPage({ query, type: routeType }) {
  const [q, setQ] = useState(query);
  const [type, setType] = useState(routeType ?? null);
  useEffect(() => setType(routeType ?? null), [routeType]);
  const news = useSource("news");
  const league = useSource("league");
  const stories = useStories(news.data);
  const { players, loaded, failed } = useAllPlayers();
  // Typing stays responsive: the search over ~700 players and the stories runs on the deferred value.
  const deferred = useDeferredValue(q);
  const results = useMemo(
    () => search(deferred, { clubs: CLUBS, players, stories, fixtures: league.data?.fixtures }),
    [deferred, players, stories, league.data],
  );
  const searched = results.words.length > 0;
  const show = (t) => (!type || type === t) && results[t].length > 0;
  const total = SEARCH_TYPES.filter(show).reduce((n, t) => n + results[t].length, 0);

  // Screen readers hear the count once typing pauses, not on every keystroke.
  const summary = searched
    ? total
      ? `${total} result${total === 1 ? "" : "s"} for “${deferred.trim()}”`
      : `No ${type ? `${TYPE_LABEL[type].toLowerCase()} ` : ""}results for “${deferred.trim()}”. Try a surname or a club name.`
    : "Type at least two letters.";
  const [announced, setAnnounced] = useState(summary);
  useEffect(() => {
    const t = setTimeout(() => setAnnounced(summary), 700);
    return () => clearTimeout(t);
  }, [summary]);
  const box = useRef(null);
  useEffect(() => {
    if (searchFocusPending()) {
      box.current?.focus();
      clearSearchFocus();
    }
  }, []);
  const onKeyDown = useArrowKeys(box);

  // Keep the address shareable without adding a history entry per keystroke.
  const address = (value, t) =>
    window.history.replaceState(null, "", toHash({ name: "search", query: value.trim(), ...(t ? { type: t } : null) }));
  const update = (value) => {
    setQ(value);
    address(value, type);
  };
  const choose = (t) => {
    setType(t);
    address(q, t);
  };

  return (
    <div className="space-y-8" onKeyDown={onKeyDown}>
      <h1 className="page-title">Search</h1>
      <form role="search" onSubmit={(e) => e.preventDefault()} className="max-w-xl">
        <label htmlFor="q" className="mb-1 block font-semibold">
          Clubs, players, fixtures and stories
        </label>
        <div className="flex items-center gap-2 rounded-md border border-ink bg-surface px-3 focus-within:outline-3 focus-within:outline-accent">
          <Search aria-hidden="true" className="size-5 text-muted" />
          <input
            id="q"
            type="search"
            value={q}
            onChange={(e) => update(e.target.value)}
            autoComplete="off"
            spellCheck="false"
            className="min-h-11 w-full bg-transparent text-lg outline-none"
            placeholder="Surname, club, gameweek…"
            ref={box}
            aria-keyshortcuts="/"
          />
          {q && (
            <button
              type="button"
              onClick={() => {
                update("");
                box.current?.focus();
              }}
              className="-mr-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-muted hover:bg-field hover:text-ink"
            >
              <X aria-hidden="true" className="size-5" />
              <span className="sr-only">Clear search</span>
            </button>
          )}
        </div>
        <p className="mt-1 text-sm text-muted">
          {loaded < CLUBS.length
            ? `Loading squads: ${loaded} of ${CLUBS.length} clubs so far.`
            : `Searching all ${CLUBS.length} squads.`}
          {failed > 0 && ` ${failed} couldn’t be loaded.`}
          {!league.data?.fixtures && league.status !== "loading" && " Fixtures couldn’t be loaded."} Arrow keys move
          through results.
        </p>
      </form>

      <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
        {[null, ...SEARCH_TYPES].map((t) => (
          <button
            key={t ?? "all"}
            type="button"
            aria-pressed={type === t}
            onClick={() => choose(t)}
            className={`min-h-11 min-w-11 rounded-md border px-3 font-semibold ${
              type === t ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface hover:border-ink"
            }`}
          >
            {t ? TYPE_LABEL[t] : "All"}
            {t && searched && <span className="num"> {results[t].length}</span>}
          </button>
        ))}
      </div>

      <p aria-hidden="true" className="font-semibold">
        {summary}
      </p>
      <p role="status" className="sr-only">
        {announced}
      </p>

      {show("clubs") && <ClubResults clubs={results.clubs} />}
      {show("players") && <PlayerResults players={results.players} />}
      {show("fixtures") && (
        <FixtureResults
          fixtures={results.fixtures}
          shown={type === "fixtures" ? results.fixtures.length : FIXTURES_IN_ALL}
          league={league}
        />
      )}
      {show("stories") && (
        <ResultSection id="r-stories" title="Stories">
          <div data-stories>
            <StoryList stories={results.stories} />
          </div>
          <SourceLine state={news} />
        </ResultSection>
      )}
    </div>
  );
}
