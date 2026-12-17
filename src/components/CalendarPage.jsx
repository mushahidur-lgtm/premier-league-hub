import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Copy, Download } from "lucide-react";
import { CLUBS, clubByEspnId, clubBySlug } from "../config/clubs.js";
import { SITE_URL } from "../config/site.js";
import {
  addMonths,
  agendaDays,
  awaitingDate,
  calendarMatches,
  difficultyIndex,
  doubleFor,
  filterCalendar,
  gameweekShape,
  groupByDay,
  monthDays,
  monthGrid,
} from "../lib/calendar.js";
import { useSource } from "../lib/data.js";
import { fixtureRun, fromGameweek } from "../lib/fpl.js";
import { dayAsDate, dayKey, monthsForDays } from "../lib/fixtures.js";
import { fmtDate, tzShort } from "../lib/format.js";
import { buildIcs, ESTIMATED_MINUTES } from "../lib/ics.js";
import { fixtureAsMatch } from "../lib/league.js";
import { isPinned } from "../lib/pins.js";
import { DAY_SHOWS, toHash } from "../lib/route.js";
import { useFollowedIds } from "./EventStream.jsx";
import { FDR_STYLE } from "./FplShared.jsx";
import { MatchCard } from "./MatchCard.jsx";
import { matchKey } from "./blocks.jsx";
import { usePins, useSyncPins } from "./Pins.jsx";
import { Board, btn, FreshnessLine, Skeleton } from "./ui.jsx";

const SHOW_LABEL = {
  all: "Any status",
  live: "Live",
  upcoming: "Upcoming",
  awaiting: "Awaiting status",
  completed: "Completed",
  postponed: "Postponed or cancelled",
};
const SPAN_LABEL = {
  today: "Today",
  week: "Next 7 days",
  weekend: "This weekend",
  month: "Whole month",
  range: "Custom range",
};

const day = (key, options) => fmtDate(dayAsDate(key), { timeZone: "UTC", ...options });
const longDay = (key) => day(key, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const shortDay = (key) => day(key, { weekday: "short", day: "numeric", month: "short" });
const monthName = (month) => day(`${month}-01`, { month: "long", year: "numeric" });
const control = "min-h-11 rounded-md border border-line bg-surface px-2 font-semibold";
const tab = (on) =>
  `inline-flex min-h-11 items-center justify-center rounded-md border px-3 text-sm font-semibold ${
    on ? "border-ink bg-ink text-chalk" : "border-line bg-surface hover:border-ink"
  }`;

/** The clock, looked at again every minute so "today" rolls over at midnight. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60e3);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Both sides' FPL fixture difficulty. The number is always shown; colour only repeats it. */
function Difficulty({ m, index }) {
  const home = clubByEspnId(m.home?.id);
  const away = clubByEspnId(m.away?.id);
  const d = home && away ? index.get(`${home.slug}-${away.slug}`) : null;
  if (!d) return null;
  const chip = (club, level) => (
    <span
      className={`num inline-flex items-center gap-1 rounded-sm px-1.5 text-sm leading-6 font-semibold ${
        FDR_STYLE[level] ?? "border border-line bg-surface text-ink"
      }`}
    >
      {club.abbr} {level ?? "–"}
      <span className="sr-only">
        {" "}
        ({club.shortName}’s difficulty {level ?? "not rated"} of 5)
      </span>
    </span>
  );
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
      <span>FPL difficulty (1 easiest, 5 hardest):</span>
      {chip(home, d.home)}
      {chip(away, d.away)}
    </p>
  );
}

/** One match with what the calendar adds: FPL's difficulty, double gameweek, and a moved date. */
function CalendarMatch({ m, now, pins, index, shape }) {
  const doubles = doubleFor(m, shape).map((s) => clubBySlug(s)?.abbr);
  const home = clubByEspnId(m.home?.id);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <MatchCard
        m={m}
        now={now}
        gw={m.gameweek ?? null}
        tag={m.gameweek ? `Gameweek ${m.gameweek}` : null}
        pinnable
        pinned={isPinned(pins, m)}
      />
      {doubles.length > 0 && <p className="text-sm font-semibold">Double gameweek for {doubles.join(" and ")} (FPL)</p>}
      {m.movedFrom && (
        <p className="text-sm text-warn">
          Moved: ESPN still lists this as postponed on {shortDay(dayKey(m.movedFrom))}; the date shown is Fantasy
          Premier League’s.
        </p>
      )}
      <Difficulty m={m} index={index} />
      {home && (
        <a
          href={toHash({ name: "fpl", view: "fixtures", club: home.slug })}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-accent underline underline-offset-2"
        >
          Plan around {home.shortName} in Fantasy
        </a>
      )}
    </div>
  );
}

