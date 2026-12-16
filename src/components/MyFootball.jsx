/**
 * The My Football home view: followed clubs, their matches, followed players and the news about them. Built from
 * sources the rest of the site already loads; the only extra requests are one ESPN roster per club with a
 * followed player (shared with that club's page).
 */
import { useEffect, useMemo, useState } from "react";
import { CLUBS, clubBySlug } from "../config/clubs.js";
import { useSource } from "../lib/data.js";
import { followedClubs, toggleClub, updatePlayerLabels, useFollows } from "../lib/follows.js";
import { ordinal } from "../lib/format.js";
import { matchPhase } from "../lib/hero.js";
import { injuryReports, isAbsenceReport } from "../lib/injuries.js";
import { defaultGameweek } from "../lib/league.js";
import { clubMatches, followedMatches, resolvePlayer } from "../lib/myfootball.js";
import { FEED_DAYS, FEED_FILTERS, filterFeed, followFeed } from "../lib/personal.js";
import { toHash } from "../lib/route.js";
import { useMyClub } from "../lib/storage.js";
import { ClubGrid, matchKey, MatchRow, ReportNote, StoryList } from "./blocks.jsx";
import { FollowClubButton, FollowPlayerButton } from "./FollowButtons.jsx";
import { GameweekSources, useGameweekMatches } from "./league.jsx";
import { PinnedBar, usePins, useSyncPins } from "./Pins.jsx";
import { Stat } from "./Stat.jsx";
import { btn, Crest, FormMini, FreshnessLine, Section, useStories } from "./ui.jsx";

const link = "inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2";
const empty = "rounded-md bg-field px-3 py-4 text-muted";
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

/** This gameweek's matches that involve a followed club, live ones first, then any other live match. */
function Matches({ league, clubs, gameweek, matches }) {
  const { days, scores, dated } = matches;
  const now = Date.now();
  const { mine, otherLive } = followedMatches(
    dated,
    clubs.map((c) => c.espnId),
    now,
  );
  const counts = {
    live: dated.filter((m) => matchPhase(m, now) === "live").length,
    upcoming: dated.filter((m) => matchPhase(m, now) === "upcoming").length,
  };
  return (
    <Section
      id="my-matches-heading"
      title="Your matches"
      state={league}
      empty="No fixtures published yet."
      sourceLine={false}
      action={
        <a href="#/matches" className={link}>
          All matches
        </a>
      }
    >
      {(data) =>
        gameweek == null ? (
          <p className={empty}>Fantasy Premier League’s gameweek list is unavailable, so none can be shown.</p>
        ) : (
          <div className="space-y-4">
            {mine.length ? (
              <ul aria-label={`Your clubs in Gameweek ${gameweek}`}>
                {mine.map((m) => (
                  <MatchRow key={matchKey(m)} m={m} now={now} showDate />
                ))}
              </ul>
            ) : (
              <p className={empty}>
                {clubs.length
                  ? `None of your clubs has a dated match in Gameweek ${gameweek}.`
                  : "Follow a club to see its matches here."}
              </p>
            )}
            {otherLive.length > 0 && (
              <div>
                <h3 className="font-display text-lg font-semibold">Also live</h3>
                <ul>
                  {otherLive.map((m) => (
                    <MatchRow key={matchKey(m)} m={m} now={now} />
                  ))}
                </ul>
              </div>
            )}
            <GameweekSources league={data} days={days} scores={scores} dated={dated} counts={counts} />
          </div>
        )
      }
    </Section>
  );
}

function Fixture({ label, m }) {
  return (
    <div>
      <h4 className="text-sm font-semibold text-muted">{label}</h4>
      <ul>
        <MatchRow m={m} showDate />
      </ul>
    </div>
  );
}

