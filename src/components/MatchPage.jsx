import { useMemo, useState } from "react";
import { clubByEspnId } from "../config/clubs.js";
import { readableOn } from "../lib/accent.js";
import { matchFromSummary } from "../lib/celebrate.js";
import { useLivePoll, useSource } from "../lib/data.js";
import { fmtDate, fmtKick, fmtLongDay, fmtTime, tzShort } from "../lib/format.js";
import { bySide, headToHeadRecord, isLive, LIVE_POLL_MS, relatedStories, settledOnPenalties } from "../lib/match.js";
import { KEY_KINDS } from "../lib/parsers.js";
import { layoutLineup } from "../lib/pitch.js";
import { toHash } from "../lib/route.js";
import { titleFor } from "../lib/titles.js";
import { StoryList } from "./blocks.jsx";
import { CelebrationLayer, useCelebrations } from "./Celebration.jsx";
import { EventsList } from "./EventsList.jsx";
import { eventsForMatch, summaryAsEventsMatch } from "../lib/events.js";
import { LivePill, Score, Scorers } from "./MatchCard.jsx";
import { NamePlate, Pitch, Shirt } from "./Pitch.jsx";
import { PinButton, usePins, useSyncPins } from "./Pins.jsx";
import { isPinned } from "../lib/pins.js";
import { Board, Countdown, Crest, FreshnessLine, Section, TeamLink, useStories, useTitle } from "./ui.jsx";

const EVENT_LABEL = {
  goal: "Goal",
  penalty: "Penalty goal",
  "own-goal": "Own goal",
  yellow: "Yellow card",
  red: "Red card",
  sub: "Substitution",
};
const EVENT_MARK = { goal: "●", penalty: "●", "own-goal": "●", yellow: "▮", red: "▮", sub: "⇄" };
const EVENT_CLS = { yellow: "text-card-yellow", red: "text-loss", sub: "text-muted" };

/** Timeline marks: a symbol plus a word for each kind, so the symbol is never the only cue. */
const PLAY = {
  goal: ["●", "Goal", "text-ink"],
  penalty: ["●", "Penalty goal", "text-ink"],
  "own-goal": ["●", "Own goal", "text-ink"],
  "penalty-missed": ["○", "Penalty missed", "text-muted"],
  yellow: ["▮", "Yellow card", "text-card-yellow"],
  red: ["▮", "Red card", "text-loss"],
  sub: ["⇄", "Substitution", "text-muted"],
  var: ["▣", "VAR", "text-ink"],
  period: ["│", "", "text-muted"],
  "shot-on": ["◎", "Shot on target", "text-muted"],
  "shot-off": ["◌", "Shot off target", "text-muted"],
  "shot-blocked": ["◌", "Shot blocked", "text-muted"],
  woodwork: ["◎", "Hit the woodwork", "text-muted"],
  corner: ["◺", "Corner", "text-muted"],
  offside: ["⚑", "Offside", "text-muted"],
  foul: ["✕", "Foul", "text-muted"],
  other: ["·", "", "text-muted"],
  info: ["·", "", "text-muted"],
};

/** Stat values; formatted here because cached copies lose parser-attached functions. */
const fmtStat = (key, v) =>
  v == null ? "–" : key === "possessionPct" ? `${v}%` : key === "passPct" ? `${Math.round(v * 100)}%` : String(v);

const toggle = (on) =>
  `inline-flex min-h-11 items-center rounded-md border px-3 text-sm font-semibold ${
    on ? "border-ink bg-ink text-chalk" : "border-line bg-surface hover:bg-field"
  }`;

/** A player id usable in a profile link. */
const playerHref = (id) => (/^\d+$/.test(String(id)) ? toHash({ name: "player", playerId: String(id) }) : null);

/** What happened to a player on the pitch, as short marks: goals, cards, substituted off. */
function marks(p, events) {
  const mine = events.filter((e) => e.primary === p.name);
  const goals = mine.filter((e) => e.kind === "goal" || e.kind === "penalty").length;
  const off = events.find((e) => e.kind === "sub" && e.secondary === p.name);
  return {
    goals,
    yellow: mine.some((e) => e.kind === "yellow"),
    red: mine.some((e) => e.kind === "red"),
    off: p.subbedOut ? (off?.minute ?? "") : null,
  };
}