/** A club's next gameweeks (1, 3 or 5), from FPL's list: blanks and doubles show as they are. */
function Run({ club, fpl, league, n, href }) {
  const from = fpl ? fromGameweek(fpl) : null;
  const run = fpl && from != null ? fixtureRun(fpl.clubs[club.slug], from, n) : null;
  return (
    <section aria-labelledby="run-heading" className="space-y-2 rounded-md border border-line bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="run-heading" className="mr-auto text-lg font-semibold">
          {club.shortName}: next {n === 1 ? "gameweek" : `${n} gameweeks`}
        </h2>
        {[1, 3, 5].map((k) => (
          <a key={k} href={href(k)} aria-current={k === n ? "true" : undefined} className={tab(k === n)}>
            {k === 1 ? "Next 1" : `Next ${k}`}
          </a>
        ))}
      </div>
      {run ? (
        <>
          <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-5">
            {run.weeks.map((w) => (
              <li key={w.gw} className="rounded-md bg-field px-2 py-1">
                <p className="text-sm font-semibold">
                  GW {w.gw}
                  {w.fixtures.length > 1 && <span className="ml-1 text-accent">double</span>}
                </p>
                {w.fixtures.length ? (
                  w.fixtures.map((f) => (
                    <p key={`${f.opp}-${f.home}`} className="num text-sm">
                      {f.home ? "v" : "at"} {clubBySlug(f.opp)?.abbr ?? f.opp}{" "}
                      <span
                        className={`rounded-sm px-1 text-xs font-semibold ${FDR_STYLE[f.fdr] ?? "border border-line"}`}
                      >
                        {f.fdr ?? "–"}
                      </span>
                      <span className="sr-only"> difficulty {f.fdr ?? "not rated"}</span>
                    </p>
                  ))
                ) : (
                  <p className="text-sm text-muted">Blank gameweek</p>
                )}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">
            {run.matches} {run.matches === 1 ? "fixture" : "fixtures"}
            {run.difficulty != null ? `, average difficulty ${run.difficulty}` : ""}. Gameweeks and difficulty are
            Fantasy Premier League’s.
          </p>
        </>
      ) : (
        <p className="text-muted">
          {league ? "Fantasy Premier League’s fixture list is unavailable right now." : "Loading…"}
        </p>
      )}
    </section>
  );
}

/** Download a text file from the page, no server involved. */
function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** #/calendar: a month grid or an agenda of the same fixtures, with filters, FPL context and .ics export. */
export default function CalendarPage({ route }) {
  const now = useNow();
  const today = dayKey(new Date(now));
  const league = useSource("league");
  const fpl = useSource("fpl");
  const pins = usePins();
  const followed = useFollowedIds();
  const fixtures = league.data?.fixtures ?? null;

  const month = route.month ?? today.slice(0, 7);
  const days = useMemo(
    () => (route.view === "month" ? monthDays(month) : agendaDays({ ...route, month }, today)),
    [route, month, today],
  );
  const months = useSource(`months:${monthsForDays(days).join(",")}`);
  const espn = months.data?.matches;
  const all = useMemo(() => calendarMatches(days, espn ?? [], fixtures), [days, espn, fixtures]);
  useSyncPins(all);

  const shape = useMemo(
    () =>
      gameweekShape(
        fixtures,
        CLUBS.map((c) => c.slug),
      ),
    [fixtures],
  );
  const index = useMemo(() => difficultyIndex(fpl.data ?? null), [fpl.data]);
  const ctx = { now, followed, isPinned: (m) => isPinned(pins, m), shape };
  const shown = filterCalendar(all, route, ctx);
  const byDay = useMemo(() => groupByDay(shown), [shown]);

  const club = route.club ? clubBySlug(route.club) : null;
  const href = (patch) => toHash({ ...route, ...patch });
  const go = (patch) => {
    window.location.hash = href(patch);
  };
  const selected =
    route.date && days.includes(route.date) ? route.date : days.includes(today) ? today : (days[0] ?? today);
  const loading = !months.data && months.status !== "error";
  const failed = months.status === "error";
  const filtered =
    route.club ||
    route.who !== "all" ||
    route.show !== "all" ||
    route.gw ||
    route.weeks !== "all" ||
    route.side !== "all";

  const [notice, setNotice] = useState("");
  const asMatch = (f) => ({ ...fixtureAsMatch(f), gameweek: f.gameweek });
  const slugsOfFollowed = [...followed].map((id) => clubByEspnId(id)?.slug).filter(Boolean);
  const seasonSlugs = club ? [club.slug] : slugsOfFollowed;
  const seasonFixtures = useMemo(
    () =>
      (fixtures ?? [])
        .filter((f) => f.kickoff && !f.finished && (seasonSlugs.includes(f.home) || seasonSlugs.includes(f.away)))
        .map(asMatch),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fixtures, seasonSlugs.join(",")],
  );
  const awaiting = useMemo(
    () =>
      awaitingDate(fixtures).filter(
        (m) =>
          (!club || m.home.id === club.espnId || m.away.id === club.espnId) &&
          (route.who !== "followed" || followed.has(m.home.id) || followed.has(m.away.id)),
      ),
    [fixtures, club, route.who, followed],
  );

  function save(matches, label) {
    const host = new URL(SITE_URL).hostname;
    const { text, count, left } = buildIcs(matches, {
      now: new Date(),
      season: league.data?.season && /^\d{4}-\d{2}$/.test(league.data.season) ? league.data.season : null,
      host,
      siteUrl: SITE_URL,
      name: `Premier League fixtures: ${label}`,
    });
    if (!count) {
      setNotice("Nothing to save: no dated, confirmed fixtures in this selection.");
      return;
    }
    download(`premier-league-${(club?.slug ?? label).replace(/\W+/g, "-")}-${today}.ics`, text);
    const out = left.undated + left.postponed + left.unknown + left.duplicate;
    setNotice(
      `Saved ${count} ${count === 1 ? "fixture" : "fixtures"} to a calendar file.` +
        (out
          ? ` Left out ${out}: ${[
              left.postponed && `${left.postponed} postponed or cancelled`,
              left.undated && `${left.undated} without a date`,
              left.unknown && `${left.unknown} not from a Premier League club`,
              left.duplicate && `${left.duplicate} listed twice`,
            ]
              .filter(Boolean)
              .join(", ")}.`
          : ""),
    );
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setNotice("Link copied. It opens this calendar with the same view and filters.");
    } catch {
      setNotice("Couldn’t copy automatically. The address in your browser’s bar is the link.");
    }
  }

  const blankDoubleWeeks = [...shape]
    .filter(
      ([gw, s]) =>
        gw >= (fixtures ? (league.data?.gameweeks?.find((g) => !g.finished)?.id ?? 1) : 1) &&
        (s.blank.length || s.double.length),
    )
    .sort((a, b) => a[0] - b[0])
    .slice(0, 6);
  const abbrs = (list) => list.map((s) => clubBySlug(s)?.abbr).join(", ");

  const heading = route.view === "month" ? monthName(month) : SPAN_LABEL[route.span];

  const cardsFor = (key) =>
    (byDay.get(key) ?? []).map((m) => (
      <CalendarMatch key={matchKey(m)} m={m} now={now} pins={pins} index={index} shape={shape} />
    ));

  return (
    <div className="space-y-6">
      <Board className="rounded-lg p-4 sm:p-6">
        <h1 className="page-title">Fixture calendar</h1>
        <p className="mt-1 text-muted">
          {heading}. Dates and times in your timezone ({tzShort(dayAsDate(days[0]))}). Gameweek numbers and difficulty
          are Fantasy Premier League’s.
        </p>
      </Board>

      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Calendar view" className="flex gap-1">
          <a
            href={href({
              view: "month",
              month: days[0].slice(0, 7) === today.slice(0, 7) ? null : days[0].slice(0, 7),
              date: null,
            })}
            aria-current={route.view === "month" ? "page" : undefined}
            className={tab(route.view === "month")}
          >
            Month
          </a>
          <a
            href={href({
              view: "agenda",
              span: route.view === "month" ? "month" : route.span,
              month: route.view === "month" ? route.month : route.month,
              date: null,
            })}
            aria-current={route.view === "agenda" ? "page" : undefined}
            className={tab(route.view === "agenda")}
          >
            Agenda
          </a>
        </nav>
        <button type="button" className={`${btn} ml-auto gap-2 px-3`} onClick={copyLink}>
          <Copy aria-hidden="true" className="size-4" />
          Copy link
        </button>
      </div>

      {(route.view === "month" || route.span === "month") && (
        <nav aria-label="Choose a month" className="flex items-center gap-2">
          <a href={href({ month: addMonths(month, -1), date: null })} className={btn} aria-label="Previous month">
            <ChevronLeft aria-hidden="true" className="size-5" />
          </a>
          <p className="min-w-0 flex-1 text-center font-display text-xl font-semibold">{monthName(month)}</p>
          <a href={href({ month: addMonths(month, 1), date: null })} className={btn} aria-label="Next month">
            <ChevronRight aria-hidden="true" className="size-5" />
          </a>
          {month !== today.slice(0, 7) && (
            <a href={href({ month: null, date: null })} className={`${btn} px-3 text-sm`}>
              This month
            </a>
          )}
        </nav>
      )}
      {route.view === "agenda" && (
        <div className="flex flex-wrap items-end gap-2">
          <nav aria-label="Agenda range" className="flex flex-wrap gap-1">
            {Object.keys(SPAN_LABEL).map((s) => (
              <a
                key={s}
                href={href({ span: s })}
                aria-current={route.span === s ? "true" : undefined}
                className={tab(route.span === s)}
              >
                {SPAN_LABEL[s]}
              </a>
            ))}
          </nav>
          {route.span === "range" && (
            <>
              <label className="text-sm">
                <span className="block text-muted">From</span>
                <input
                  type="date"
                  value={days[0]}
                  min="2000-01-01"
                  max="2100-12-31"
                  onChange={(e) => e.target.value && go({ from: e.target.value })}
                  className={control}
                />
              </label>
              <label className="text-sm">
                <span className="block text-muted">To</span>
                <input
                  type="date"
                  value={days[days.length - 1]}
                  min="2000-01-01"
                  max="2100-12-31"
                  onChange={(e) => e.target.value && go({ from: days[0], to: e.target.value })}
                  className={control}
                />
              </label>
            </>
          )}
        </div>
      )}

      <div role="group" aria-label="Filters" className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="block text-muted">Club</span>
          <select value={route.club ?? ""} onChange={(e) => go({ club: e.target.value || null })} className={control}>
            <option value="">All clubs</option>
            {CLUBS.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.shortName}
              </option>
            ))}
          </select>
        </label>
        {club && (
          <label className="text-sm">
            <span className="block text-muted">Home or away</span>
            <select value={route.side} onChange={(e) => go({ side: e.target.value })} className={control}>
              <option value="all">Home and away</option>
              <option value="home">Home only</option>
              <option value="away">Away only</option>
            </select>
          </label>
        )}
        <label className="text-sm">
          <span className="block text-muted">Matches from</span>
          <select value={route.who} onChange={(e) => go({ who: e.target.value })} className={control}>
            <option value="all">All clubs</option>
            <option value="followed">Followed clubs</option>
            <option value="pinned">Pinned matches</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="block text-muted">Status</span>
          <select value={route.show} onChange={(e) => go({ show: e.target.value })} className={control}>
            {DAY_SHOWS.map((s) => (
              <option key={s} value={s}>
                {SHOW_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="block text-muted">Gameweek (FPL)</span>
          <select
            value={route.gw ?? ""}
            onChange={(e) => go({ gw: e.target.value ? Number(e.target.value) : null })}
            className={control}
          >
            <option value="">Any gameweek</option>
            {(league.data?.gameweeks ?? []).map((g) => (
              <option key={g.id} value={g.id}>
                Gameweek {g.id}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="block text-muted">Blank and double weeks</span>
          <select value={route.weeks} onChange={(e) => go({ weeks: e.target.value })} className={control}>
            <option value="all">All gameweeks</option>
            <option value="double">Double gameweeks</option>
            <option value="blank">Gameweeks with a blank</option>
          </select>
        </label>
        {filtered && (
          <a
            href={href({ club: null, who: "all", show: "all", gw: null, weeks: "all", side: "all" })}
            className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2"
          >
            Clear filters
          </a>
        )}
      </div>
      {route.who === "followed" && followed.size === 0 && (
        <p className="text-muted">You follow no clubs yet. Follow one from its club page.</p>
      )}
      {route.weeks === "blank" && (
        <p className="text-sm text-muted">
          Gameweeks with a blank show every match of that gameweek, so you can see who plays when{" "}
          {club ? club.shortName : "a club"} does not.
        </p>
      )}

      {club && (
        <Run club={club} fpl={fpl.data} league={league.data} n={route.gws ?? 3} href={(k) => href({ gws: k })} />
      )}

      {!club && blankDoubleWeeks.length > 0 && (
        <section aria-labelledby="bd-heading" className="space-y-1 rounded-md border border-line bg-surface p-3">
          <h2 id="bd-heading" className="text-lg font-semibold">
            Blank and double gameweeks ahead
          </h2>
          <ul className="space-y-1 text-sm">
            {blankDoubleWeeks.map(([gw, s]) => (
              <li key={gw}>
                <a href={href({ gw, weeks: "all" })} className="font-semibold text-accent underline underline-offset-2">
                  Gameweek {gw}
                </a>
                : {s.double.length > 0 && <span>double for {abbrs(s.double)}</span>}
                {s.double.length > 0 && s.blank.length > 0 && "; "}
                {s.blank.length > 0 && <span>no match for {abbrs(s.blank)}</span>}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">From Fantasy Premier League’s fixture list.</p>
        </section>
      )}

      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border border-loss/40 bg-surface p-3">
          <p className="min-w-0 flex-1">
            {months.data
              ? "Couldn’t refresh ESPN’s scoreboard; showing the last copy."
              : all.length
                ? "Couldn’t load ESPN’s scoreboard; showing Fantasy Premier League’s fixture list (no match-centre links)."
                : "Couldn’t load the matches for these dates, so whether there are any is not known."}{" "}
            <span className="text-muted">({months.error})</span>
          </p>
          <button type="button" className={btn} onClick={() => months.reload()}>
            Try again
          </button>
        </div>
      )}
      {months.warnings.map((w) => (
        <p key={w} className="text-sm text-warn">
          {w}.
        </p>
      ))}

      <p role="status" className="sr-only">
        {loading ? "Loading fixtures…" : `${shown.length} ${shown.length === 1 ? "match" : "matches"} shown`}
      </p>

      {loading ? (
        <Skeleton lines={6} />
      ) : route.view === "month" ? (
        <>
          <table className="w-full table-fixed border-separate border-spacing-1">
            <caption className="sr-only">
              {monthName(month)}: the number of matches on each day. Choose a day to list its matches below.
            </caption>
            <thead>
              <tr>
                {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((w) => (
                  <th key={w} scope="col" className="pb-1 text-xs font-semibold text-muted sm:text-sm">
                    <abbr title={w} className="no-underline">
                      {w.slice(0, 3)}
                    </abbr>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {monthGrid(month).map((week) => (
                <tr key={week[0].day}>
                  {week.map(({ day: key, inMonth }) => {
                    if (!inMonth) return <td key={key} aria-hidden="true" />;
                    const list = byDay.get(key) ?? [];
                    const on = key === selected;
                    return (
                      <td key={key} className="p-0 align-top">
                        <a
                          href={href({ date: key === today && !route.date ? null : key })}
                          aria-current={on ? "date" : undefined}
                          className={`flex min-h-11 flex-col items-center rounded-md border px-0.5 py-1 leading-tight sm:min-h-24 sm:items-stretch sm:px-1.5 ${
                            on ? "border-ink bg-ink text-chalk" : "border-line bg-surface hover:border-ink"
                          } ${key === today && !on ? "border-accent border-2" : ""}`}
                        >
                          <span className="sr-only">
                            {longDay(key)}, {list.length} {list.length === 1 ? "match" : "matches"}
                            {key === today ? ", today" : ""}
                          </span>
                          <span aria-hidden="true" className="num text-base font-bold sm:text-lg">
                            {Number(key.slice(8))}
                          </span>
                          {list.length > 0 && (
                            <span
                              className={`num text-xs font-semibold sm:hidden ${on ? "text-chalk" : "text-accent"}`}
                              aria-hidden="true"
                            >
                              {list.length}
                            </span>
                          )}
                          <span aria-hidden="true" className="hidden min-w-0 flex-1 space-y-0.5 text-xs sm:block">
                            {list.slice(0, 3).map((m) => (
                              <span key={matchKey(m)} className="num block truncate">
                                {m.home.abbr}–{m.away.abbr}
                              </span>
                            ))}
                            {list.length > 3 && <span className="block">+{list.length - 3} more</span>}
                          </span>
                        </a>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <section aria-labelledby="selected-day" className="space-y-3">
            <h2 id="selected-day" className="font-display text-2xl font-semibold">
              {longDay(selected)}
            </h2>
            {byDay.get(selected)?.length ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{cardsFor(selected)}</div>
            ) : (
              <p className="rounded-md bg-field px-3 py-6 text-muted">
                {all.length && !shown.length
                  ? "No matches fit these filters."
                  : "No Premier League matches on this day."}
              </p>
            )}
          </section>
        </>
      ) : (
        <>
          {!shown.length && (
            <p className="rounded-md bg-field px-3 py-6 text-muted">
              {all.length ? "No matches fit these filters." : "No Premier League matches in these dates."}
            </p>
          )}
          {days.map((key) => {
            if (!byDay.get(key)?.length) return null;
            return (
              <section key={key} aria-labelledby={`day-${key}`} className="space-y-3">
                <h2 id={`day-${key}`} className="font-display text-2xl font-semibold">
                  {longDay(key)}
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{cardsFor(key)}</div>
              </section>
            );
          })}
        </>
      )}

      {awaiting.length > 0 && (
        <section aria-labelledby="awaiting-heading" className="space-y-1 rounded-md border border-line bg-surface p-3">
          <h2 id="awaiting-heading" className="text-lg font-semibold">
            Awaiting a date ({awaiting.length})
          </h2>
          <p className="text-sm text-muted">
            Fantasy Premier League has no kick-off for these yet. They are not on a day and not in the calendar file.
          </p>
          <ul className="text-sm">
            {awaiting.map((m) => (
              <li key={m.fplId}>
                {m.home.short} v {m.away.short}
                {m.gameweek != null ? ` (gameweek ${m.gameweek})` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="export-heading" className="space-y-2 rounded-md border border-line bg-surface p-3">
        <h2 id="export-heading" className="text-lg font-semibold">
          Add to your calendar
        </h2>
        <p className="text-sm text-muted">
          A calendar file (.ics) for Apple, Google, Outlook and others. Times are exact; the end of each event is an
          estimate ({ESTIMATED_MINUTES / 60} hours), as the real length is not published. Postponed, cancelled and
          undated fixtures are left out. The file is a copy of today’s fixture data: your calendar will not update
          itself if a fixture moves, so download it again after a change. Each fixture keeps the same ID, so apps that
          go by ID should replace the old event rather than add another (not checked in every app).
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={`${btn} gap-2 px-3`}
            disabled={!shown.length}
            onClick={() => save(shown, club ? club.shortName : filtered ? "selected fixtures" : "fixtures")}
          >
            <Download aria-hidden="true" className="size-4" />
            Download the {shown.length} fixtures shown
          </button>
          <button
            type="button"
            className={`${btn} gap-2 px-3`}
            disabled={!seasonFixtures.length}
            onClick={() => save(seasonFixtures, club ? `${club.shortName} season` : "followed clubs")}
          >
            <Download aria-hidden="true" className="size-4" />
            Download the rest of the season for {club ? club.shortName : "followed clubs"}
          </button>
        </div>
        {!seasonFixtures.length && (
          <p className="text-sm text-muted">Choose a club, or follow one, to download its remaining fixtures.</p>
        )}
        {seasonFixtures.length > 0 && (
          <p className="text-sm text-muted">
            The season file uses Fantasy Premier League’s list (no venue or match-centre links).
          </p>
        )}
      </section>
      <p role="status" className="text-sm">
        {notice}
      </p>

      <div>
        <FreshnessLine label="Matches: ESPN" at={months.asOf} />
        <FreshnessLine
          label={
            fixtures
              ? "Gameweeks and fixture dates: Fantasy Premier League, via this site's pipeline"
              : "Gameweek numbers unavailable"
          }
          at={fixtures ? league.data.gameweeksAt : null}
        />
        <FreshnessLine
          label={fpl.data ? "Fixture difficulty: Fantasy Premier League" : "Fixture difficulty unavailable"}
          at={fpl.data ? fpl.data.asOf : null}
        />
        <p className="text-sm text-muted">
          Statuses come from ESPN’s monthly list and can lag; the Matches page has live scores.
        </p>
      </div>
    </div>
  );
}