function ClubCard({ club, row, league, espn }) {
  const form = league.data?.form?.[club.slug];
  const { live, next, last } = clubMatches(league.data?.fixtures ?? null, club.slug, espn, Date.now());
  const figures = [
    ["Position", row?.rank != null ? ordinal(row.rank) : null],
    ["Points", row?.pts ?? null],
    ["Goal difference", row?.gd != null ? (row.gd > 0 ? `+${row.gd}` : row.gd) : null],
  ];
  return (
    <li className="min-w-0 rounded-lg border border-line bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Crest espnId={club.espnId} size={32} />
        <h3 className="mr-auto font-display text-xl font-semibold">
          <a href={toHash({ name: "club", slug: club.slug })} className="inline-flex min-h-11 items-center">
            {club.shortName}
          </a>
        </h3>
        <FollowClubButton club={club} />
      </div>
      <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
        {figures.map(([k, v]) => (
          <div key={k} className="flex flex-col-reverse">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="num text-2xl leading-none font-bold">
              <Stat value={v} />
            </dd>
          </div>
        ))}
        {form?.length > 0 && (
          <div className="flex flex-col-reverse justify-end">
            <dt className="text-sm text-muted">Form</dt>
            <dd>
              <FormMini entries={form} />
            </dd>
          </div>
        )}
      </dl>
      <div className="mt-2">
        {live && <Fixture label="Live now" m={live} />}
        {next && <Fixture label="Next match" m={next} />}
        {last && <Fixture label="Latest result" m={last} />}
        {!live && !next && !last && (
          <p className="text-sm text-muted">
            {league.status === "loading" ? "Loading fixtures…" : "Fixtures are unavailable."}
          </p>
        )}
      </div>
    </li>
  );
}

function Clubs({ clubs, unavailable, standings, league, espn }) {
  return (
    <div className="space-y-3">
      <Section
        id="my-clubs-heading"
        title="Your clubs"
        state={standings}
        empty="The table isn’t published yet."
        action={
          <a href="#/clubs" className={link}>
            Add clubs
          </a>
        }
      >
        {(data) =>
          clubs.length ? (
            <ul className="grid gap-3 md:grid-cols-2">
              {clubs.map((c) => (
                <ClubCard
                  key={c.slug}
                  club={c}
                  row={data.rows.find((r) => r.id === c.espnId)}
                  league={league}
                  espn={espn}
                />
              ))}
            </ul>
          ) : (
            <p className={empty}>You don’t follow a current club yet.</p>
          )
        }
      </Section>
      {unavailable.map((slug) => (
        <p key={slug} className="flex flex-wrap items-center gap-3 rounded-md bg-field px-3 py-2">
          <span className="min-w-0 flex-1">
            {slug} is not in the current Premier League, so there is nothing to show for it.
          </span>
          <button type="button" className={btn} onClick={() => toggleClub(slug)}>
            Remove <span className="sr-only">{slug}</span>
          </button>
        </p>
      ))}
    </div>
  );
}