function PitchPlayer({ p, events, color }) {
  const m = marks(p, events);
  const href = playerHref(p.id);
  const Tag = href ? "a" : "span";
  const words = [
    p.jersey && `number ${p.jersey}`,
    m.goals && `${m.goals} ${m.goals === 1 ? "goal" : "goals"}`,
    m.yellow && "yellow card",
    m.red && "red card",
    m.off != null && `substituted off ${m.off}`,
  ].filter(Boolean);
  return (
    <Tag
      {...(href ? { href } : {})}
      title={p.name}
      className="flex min-h-11 w-full max-w-24 min-w-0 flex-col items-center gap-0.5 rounded-md hover:bg-white/10"
    >
      <span className="relative">
        <Shirt color={color}>{p.jersey}</Shirt>
        {m.goals > 0 && (
          <span
            aria-hidden="true"
            className="num absolute -top-1 -right-3 rounded-full bg-white px-1 text-xs font-bold text-black"
          >
            ●{m.goals > 1 ? m.goals : ""}
          </span>
        )}
        {(m.yellow || m.red) && (
          <span
            aria-hidden="true"
            className={`absolute -top-1 -left-2 h-3.5 w-2.5 rounded-[2px] border border-white ${m.red ? "bg-[#b3261e]" : "bg-[#f2c200]"}`}
          />
        )}
      </span>
      <NamePlate>
        <span aria-hidden="true">{(p.name ?? "").split(" ").slice(-1)[0]}</span>
        <span className="sr-only">
          {p.name}
          {words.length ? `, ${words.join(", ")}` : ""}
        </span>
      </NamePlate>
      {m.off != null && (
        <span aria-hidden="true" className="num text-xs leading-none text-white">
          ⇄ {m.off}
        </span>
      )}
    </Tag>
  );
}

function PlayerLine({ p, note }) {
  const href = playerHref(p.id);
  return (
    <li className="flex items-center gap-2">
      <span className="num w-7 shrink-0 text-right text-muted">{p.jersey}</span>
      {href ? (
        <a href={href} className="inline-flex min-h-11 items-center underline-offset-2 hover:underline sm:min-h-8">
          {p.name}
        </a>
      ) : (
        <span>{p.name}</span>
      )}
      {note && <span className="text-sm text-muted">{note}</span>}
    </li>
  );
}

