import { useMemo } from "react";
import { GitCompareArrows } from "lucide-react";
import { clubByEspnId } from "../config/clubs.js";
import { readableOn } from "../lib/accent.js";
import { useSource } from "../lib/data.js";
import { fmtBirthDate, fmtDay } from "../lib/format.js";
import { fixtureRun, fmtPrice, fromGameweek, minutesShare } from "../lib/fpl.js";
import { isAbsenceReport, reportFor } from "../lib/injuries.js";
import { playerClub } from "../lib/player.js";
import { profileCards, standout } from "../lib/profile.js";
import { toHash } from "../lib/route.js";
import { titleFor } from "../lib/titles.js";
import { ReportNote } from "./blocks.jsx";
import { FollowPlayerButton } from "./FollowButtons.jsx";
import { FixtureRun, one, pct } from "./FplShared.jsx";
import PlayerCharts from "./PlayerCharts.jsx";
import { Stat } from "./Stat.jsx";
import { Board, btn, Crest, FreshnessLine, ResultChip, Section, useStories, useTitle } from "./ui.jsx";

const UNAVAILABLE = "Not listed by ESPN";

/** ESPN's photo when there is one; otherwise the initials, said to be a stand-in. Never a guessed address. */
function Photo({ src, name }) {
  const frame = "size-28 shrink-0 rounded-lg sm:size-36";
  if (src) return <img src={src} alt={name} width={144} height={144} className={`${frame} bg-field object-cover`} />;
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("");
  return (
    <div className={`${frame} flex flex-col items-center justify-center border border-line bg-field text-center`}>
      <span aria-hidden="true" className="font-display text-5xl font-bold">
        {initials}
      </span>
      <span className="px-1 text-xs leading-tight text-muted">No photo from ESPN</span>
    </div>
  );
}

/** The identity slab: photo, name, club, position, number and the other facts ESPN gives. */
function Hero({ a, club, player }) {
  const number = a.jersey ?? (player?.jersey || null);
  const facts = [
    ["Position", a.position ?? player?.position ?? UNAVAILABLE],
    ["Shirt number", number ?? UNAVAILABLE],
    [
      "Nationality",
      a.nationality ? (
        <span className="inline-flex items-center gap-1.5">
          {a.flag && <img src={a.flag} alt="" width={20} height={20} className="size-5 object-contain" />}
          {a.nationality}
        </span>
      ) : (
        UNAVAILABLE
      ),
    ],
    // The roster's date of birth (a real date); ESPN's display string is day/month and easy to misread.
    ["Age", a.age != null ? `${a.age}${player?.dob ? ` (born ${fmtBirthDate(player.dob)})` : ""}` : UNAVAILABLE],
    ["Height", a.height ?? UNAVAILABLE],
  ];
  const availability = player?.availability;
  const flagged = availability && availability.key !== "clear" && availability.key !== "unknown";
  return (
    <Board className="relative overflow-hidden rounded-lg">
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-2"
        style={{ background: club ? readableOn(club.colors.primary, 3, "#FFFFFF") : "var(--color-board-line)" }}
      />
      <div className="flex flex-col gap-4 p-4 pt-6 sm:flex-row sm:items-center sm:p-6 sm:pt-8">
        <Photo src={a.photo ?? player?.photo ?? null} name={a.name} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="page-title break-words">{a.name}</h1>
              <p className="mt-1">
                {club ? (
                  <a
                    href={toHash({ name: "club", slug: club.slug })}
                    className="inline-flex min-h-11 items-center gap-2 text-lg font-semibold underline-offset-2 hover:underline"
                  >
                    <Crest espnId={club.espnId} size={28} /> {club.name}
                  </a>
                ) : (
                  <span className="text-muted">{a.teamName ?? "Club not listed by ESPN"}</span>
                )}
              </p>
            </div>
            {number && (
              <span aria-hidden="true" className="num text-7xl leading-none font-bold text-muted">
                {number}
              </span>
            )}
          </div>
          <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt className="text-sm text-muted">{k}</dt>
                <dd className={v === UNAVAILABLE ? "text-muted" : "font-semibold"}>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {flagged && <p className="font-semibold text-warn">ESPN: {availability.label}</p>}
            <a href={toHash({ name: "compare", a: a.id, b: null })} className={btn}>
              <GitCompareArrows aria-hidden="true" className="size-4" /> Compare
            </a>
            <FollowPlayerButton player={{ id: a.id, name: a.name, club: club?.slug ?? null }} />
          </div>
        </div>
      </div>
    </Board>
  );
}