/** One watched player: where they are now, this season's figures and what is known about their fitness. */
function PlayerCard({ follow, stats, fpl, stories }) {
  const p = resolvePlayer(follow, stats.data?.players, fpl.data?.players);
  const club = p.club ? clubBySlug(p.club) : null;
  const roster = useSource(club ? `roster:${club.espnId}` : null);
  const squad = roster.data?.players;
  const inSquad = squad?.find((x) => x.id === follow.id);
  const name = inSquad?.name ?? p.name;
  // The whole squad is needed to read a headline correctly (see lib/injuries.js).
  const reports = useMemo(() => (squad ? injuryReports(stories, squad) : null), [stories, squad]);
  const report = inSquad ? reports?.get(follow.id) : null;

  useEffect(() => {
    if (p.listed) updatePlayerLabels({ id: follow.id, name: p.name, club: p.club });
  }, [follow.id, p.listed, p.name, p.club]);

  const a = inSquad?.availability;
  const flagged = a && a.key !== "clear" && a.key !== "unknown";
  const position = inSquad?.position || p.position;
  const figures = p.figures && [
    ["Appearances", p.figures.apps],
    ["Goals", p.figures.goals],
    ["Assists", p.figures.assists],
    ...(p.figures.goalkeeper ? [["Saves", p.figures.saves]] : []),
  ];
  return (
    <li className="min-w-0 rounded-lg border border-line bg-surface p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-xl font-semibold break-words">
            <a href={toHash({ name: "player", playerId: follow.id })} className="inline-flex min-h-11 items-center">
              {name}
            </a>
          </h3>
          <p className="text-sm text-muted">
            {club ? club.shortName : "Club not known"}
            {position ? ` · ${position}` : ""}
          </p>
        </div>
        <FollowPlayerButton player={{ id: follow.id, name, club: p.club }} />
      </div>
      {figures ? (
        <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
          {figures.map(([k, v]) => (
            <div key={k} className="flex flex-col-reverse">
              <dt className="text-sm text-muted">{k}</dt>
              <dd className="num text-2xl leading-none font-bold">
                <Stat value={v} />
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-2 text-sm text-muted">
          {stats.status === "loading" ? "Loading figures…" : "This season’s figures aren’t available."}
        </p>
      )}
      <div className="mt-2 text-sm">
        {!club ? (
          <p className="text-muted">Availability isn’t known without a current club.</p>
        ) : !squad ? (
          <p className="text-muted">
            {roster.status === "error" ? "Availability couldn’t be loaded." : "Loading availability…"}
          </p>
        ) : !inSquad ? (
          <p className="text-muted">
            {p.listed
              ? `Not in ESPN’s current squad list for ${club.shortName}, so availability isn’t shown.`
              : "Not in the current league data. Nothing more is known here."}
          </p>
        ) : (
          <>
            {flagged ? (
              <p className="font-semibold text-warn">
                ESPN: {a.label}
                {a.detail ? `: ${a.detail}` : ""}
              </p>
            ) : a?.key === "unknown" ? (
              <p className="text-muted">ESPN’s injury record for this player is unreadable.</p>
            ) : (
              !isAbsenceReport(report) && <p className="text-muted">ESPN lists no injury or suspension.</p>
            )}
            {report && <ReportNote report={report} now={Date.now()} />}
            {isAbsenceReport(report) && !flagged && (
              <p className="text-muted">ESPN doesn’t list an injury for this player yet.</p>
            )}
          </>
        )}
      </div>
    </li>
  );
}

function Players({ players, stats, fpl, stories }) {
  return (
    <section aria-labelledby="my-players-heading">
      <div className="mb-3 flex items-end justify-between gap-3">
        <h2 id="my-players-heading" className="font-display text-2xl leading-tight font-semibold">
          Your players
        </h2>
        <a href={toHash({ name: "search", query: "", type: "players" })} className={link}>
          Find players
        </a>
      </div>
      {players.length ? (
        <>
          <ul className="grid gap-3 md:grid-cols-2">
            {players.map((f) => (
              <PlayerCard key={f.id} follow={f} stats={stats} fpl={fpl} stories={stories} />
            ))}
          </ul>
          <FreshnessLine
            label="Season figures: ESPN, via this site's pipeline. Availability: ESPN squad lists, with recent news reports"
            at={stats.data?.playersAt ?? null}
          />
        </>
      ) : (
        <p className={empty}>You don’t follow any players yet. Use Follow on a squad or player page.</p>
      )}
    </section>
  );
}

const TRANSFER = {
  confirmed: { label: "Confirmed", className: "bg-ink text-chalk" },
  reported: { label: "Reported", className: "border border-line text-ink" },
};

/** A story list that says, under each story, why it is there and whether a transfer is done or only reported. */
function Feed({ entries }) {
  const byId = new Map(entries.map((e) => [e.story.id, e]));
  return (
    <StoryList
      stories={entries.map((e) => e.story)}
      note={(s) => {
        const { reasons, transfer } = byId.get(s.id);
        if (!reasons.length && !transfer) return null;
        return (
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {transfer && (
              <span
                className={`rounded-sm px-1.5 py-0.5 text-xs font-semibold tracking-wide uppercase ${TRANSFER[transfer].className}`}
              >
                {TRANSFER[transfer].label}
              </span>
            )}
            {reasons.map((r) => (
              <span key={r.label} className="font-semibold text-accent">
                {r.label}
              </span>
            ))}
          </p>
        );
      }}
    />
  );
}

function News({ news, stories, follows }) {
  const [filter, setFilter] = useState("all");
  const feed = useMemo(() => followFeed(stories, follows, Date.now()), [stories, follows]);
  const following = follows.clubs.length > 0 || follows.players.length > 0;
  const entries = filterFeed(feed, filter);
  return (
    <div className="space-y-10">
      {following && (
        <Section id="my-news-heading" title="Your news" state={news} empty="No stories in the news file.">
          {() => (
            <>
              <div role="group" aria-label="Filter your news" className="mb-2 flex flex-wrap gap-2">
                {FEED_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={filter === f.id}
                    onClick={() => setFilter(f.id)}
                    className={`min-h-11 min-w-11 rounded-md border px-3 font-semibold ${
                      filter === f.id
                        ? "border-accent bg-accent text-accent-ink"
                        : "border-line bg-surface hover:border-ink"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <p role="status" className="text-sm text-muted">
                {plural(entries.length, "story", "stories")} from the last {FEED_DAYS} days
              </p>
              {entries.length ? (
                <Feed entries={entries.slice(0, 15)} />
              ) : (
                <p className={empty}>No stories match this filter.</p>
              )}
            </>
          )}
        </Section>
      )}
      {filter !== "league" && (
        <Section id="league-news-heading" title="Around the league" state={news} empty="No stories in the news file.">
          {() =>
            feed.league.length ? (
              <Feed entries={feed.league} />
            ) : (
              <p className={empty}>No other headlines: the recent ones are already in your news.</p>
            )
          }
        </Section>
      )}
    </div>
  );
}

export default function MyFootball() {
  const follows = useFollows();
  const { slug: primary } = useMyClub();
  const { clubs, unavailable } = useMemo(() => followedClubs(follows, primary), [follows, primary]);
  const nothing = !clubs.length && !unavailable.length && !follows.players.length;
  // Kept for the whole visit, so following a first club doesn't take the list away from under the pointer.
  const [startedEmpty] = useState(nothing);

  const standings = useSource("standings");
  const league = useSource("league");
  const news = useSource("news");
  const stats = useSource(follows.players.length ? "stats" : null);
  const fpl = useSource(follows.players.length ? "fpl" : null);
  const stories = useStories(news.data);
  const gameweek = defaultGameweek(league.data?.gameweeks ?? null);
  const matches = useGameweekMatches(league.data, gameweek, { poll: true });
  useSyncPins(matches.dated, gameweek);
  const espn = useMemo(
    () => (matches.scores.data ? [...matches.scores.data.results, ...matches.scores.data.fixtures] : []),
    [matches.scores.data],
  );
  const pins = usePins();
  const newsFollows = useMemo(() => ({ clubs, primary, players: follows.players }), [clubs, primary, follows.players]);

  return (
    <div className="space-y-10">
      <header>
        <h1 className="page-title">My Football</h1>
        <p className="mt-1 text-muted">
          {nothing
            ? "Your own home page: the clubs and players you follow. No account; it is saved in this browser only."
            : `Following ${plural(clubs.length, "club")} and ${plural(follows.players.length, "player")}, with ${plural(pins.length, "pinned match", "pinned matches")}. Saved in this browser only.`}
        </p>
      </header>

      {(startedEmpty || nothing) && (
        <section aria-labelledby="start-heading">
          <h2 id="start-heading" className="mb-1 font-display text-2xl font-semibold">
            Start by following
          </h2>
          <p className="mb-3 text-muted">
            Choose clubs here. To follow a player, use Follow on a squad or{" "}
            <a href={toHash({ name: "search", query: "", type: "players" })} className="text-accent underline">
              search for one
            </a>
            .
          </p>
          <ClubGrid clubs={CLUBS} detailed action={(c) => <FollowClubButton club={c} compact={primary === c.slug} />} />
        </section>
      )}

      {!nothing && (
        <>
          <Matches league={league} clubs={clubs} gameweek={gameweek} matches={matches} />
          <Clubs clubs={clubs} unavailable={unavailable} standings={standings} league={league} espn={espn} />
          <Players players={follows.players} stats={stats} fpl={fpl} stories={stories} />
        </>
      )}
      <News news={news} stories={stories} follows={newsFollows} />
      <PinnedBar matches={[]} />
    </div>
  );
}