function Lineup({ lineup, events }) {
  // Shirt colour from the club's own colours, darkened until white numbers on it pass AA.
  const color = readableOn(clubByEspnId(lineup.teamId)?.colors.primary ?? "#121715", 4.5, "#FFFFFF");
  const layout = layoutLineup(lineup);
  // Attack at the top, goalkeeper at the bottom.
  const rows = [...layout.rows].reverse().map((row, i) => ({
    key: String(i),
    items: row.map((p) => <PitchPlayer key={p.id ?? p.name} p={p} events={events} color={color} />),
  }));
  return (
    <div className="min-w-0 space-y-3">
      <h3 className="flex flex-wrap items-baseline gap-x-2 font-display text-xl font-semibold">
        {lineup.team}
        {lineup.formation && (
          <span className="num text-muted">
            {lineup.formation} <span className="font-sans text-sm font-normal">(as listed by ESPN)</span>
          </span>
        )}
      </h3>
      {!layout.exact && <p className="text-sm text-muted">Positions approximate.</p>}
      <Pitch label={`${lineup.team} line-up on the pitch`} rows={rows} />
      <details>
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold">
          Starting XI as a list
        </summary>
        <ul>
          {lineup.starters.map((p) => (
            <PlayerLine key={p.id ?? p.name} p={p} note={p.subbedOut ? "(off)" : null} />
          ))}
        </ul>
      </details>
      {lineup.subs.length > 0 && (
        <div>
          <h4 className="font-semibold">Substitutes</h4>
          <ul className="text-sm">
            {lineup.subs.map((p) => (
              <PlayerLine key={p.id ?? p.name} p={p} note={p.subbedIn ? "(came on)" : null} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Lineups({ lineups, events }) {
  return (
    <>
      <p className="mb-4 text-sm text-muted">
        ESPN publishes one formation per team and no changes during a match, so formation changes aren’t shown.
      </p>
      <div className="grid gap-6 md:grid-cols-2">
        {lineups.map((l) => (
          <Lineup key={l.teamId} lineup={l} events={events.filter((e) => e.teamId === l.teamId)} />
        ))}
      </div>
    </>
  );
}

/** Key events from ESPN's keyEvents: used when a summary has no commentary. */
function Events({ events, match }) {
  if (!events.length) return <p className="text-muted">No goals, cards or substitutions recorded yet.</p>;
  return (
    <ol className="divide-y divide-line">
      {events.map((e) => {
        const home = e.teamId === match?.home?.id;
        return (
          <li key={e.id ?? `${e.minute}-${e.primary}`} className="flex items-baseline gap-3 py-1.5">
            <span className="num w-12 shrink-0 text-right text-lg font-semibold">{e.minute}</span>
            <span aria-hidden="true" className={`w-4 shrink-0 text-center ${EVENT_CLS[e.kind] ?? "text-ink"}`}>
              {EVENT_MARK[e.kind]}
            </span>
            <span className="min-w-0">
              <span className="font-semibold">{EVENT_LABEL[e.kind]}</span>
              {e.primary && `: ${e.primary}`}
              {e.secondary && e.kind === "sub" && <span className="text-muted"> for {e.secondary}</span>}
              {e.secondary && e.kind !== "sub" && <span className="text-muted"> (assist {e.secondary})</span>}
              {match && (
                <span className="text-sm text-muted">
                  {" "}
                  · {e.kind === "own-goal" ? "for " : ""}
                  {home ? match.home.short : match.away.short}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** ESPN's commentary as a timeline: key moments by default, every play on request. */
function Timeline({ timeline, events, match }) {
  const [all, setAll] = useState(false);
  if (!timeline.length) return <Events events={events} match={match} />;
  const shown = all ? timeline : timeline.filter((t) => KEY_KINDS.has(t.kind));
  const side = (id) => (id === match?.home?.id ? match.home.short : id === match?.away?.id ? match.away.short : null);
  return (
    <div className="space-y-3">
      <div role="group" aria-label="Timeline detail" className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={!all} className={toggle(!all)} onClick={() => setAll(false)}>
          Key events
        </button>
        <button type="button" aria-pressed={all} className={toggle(all)} onClick={() => setAll(true)}>
          Full commentary ({timeline.length})
        </button>
      </div>
      <ol aria-label={all ? "Full commentary" : "Key events"} className="divide-y divide-line">
        {shown.map((t) => {
          const [mark, label, cls] = PLAY[t.kind] ?? PLAY.other;
          const key = KEY_KINDS.has(t.kind) && t.kind !== "period";
          return (
            <li key={t.seq} className={`flex items-baseline gap-3 py-1.5 ${t.kind === "period" ? "bg-field" : ""}`}>
              <span className="num w-12 shrink-0 text-right font-semibold">{t.minute}</span>
              <span aria-hidden="true" className={`w-4 shrink-0 text-center ${cls}`}>
                {mark}
              </span>
              <span className={`min-w-0 ${key ? "" : "text-sm"}`}>
                {label && <span className={key ? "font-semibold" : "sr-only"}>{label}: </span>}
                {t.text}
                {key && side(t.teamId) && <span className="text-sm text-muted"> · {side(t.teamId)}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function EventText({ e, align }) {
  const who = (
    <span className="font-semibold">
      {e.primary ?? "Unnamed player"}
      {e.kind === "penalty" ? " (pen)" : e.kind === "own-goal" ? " (own goal)" : ""}
    </span>
  );
  return (
    <span className={`flex min-w-0 items-start gap-2 ${align === "right" ? "flex-row-reverse text-right" : ""}`}>
      <span aria-hidden="true" className={`w-4 shrink-0 text-center ${EVENT_CLS[e.kind] ?? "text-ink"}`}>
        {EVENT_MARK[e.kind]}
      </span>
      <span className="min-w-0 break-words">
        <span className="sr-only">{EVENT_LABEL[e.kind]}: </span>
        {who}
        {e.kind === "sub" && e.secondary && <span className="block text-sm text-muted">on for {e.secondary}</span>}
        {(e.kind === "goal" || e.kind === "penalty") && e.secondary && (
          <span className="block text-sm text-muted">assist {e.secondary}</span>
        )}
      </span>
    </span>
  );
}

/** Goals, cards and substitutions in match order, each on its team's side of the minute. */
function TwoSided({ events, match }) {
  const sides = bySide(events, [match.home.id, match.away.id]);
  const count = (key) => sides.reduce((n, x) => n + x[key].length, 0);
  const cols = "grid grid-cols-[minmax(0,1fr)_3.5rem_minmax(0,1fr)] items-start gap-2";
  const list = events.filter((e) => e.teamId === match.home.id || e.teamId === match.away.id);
  return (
    <div>
      <div className={`${cols} border-b-2 border-ink pb-1`}>
        <h3 className="text-right font-display text-xl font-semibold">{match.home.short ?? match.home.name}</h3>
        <span />
        <h3 className="font-display text-xl font-semibold">{match.away.short ?? match.away.name}</h3>
      </div>
      {list.length ? (
        <ol aria-label="Match events">
          {list.map((e, i) => {
            const home = e.teamId === match.home.id;
            const big = e.kind === "goal" || e.kind === "penalty" || e.kind === "own-goal";
            return (
              <li key={e.id ?? i} className={`${cols} border-b border-line py-2 ${big ? "bg-accent-soft" : ""}`}>
                <span className="min-w-0">
                  {home && (
                    <>
                      <span className="sr-only">{match.home.short}, </span>
                      <EventText e={e} align="right" />
                    </>
                  )}
                </span>
                <span className="num text-center text-lg font-semibold">{e.minute}</span>
                <span className="min-w-0">
                  {!home && (
                    <>
                      <span className="sr-only">{match.away.short}, </span>
                      <EventText e={e} align="left" />
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="py-4 text-muted">No goals, cards or substitutions recorded yet.</p>
      )}
      <p className="mt-2 text-sm text-muted">
        Goals {count("goals")}, cards {count("cards")}, substitutions {count("subs")}. ● goal, ▮ card, ⇄ substitution.
      </p>
    </div>
  );
}

/** Each team statistic as a comparison: both figures in the table, split bars as a picture of them. */
function Stats({ stats, match }) {
  return (
    <>
      <table className="w-full text-left">
        <caption className="sr-only">Team statistics</caption>
        <thead>
          <tr className="border-b-2 border-ink text-sm text-muted">
            <th scope="col" className="w-16 py-1 text-left font-semibold">
              {match?.home?.abbr || "Home"}
            </th>
            <th scope="col" className="py-1 text-center font-semibold">
              Statistic
            </th>
            <th scope="col" className="w-16 py-1 text-right font-semibold">
              {match?.away?.abbr || "Away"}
            </th>
          </tr>
        </thead>
        <tbody>
          {stats.map((s) => {
            // Pass accuracy is a rate (0–1): each bar is out of 100 %. Counts are shares of the two together.
            const total = s.key === "passPct" ? 1 : (s.home ?? 0) + (s.away ?? 0);
            return (
              <tr key={s.key} className="border-b border-line">
                <td className="num py-2 text-left text-2xl font-bold">{fmtStat(s.key, s.home)}</td>
                <th scope="row" className="px-2 py-2 text-center font-semibold">
                  {s.label}
                  <span aria-hidden="true" className="mt-1 grid grid-cols-2 gap-1">
                    <span className="flex h-2 justify-end rounded-l-sm bg-field">
                      <span
                        className="rounded-l-sm bg-ink"
                        style={{ width: `${total ? (s.home / total) * 100 : 0}%` }}
                      />
                    </span>
                    <span className="flex h-2 rounded-r-sm bg-field">
                      <span
                        className="rounded-r-sm bg-accent"
                        style={{ width: `${total ? (s.away / total) * 100 : 0}%` }}
                      />
                    </span>
                  </span>
                </th>
                <td className="num py-2 text-right text-2xl font-bold">{fmtStat(s.key, s.away)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 text-sm text-muted">
        Only figures ESPN publishes for both teams are listed; a missing one is not a zero.
      </p>
    </>
  );
}

const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Earlier meetings (any competition), with the record from this match's home side. */
function HeadToHead({ meetings, match }) {
  if (!meetings.length) return <p className="text-muted">ESPN lists no earlier meetings between these clubs.</p>;
  const rec = headToHeadRecord(meetings, match.home.id);
  return (
    <div className="space-y-3">
      <p>
        Last {plural(rec.played, "meeting")}: {match.home.short} {plural(rec.wins, "win")}, {plural(rec.draws, "draw")},{" "}
        {match.away.short} {plural(rec.losses, "win")}
        {rec.shootouts ? ` (${plural(rec.shootouts, "draw")} settled on penalties)` : ""}.
      </p>
      <ul className="divide-y divide-line">
        {meetings.map((m) => {
          const line = (
            <span className="num">
              {m.home.abbr ?? m.home.name} {m.home.score}–{m.away.score} {m.away.abbr ?? m.away.name}
            </span>
          );
          return (
            <li key={m.id ?? m.date?.toISOString()} className="flex flex-wrap items-baseline gap-x-3 py-1">
              <span className="w-28 shrink-0 text-sm text-muted">
                {m.date ? fmtDate(m.date, { day: "numeric", month: "short", year: "numeric" }) : ""}
              </span>
              {m.id ? (
                <a
                  href={toHash({ name: "match", eventId: m.id })}
                  className="inline-flex min-h-11 items-center font-semibold underline-offset-2 hover:underline"
                >
                  {line}
                </a>
              ) : (
                <span className="font-semibold">{line}</span>
              )}
              {settledOnPenalties(m) && (
                <span className="text-sm text-muted">{m.home.winner ? m.home.abbr : m.away.abbr} won on penalties</span>
              )}
              <span className="text-sm text-muted">{m.competition}</span>
            </li>
          );
        })}
      </ul>
      <FreshnessLine label="Source: ESPN, earlier meetings in any competition (past results, not live)" />
    </div>
  );
}

/** This site's stories about the match (both clubs), or about either club around kick-off. */
function RelatedNews({ stories, match }) {
  const slugs = [clubByEspnId(match.home.id)?.slug ?? null, clubByEspnId(match.away.id)?.slug ?? null];
  const { about, around } = relatedStories(stories, slugs, match.date ?? null);
  if (about.length) return <StoryList stories={about} />;
  if (around.length)
    return (
      <>
        <p className="text-sm text-muted">
          No story names both clubs. News about either club from three days either side of kick-off:
        </p>
        <StoryList stories={around} />
      </>
    );
  return <p className="text-muted">No stories about these clubs around this match. The news feed keeps 14 days.</p>;
}

/** The match header: competition, status, both clubs, the score or kick-off, scorers and the venue. */
function Scoreboard({ data, match, live }) {
  const pins = usePins();
  const pinned = isPinned(pins, match);
  const watched = useMemo(() => [match], [match]);
  useSyncPins(watched);
  const status = data.status;
  const done = status?.completed || match.state === "post";
  const scored = match.home.score != null && match.away.score != null && (live || done);
  const ids = new Map(data.lineups.flatMap((l) => [...l.starters, ...l.subs]).map((p) => [p.name, p.id]));
  const details = (data.events ?? [])
    .filter((e) => ["goal", "penalty", "own-goal", "red"].includes(e.kind))
    .map((e) => ({
      kind: e.kind,
      minute: e.minute,
      teamId: e.teamId,
      playerId: ids.has(e.primary) ? String(ids.get(e.primary)) : null,
      name: e.primary,
    }));
  const side = (team) => (
    <div className="flex min-w-0 flex-col items-center gap-2 text-center">
      <Crest src={team.logo} size={64} />
      <TeamLink side={team} className="font-display text-xl leading-tight font-bold sm:text-3xl" />
    </div>
  );
  return (
    <Board className={`rounded-lg border p-4 sm:p-6 ${live ? "border-live" : "border-board"}`}>
      <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-muted">
        <span className="font-semibold text-ink">{match.competition}</span>
        {match.date && (
          <time dateTime={match.date.toISOString()}>
            {fmtLongDay(match.date)}, {fmtTime(match.date)} {tzShort(match.date)}
          </time>
        )}
      </p>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2 sm:gap-6">
        {side(match.home)}
        <div className="flex flex-col items-center gap-2 pt-2">
          {scored ? (
            <p className="flex items-center gap-1">
              <Score value={match.home.score} className="text-6xl sm:text-8xl" />
              <span aria-hidden="true" className="num text-4xl text-muted">
                –
              </span>
              <span className="sr-only">to</span>
              <Score value={match.away.score} className="text-6xl sm:text-8xl" />
            </p>
          ) : (
            <p className="num text-5xl leading-none font-bold sm:text-6xl">
              {match.date ? fmtTime(match.date) : "TBC"}
            </p>
          )}
          {live ? (
            <LivePill clock={data.clock ?? match.clock} />
          ) : (
            <span className="font-semibold">{match.postponed ? "Postponed" : done ? "Full time" : "Not started"}</span>
          )}
        </div>
        {side(match.away)}
      </div>
      {!done && !live && !match.postponed && match.date && match.date.getTime() > Date.now() && (
        <p className="mt-3 text-center">
          <span className="block text-sm text-muted">Kick-off in</span>
          <Countdown to={match.date} />
        </p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-4">
        <Scorers
          details={details}
          teamId={match.home.id}
          teamName={match.home.short}
          className="text-right break-words"
        />
        <Scorers details={details} teamId={match.away.id} teamName={match.away.short} className="break-words" />
      </div>
      {(data.venue || data.referee || data.attendance) && (
        <p className="mt-4 border-t border-line pt-3 text-center text-sm text-muted">
          {[
            data.venue,
            data.referee && `Referee ${data.referee}`,
            data.attendance && `Attendance ${Number(data.attendance).toLocaleString()}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      <div className="mt-2 flex justify-center">
        <PinButton match={match} pinned={pinned} labelled />
      </div>
    </Board>
  );
}

const SECTIONS = [
  ["goals-heading", "Overview"],
  ["stats-heading", "Statistics"],
  ["lineups-heading", "Line-ups"],
  ["events-heading", "Commentary"],
  ["h2h-heading", "Head-to-head"],
  ["news-heading", "Related news"],
];

/** Jumps within the page. Buttons, not "#" links: the address hash is the router's. */
function SectionNav() {
  const jump = (id) => {
    const heading = document.getElementById(id);
    if (!heading) return;
    heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    heading.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
  };
  return (
    <nav aria-label="Match sections" className="border-b border-line">
      <ul className="-mx-4 flex overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {SECTIONS.map(([id, label]) => (
          <li key={id} className="shrink-0">
            <button type="button" onClick={() => jump(id)} className="min-h-11 px-3 font-semibold hover:bg-field">
              {label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function MatchPage({ eventId }) {
  const summary = useSource(`summary:${eventId}`);
  const match = summary.data?.match ?? null;
  const status = summary.data?.status;
  const live = isLive(status);
  // Live data: while the match is in play the summary is fetched again every minute (tab visible).
  // From the data as loaded: after a failed poll the shown copy is not live, but the match still is, so keep trying.
  useLivePoll(summary.reload, isLive(summary.rawData?.status), LIVE_POLL_MS);
  const observed = useMemo(() => {
    const m = matchFromSummary(summary.data);
    return m ? [m] : [];
  }, [summary.data]);
  const celebration = useCelebrations(observed, {
    fresh: !summary.stale && summary.status !== "error",
    at: summary.savedAt?.getTime(),
  });
  const keyEvents = useMemo(() => {
    const m = summaryAsEventsMatch(summary.data);
    return m ? eventsForMatch(m) : [];
  }, [summary.data]);
  const news = useSource(match ? "news" : null);
  const stories = useStories(news.data);
  const name = match ? `${match.home.short} v ${match.away.short}` : null;
  // The match page owns its title (App skips this route), so a cached summary on a second visit keeps it.
  useTitle(titleFor({ name: "match", eventId }, { matchName: name }));
  const statusNote = !summary.data
    ? null
    : live
      ? "Live: score, timeline, stats and line-ups are fetched from ESPN again every minute while the match is in play."
      : status?.completed
        ? "Final: ESPN’s record of the finished match."
        : "Not started: this page updates every minute once the match is in play.";

  return (
    <div className="space-y-8">
      <CelebrationLayer {...celebration} />
      <h1 className="sr-only">{match?.date ? `${name}, ${fmtKick(match.date)}` : (name ?? "Match centre")}</h1>
      <Section
        id="match-heading"
        title="Score"
        hideTitle
        state={summary}
        empty="ESPN has no details for this match."
        note={statusNote && <p className="mt-1 text-sm text-muted">{statusNote}</p>}
      >
        {(data) => (
          <div className="space-y-3">
            {data.match ? (
              <Scoreboard data={data} match={data.match} live={live} />
            ) : (
              <p className="text-muted">Teams not published yet.</p>
            )}
            {data.recap && (
              <p className="max-w-3xl">
                {data.recap.link ? (
                  <a
                    href={data.recap.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold underline"
                  >
                    {data.recap.headline}
                    <span className="sr-only"> (opens ESPN in a new tab)</span>
                  </a>
                ) : (
                  <span className="font-semibold">{data.recap.headline}</span>
                )}
                <span className="block text-muted">{data.recap.description}</span>
              </p>
            )}
          </div>
        )}
      </Section>

      {summary.data?.match && (live || keyEvents.length > 0) && (
        <EventsList
          events={keyEvents}
          title="Key events"
          showMatch={false}
          emptyText="No goals or red cards reported yet."
        />
      )}

      {summary.data && <SectionNav />}

      <div className="grid items-start gap-8 lg:grid-cols-2">
        <Section id="goals-heading" title="Goals, cards and substitutions" state={summary} sourceLine={false}>
          {(data) =>
            data.match ? (
              <div>
                <TwoSided events={data.events ?? []} match={data.match} />
              </div>
            ) : (
              <p className="text-muted">Teams not published yet.</p>
            )
          }
        </Section>
        <Section id="stats-heading" title="Team stats" state={summary} sourceLine={false}>
          {(data) =>
            data.stats.length ? (
              <Stats stats={data.stats} match={data.match} />
            ) : (
              <p className="text-muted">Stats appear once the match starts.</p>
            )
          }
        </Section>
      </div>

      <Section id="lineups-heading" title="Line-ups" state={summary}>
        {(data) =>
          data.lineups.length ? (
            <Lineups lineups={data.lineups} events={data.events ?? []} />
          ) : (
            <p className="text-muted">Line-ups are usually published about an hour before kick-off.</p>
          )
        }
      </Section>

      <div className="grid items-start gap-8 lg:grid-cols-2">
        <Section id="events-heading" title="Commentary" state={summary} sourceLine={false}>
          {(data) => <Timeline timeline={data.timeline ?? []} events={data.events ?? []} match={data.match} />}
        </Section>
        {match && (
          <div className="space-y-8">
            <Section id="h2h-heading" title="Head-to-head" state={summary} sourceLine={false}>
              {(data) => <HeadToHead meetings={data.h2h ?? []} match={data.match ?? match} />}
            </Section>
            <Section id="news-heading" title="Related news" state={news} empty="No news published yet.">
              {() => <RelatedNews stories={stories} match={match} />}
            </Section>
          </div>
        )}
      </div>
    </div>
  );
}