/** ESPN's availability for the player, and any recent injury report from the news (rule 3). */
function Availability({ club, player, report }) {
  if (!club) return <p className="text-muted">Not at a Premier League club, so availability isn’t tracked here.</p>;
  if (!player) return <p className="text-muted">Not in ESPN’s current squad list for {club.name}.</p>;
  const a = player.availability;
  const flagged = a && a.key !== "clear" && a.key !== "unknown";
  return (
    <div className="space-y-1">
      {flagged ? (
        <p className="font-semibold text-warn">
          ESPN: {a.label}
          {a.detail ? `: ${a.detail}` : ""}
        </p>
      ) : a?.key === "unknown" ? (
        <p className="text-muted">ESPN’s injury record for this player is unreadable.</p>
      ) : (
        <p>
          ESPN lists no injury or suspension. <span className="text-muted">Its list can lag club news.</span>
        </p>
      )}
      {report && <ReportNote report={report} now={Date.now()} />}
      {report && isAbsenceReport(report) && !flagged && (
        <p className="text-sm text-muted">Recent news reports an injury ESPN doesn’t list yet.</p>
      )}
    </div>
  );
}

function SeasonStats({ player, minutes, league }) {
  const cards = profileCards(player, minutes);
  return (
    <>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {cards.map((c) => (
          <div key={c.key} className="flex flex-col-reverse justify-end rounded-md border border-line bg-surface p-3">
            <dt className="text-sm text-muted">
              {c.label}
              {c.note && <sup> {c.note}</sup>}
            </dt>
            <dd className="num text-4xl leading-none font-bold">
              <Stat value={c.value} />
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm text-muted">
        “–” means the source doesn’t provide that figure for this player; it is not a zero. Per 90 minutes is ESPN’s
        total divided by FPL’s minutes, shown from 90 minutes played. Starts are appearances less substitute
        appearances.
      </p>
      <FreshnessLine
        label={
          minutes
            ? "Minutes: Fantasy Premier League, via this site's pipeline"
            : "Minutes: no Fantasy Premier League match for this player, so not shown"
        }
        at={minutes ? league.data?.minutesAt : null}
      />
    </>
  );
}

/** The player's Fantasy figures, shown only when the pipeline matched the ESPN and FPL records. */
function Fantasy({ fpl, playerId }) {
  const p = fpl.players.find((x) => x.espn === playerId);
  if (!p)
    return (
      <p className="rounded-md bg-field px-3 py-4 text-muted">
        No Fantasy Premier League record could be matched to this player with confidence, so none is shown.
      </p>
    );
  const run = fixtureRun(fpl.clubs[p.club], fromGameweek(fpl), 5);
  const figures = [
    ["Price", fmtPrice(p.price)],
    ["Total points", p.points],
    ["Form", one(p.form)],
    ["Points per match", one(p.ppg)],
    ["Share of minutes", pct(minutesShare(p, fpl.clubs[p.club]))],
    ["Selected by", p.owned == null ? null : `${one(p.owned)}%`],
  ];
  return (
    <div className="space-y-3 rounded-lg border border-line bg-surface p-3">
      <dl className="grid grid-cols-3 gap-3 lg:grid-cols-6">
        {figures.map(([k, v]) => (
          <div key={k} className="flex min-w-0 flex-col-reverse justify-end">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="num text-2xl font-bold">
              <Stat value={v} />
            </dd>
          </div>
        ))}
      </dl>
      <div>
        <p className="text-sm font-semibold">
          Next five gameweeks, FPL difficulty{run.difficulty != null && `, average ${run.difficulty.toFixed(1)}`}
        </p>
        <FixtureRun run={run} />
      </div>
      {p.news && <p className="text-sm">FPL news: {p.news}</p>}
      <p className="flex flex-wrap gap-x-4">
        <a
          href={`#/fpl?view=compare&a=${p.id}`}
          className="inline-flex min-h-11 items-center font-semibold text-accent underline"
        >
          See FPL figures side by side
        </a>
        <a href="#/fpl?view=squad" className="inline-flex min-h-11 items-center font-semibold text-accent underline">
          Open my squad planner
        </a>
      </p>
    </div>
  );
}

function GameLog({ games, keeper }) {
  const recent = games.slice(0, 10);
  const columns = keeper
    ? [
        ["saves", "Sv", "Saves"],
        ["shotsFaced", "SF", "Shots faced"],
        ["goalsConceded", "GC", "Goals conceded"],
      ]
    : [
        ["totalGoals", "G", "Goals"],
        ["goalAssists", "A", "Assists"],
        ["totalShots", "Sh", "Shots"],
        ["shotsOnTarget", "SoT", "Shots on target"],
        ["foulsCommitted", "Fls", "Fouls committed"],
      ];
  const th = "num px-1 py-2 text-right font-semibold";
  return (
    <>
      <div
        className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0"
        tabIndex={0}
        role="region"
        aria-label="Recent matches table"
      >
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">Recent league matches, newest first</caption>
          <thead>
            <tr className="border-b-2 border-ink text-sm text-muted">
              <th scope="col" className="py-2 pr-2 font-semibold">
                Date
              </th>
              <th scope="col" className="py-2 pr-2 font-semibold">
                Opponent
              </th>
              <th scope="col" className="py-2 pr-2 font-semibold">
                Result
              </th>
              <th scope="col" className={th}>
                <abbr title="Minutes">Min</abbr>
              </th>
              {columns.map(([key, short, long]) => (
                <th key={key} scope="col" className={th}>
                  <abbr title={long}>{short}</abbr>
                </th>
              ))}
              <th scope="col" className={th}>
                <abbr title="Yellow / red cards">Cards</abbr>
              </th>
              <th scope="col" className="py-2 pl-3 font-semibold">
                Of note
              </th>
            </tr>
          </thead>
          <tbody>
            {recent.map((g) => {
              const opp = clubByEspnId(g.opponentId);
              const s = g.stats;
              const cards = [s.yellowCards ? `${s.yellowCards}Y` : "", s.redCards ? `${s.redCards}R` : ""]
                .filter(Boolean)
                .join(" ");
              const note = standout(g, keeper);
              return (
                <tr key={g.eventId} className={`border-b border-line ${note ? "bg-accent-soft" : ""}`}>
                  <td className="py-1.5 pr-2 pl-1 whitespace-nowrap">{g.date ? fmtDay(g.date) : "–"}</td>
                  <td className="py-1.5 pr-2">
                    <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
                      {g.home != null && (
                        <abbr title={g.home ? "Home" : "Away"} className="num w-4 text-muted no-underline">
                          {g.home ? "H" : "A"}
                        </abbr>
                      )}
                      {opp && <Crest espnId={opp.espnId} size={18} />}
                      <span>{opp?.shortName ?? g.opponent ?? "–"}</span>
                    </span>
                  </td>
                  <td className="py-1.5 pr-2">
                    <a
                      href={toHash({ name: "match", eventId: g.eventId })}
                      className="inline-flex min-h-11 items-center gap-1.5 underline-offset-2 hover:underline sm:min-h-0"
                    >
                      {g.result && <ResultChip result={g.result} />}
                      <span className="num">
                        {g.teamScore != null && g.oppScore != null ? `${g.teamScore}–${g.oppScore}` : "–"}
                      </span>
                      <span className="sr-only">, match centre</span>
                    </a>
                  </td>
                  <td className="num px-1 py-1.5 text-right">
                    <Stat value={null} title="ESPN's match log has no minutes" />
                  </td>
                  {columns.map(([key]) => (
                    <td key={key} className="num px-1 py-1.5 text-right text-lg">
                      <Stat value={s[key] ?? null} />
                    </td>
                  ))}
                  <td className="num px-1 py-1.5 text-right whitespace-nowrap">
                    {cards || <span className="text-muted">none</span>}
                  </td>
                  <td className="py-1.5 pl-3 text-sm font-semibold whitespace-nowrap">{note}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-sm text-muted">
        Minutes show “–” because ESPN’s match log doesn’t give them. “Of note” marks{" "}
        {keeper ? "matches with no goals conceded" : "goals and assists"}; it isn’t a rating.
      </p>
    </>
  );
}

export default function PlayerPage({ playerId }) {
  const athlete = useSource(`athlete:${playerId}`);
  const a = athlete.data;
  const club = a ? playerClub(a.teamId) : null;
  const roster = useSource(club ? `roster:${club.espnId}` : null);
  const player = roster.data?.players?.find((p) => p.id === playerId) ?? null;
  const gamelog = useSource(`gamelog:${playerId}`);
  const league = useSource("league");
  const news = useSource("news");
  const stories = useStories(news.data);
  const squad = roster.data?.players ?? null;
  const report = useMemo(
    () => (player && squad ? reportFor(stories, squad, player.id) : null),
    [stories, player, squad],
  );
  useTitle(titleFor({ name: "player", playerId }, { playerName: a?.name }));
  const minutes = league.data?.minutes?.[playerId] ?? null;
  const fpl = useSource("fpl");
  const keeper = player?.group === "Goalkeepers" || /keeper/i.test(a?.position ?? "");

  return (
    <div className="space-y-10">
      {!a && <h1 className="sr-only">Player profile</h1>}
      <Section
        id="player-heading"
        title={a ? "Profile" : "Player"}
        hideTitle={a != null}
        state={athlete}
        empty="ESPN has no profile for this player."
      >
        {(data) => <Hero a={data} club={club} player={player} />}
      </Section>

      {a && (
        <Section id="availability-heading" title="Availability" state={club ? roster : athlete}>
          {() => <Availability club={club} player={player} report={report} />}
        </Section>
      )}

      {club && (
        <Section
          id="season-heading"
          title={player?.season ? `Season: ${player.season}` : "Season"}
          state={roster}
          empty="ESPN hasn’t published this squad yet."
        >
          {() =>
            player ? (
              <SeasonStats player={player} minutes={minutes} league={league} />
            ) : (
              <p className="rounded-md bg-field px-3 py-6 text-muted">
                Not in ESPN’s current squad list for {club.name}, so no season totals.
              </p>
            )
          }
        </Section>
      )}

      {gamelog.data?.games.length > 0 && (
        <Section id="trends-heading" title="Recent trends" state={gamelog} sourceLine={false}>
          {(data) => <PlayerCharts games={data.games} keeper={keeper} />}
        </Section>
      )}

      <Section
        id="recent-heading"
        title="Recent league matches"
        state={gamelog}
        empty="No league appearances this season."
      >
        {(data) =>
          data.games.length ? (
            <GameLog games={data.games} keeper={keeper} />
          ) : (
            <p className="rounded-md bg-field px-3 py-6 text-muted">No league appearances this season.</p>
          )
        }
      </Section>

      {club && (
        <Section id="fantasy-heading" title="Fantasy Premier League" state={fpl}>
          {(data) => <Fantasy fpl={data} playerId={playerId} />}
        </Section>
      )}
    </div>
  );
}
