import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CLUBS, clubBySlug } from "../config/clubs.js";
import { useSharedPoll, useSource } from "../lib/data.js";
import { addDays, dayAsDate, dayKey, matchesOnDays, monthsForDays, nextMatchDay, weekendOf } from "../lib/fixtures.js";
import { fmtDate, tzShort } from "../lib/format.js";
import { LIVE_POLL_MS } from "../lib/match.js";
import { classifyMatch, needsPolling, orderMatches, summariseGameweek } from "../lib/matchday.js";
import { isPinned } from "../lib/pins.js";
import { DAY_SHOWS, toHash } from "../lib/route.js";
import { matchKey } from "./blocks.jsx";
import { CelebrationLayer, useCelebrations } from "./Celebration.jsx";
import { EventStream, useFollowedIds } from "./EventStream.jsx";
import { CountsLine } from "./GameweekSummary.jsx";
import { MatchCard } from "./MatchCard.jsx";
import { PinnedBar, usePins, useSyncPins } from "./Pins.jsx";
import { Board, btn, FreshnessLine, Skeleton } from "./ui.jsx";

const SHOW_LABEL = {
  all: "All",
  live: "Live",
  upcoming: "Upcoming",
  awaiting: "Awaiting status",
  completed: "Completed",
  postponed: "Postponed",
};

/** Which filter button a match belongs to; cancelled and abandoned are with postponed. */
function showKind(m, now) {
  const status = classifyMatch(m, now);
  return status === "cancelled" || status === "abandoned" ? "postponed" : status;
}

const day = (key, options) => fmtDate(dayAsDate(key), { timeZone: "UTC", ...options });
const shortDay = (key) => day(key, { weekday: "short", day: "numeric", month: "short" });
const longDay = (key) => day(key, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** The clock, looked at again every minute: "today" rolls over and polling starts at kick-off. */
function useNow() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), LIVE_POLL_MS);
    return () => clearInterval(id);
  }, []);
  return Date.now();
}

/**
 * The matches of the chosen days: the months from ESPN (one request each), with today's scores taken from the
 * same per-day scoreboard the gameweek view polls, once a minute and only while something is on.
 */
function useDayMatches(days, fixtures, now) {
  const months = useSource(`months:${monthsForDays(days).join(",")}`);
  const espn = months.data?.matches;
  const listed = useMemo(() => matchesOnDays(days, espn ?? [], fixtures), [days, espn, fixtures]);
  // The ESPN days of matches the month shows as started (or about to) and not finished.
  const liveDays = [
    ...new Set(
      listed
        .filter(
          (m) =>
            m.source === "espn" &&
            m.state !== "post" &&
            !m.postponed &&
            m.date.getTime() - now <= 5 * 60e3 &&
            now - m.date.getTime() < 86400e3,
        )
        .map((m) => m.date.toISOString().slice(0, 10).replaceAll("-", "")),
    ),
  ].sort();
  const liveKey = liveDays.length ? `scoreboards:${liveDays.join(",")}` : null;
  const scores = useSource(liveKey);
  const fresh = useMemo(() => (scores.data ? [...scores.data.results, ...scores.data.fixtures] : []), [scores.data]);
  const matches = useMemo(() => {
    const byId = new Map(fresh.map((m) => [m.id, m]));
    return listed.map((m) => {
      const over = m.id ? byId.get(m.id) : null;
      // A saved earlier copy never takes a finished match back into play.
      if (!over || (m.state === "post" && over.state !== "post")) return m;
      return { ...over, fplId: m.fplId, gameweek: m.gameweek, source: m.source };
    });
  }, [listed, fresh]);
  useSharedPoll(liveKey, scores.reload, needsPolling(matches, now), LIVE_POLL_MS);
  return { months, scores, liveKey, matches, fresh };
}

function Chip({ href, current = false, children, label }) {
  return (
    <a
      href={href}
      aria-current={current ? "date" : undefined}
      aria-label={label}
      className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border px-3 text-sm font-semibold ${
        current ? "border-ink bg-ink text-chalk" : "border-line bg-surface hover:border-ink"
      }`}
    >
      {children}
    </a>
  );
}

/** #/matches?view=date: one day (or this weekend) of Premier League matches, with filters kept in the address. */
export default function DateView({ route, league }) {
  const now = useNow();
  const today = dayKey(new Date(now));
  const selected = route.date ?? today;
  const weekend = route.weekend;
  const dayList = weekend ? weekendOf(today).join(",") : selected;
  const days = useMemo(() => dayList.split(","), [dayList]);
  const fixtures = league?.fixtures ?? null;
  const { months, scores, liveKey, matches, fresh } = useDayMatches(days, fixtures, now);
  const pins = usePins();
  const followed = useFollowedIds();
  useSyncPins(matches);
  const celebration = useCelebrations(fresh, {
    fresh: !scores.stale && scores.status !== "error",
    at: scores.savedAt?.getTime(),
  });

  const href = (patch) => toHash({ ...route, ...patch });
  const goTo = (date) => href({ date: date === today ? null : date, weekend: false });
  const go = (patch) => {
    window.location.hash = href(patch);
  };

  const club = route.club ? clubBySlug(route.club) : null;
  const mine = matches.filter(
    (m) =>
      (!club || m.home.id === club.espnId || m.away.id === club.espnId) &&
      (route.who !== "followed" || followed.has(m.home.id) || followed.has(m.away.id)) &&
      (route.who !== "pinned" || isPinned(pins, m)),
  );
  const counts = Object.fromEntries(DAY_SHOWS.map((s) => [s, 0]));
  counts.all = mine.length;
  for (const m of mine) counts[showKind(m, now)] = (counts[showKind(m, now)] ?? 0) + 1;
  const shown = route.show === "all" ? mine : mine.filter((m) => showKind(m, now) === route.show);
  const filtered = route.show !== "all" || route.who !== "all" || !!club;

  const loading = !months.data && months.status !== "error";
  const failed = months.status === "error";
  const heading = weekend
    ? "This weekend"
    : selected === today
      ? "Today"
      : selected === addDays(today, 1)
        ? "Tomorrow"
        : shortDay(selected);
  const next = !loading && !matches.length ? nextMatchDay(days[days.length - 1], fixtures) : null;

  return (
    <div className="space-y-6">
      <CelebrationLayer {...celebration} />
      <Board className="rounded-lg p-4 sm:p-6">
        <h1 className="page-title">{heading}</h1>
        <p className="mt-1 text-muted">
          {days.map(longDay).join(" and ")}. Dates and times in your timezone ({tzShort(dayAsDate(days[0]))}).
        </p>
        {!loading && !(failed && !matches.length) && (
          <p className="mt-1">
            <CountsLine summary={summariseGameweek(matches, now)} />
          </p>
        )}
      </Board>

      <nav aria-label="Choose a date" className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Chip href={goTo(today)} current={!weekend && selected === today}>
            Today
          </Chip>
          <Chip href={goTo(addDays(today, 1))} current={!weekend && selected === addDays(today, 1)}>
            Tomorrow
          </Chip>
          <Chip href={href({ date: null, weekend: true })} current={weekend}>
            This weekend
          </Chip>
          <label className="ml-auto flex items-center gap-2 text-sm">
            <span className="text-muted">Date</span>
            <input
              type="date"
              value={days[0]}
              min="2000-01-01"
              max="2100-12-31"
              onChange={(e) => e.target.value && go({ date: e.target.value, weekend: false })}
              className="min-h-11 rounded-md border border-line bg-surface px-2 font-semibold"
            />
          </label>
        </div>
        <div className="flex items-stretch gap-1">
          <button
            type="button"
            className={btn}
            aria-label="Previous day"
            onClick={() => go({ date: addDays(days[0], -1), weekend: false })}
          >
            <ChevronLeft aria-hidden="true" className="size-5" />
          </button>
          <ul className="grid min-w-0 flex-1 grid-cols-5 gap-1 sm:grid-cols-7">
            {[-3, -2, -1, 0, 1, 2, 3].map((offset) => {
              const key = addDays(days[0], offset);
              const current = days.includes(key);
              return (
                // Seven days do not fit at 44 px each on a phone: the outer two show from tablet width.
                <li key={key} className={`min-w-0 ${Math.abs(offset) === 3 ? "hidden sm:block" : ""}`}>
                  <a
                    href={goTo(key)}
                    aria-current={current ? "date" : undefined}
                    className={`flex min-h-11 flex-col items-center justify-center rounded-md border py-1 leading-tight ${
                      current ? "border-ink bg-ink text-chalk" : "border-line bg-surface hover:border-ink"
                    }`}
                  >
                    <span className="text-xs">{day(key, { weekday: "short" })}</span>{" "}
                    <span className="num text-lg font-bold">{day(key, { day: "numeric" })}</span>
                    <span className="sr-only"> {day(key, { month: "long", year: "numeric" })}</span>
                  </a>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className={btn}
            aria-label="Next day"
            onClick={() => go({ date: addDays(days[days.length - 1], 1), weekend: false })}
          >
            <ChevronRight aria-hidden="true" className="size-5" />
          </button>
        </div>
      </nav>

      <div className="space-y-2">
        <div role="group" aria-label="Show matches" className="flex flex-wrap gap-1">
          {DAY_SHOWS.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={route.show === s}
              onClick={() => go({ show: s })}
              className={`min-h-11 rounded-md border px-3 text-sm font-semibold ${
                route.show === s ? "border-ink bg-ink text-chalk" : "border-line bg-surface hover:border-ink"
              }`}
            >
              {SHOW_LABEL[s]} <span className="num">{counts[s]}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="block text-muted">Matches from</span>
            <select
              value={route.who}
              onChange={(e) => go({ who: e.target.value })}
              className="min-h-11 rounded-md border border-line bg-surface px-2 font-semibold"
            >
              <option value="all">All clubs</option>
              <option value="followed">Followed clubs</option>
              <option value="pinned">Pinned matches</option>
            </select>
          </label>
          <label className="text-sm">
            <span className="block text-muted">Club</span>
            <select
              value={club?.slug ?? ""}
              onChange={(e) => go({ club: e.target.value || null })}
              className="min-h-11 rounded-md border border-line bg-surface px-2 font-semibold"
            >
              <option value="">Any club</option>
              {CLUBS.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.shortName}
                </option>
              ))}
            </select>
          </label>
          {filtered && (
            <a
              href={href({ show: "all", who: "all", club: null })}
              className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2"
            >
              Clear filters
            </a>
          )}
        </div>
        {route.who === "followed" && followed.size === 0 && (
          <p className="text-muted">You follow no clubs yet. Follow one from its club page.</p>
        )}
      </div>

      <PinnedBar matches={matches} />

      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border border-loss/40 bg-surface p-3">
          <p className="min-w-0 flex-1">
            {months.data
              ? "Couldn’t refresh ESPN’s scoreboard; showing the last copy."
              : matches.length
                ? "Couldn’t load ESPN’s scoreboard; showing Fantasy Premier League’s fixture list."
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
        {loading ? "Loading matches…" : `${shown.length} ${shown.length === 1 ? "match" : "matches"} shown`}
      </p>
      {loading ? (
        <Skeleton lines={5} />
      ) : (
        <>
          {!matches.length && !failed && (
            <p className="rounded-md bg-field px-3 py-6 text-muted">
              No Premier League matches {weekend ? "this weekend" : `on ${shortDay(selected)}`}.{" "}
              {next && (
                <a href={goTo(next)} className="font-semibold text-accent underline underline-offset-2">
                  Next matches: {shortDay(next)}
                </a>
              )}
            </p>
          )}
          {matches.length > 0 && !shown.length && (
            <p className="rounded-md bg-field px-3 py-6 text-muted">No matches fit these filters.</p>
          )}
          <EventStream matches={matches} now={now} pins={pins} />
          {days.map((key) => {
            const ordered = Object.values(
              orderMatches(
                shown.filter((m) => dayKey(m.date) === key),
                (m) => isPinned(pins, m),
                now,
              ),
            ).flat();
            if (!ordered.length) return null;
            return (
              <section key={key} aria-labelledby={`day-${key}`}>
                <h2 id={`day-${key}`} className="mb-3 font-display text-2xl font-semibold">
                  {longDay(key)}
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {ordered.map((m) => (
                    <MatchCard
                      key={matchKey(m)}
                      m={m}
                      now={now}
                      gw={m.gameweek ?? null}
                      tag={m.gameweek ? `Gameweek ${m.gameweek}` : null}
                      pinnable
                      pinned={isPinned(pins, m)}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </>
      )}

      <div>
        <FreshnessLine label="Matches: ESPN" at={months.asOf} />
        {liveKey && (
          <FreshnessLine
            label={scores.status === "error" ? "Live scores: ESPN unavailable" : "Live scores: ESPN"}
            at={scores.status === "error" ? null : scores.asOf}
          />
        )}
        <FreshnessLine
          label={
            fixtures
              ? "Gameweek numbers: Fantasy Premier League, via this site's pipeline"
              : "Gameweek numbers unavailable"
          }
          at={fixtures ? league.gameweeksAt : null}
        />
      </div>
    </div>
  );
}
