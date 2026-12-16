import { useRef } from "react";
import { fmtKick, fmtTime, relDay } from "../lib/format.js";
import { matchPhase } from "../lib/hero.js";
import { classifyMatch, groupOfMatch, sideDetails } from "../lib/matchday.js";
import { toHash } from "../lib/route.js";
import { PinButton } from "./Pins.jsx";
import { Board, Countdown, Crest, TeamLink } from "./ui.jsx";

/** The unmistakable live mark: bright green, dark text, the word and the clock when ESPN gives one. */
export function LivePill({ clock = null }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-sm bg-live px-2 py-0.5 text-sm font-bold text-live-ink">
      <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-live-ink" />
      LIVE
      {clock && <span className="num text-base">{clock}</span>}
    </span>
  );
}

/** A score that flashes once when it changes while on screen (never on first showing). */
export function Score({ value, className = "" }) {
  const first = useRef(value);
  const changes = useRef(0);
  const last = useRef(value);
  if (last.current !== value) {
    last.current = value;
    changes.current++;
  }
  const flash = changes.current > 0 && value !== first.current;
  return (
    <span
      key={changes.current}
      className={`num rounded-sm px-1 leading-none font-bold ${flash ? "score-flash" : ""} ${className}`}
    >
      {value}
    </span>
  );
}

/** Goals and red cards for one side, players linked to their profile when ESPN gives an id. */
export function Scorers({ details, teamId, teamName, className = "" }) {
  const list = sideDetails(details, teamId);
  if (!list.length) return null;
  return (
    <ul aria-label={`${teamName} goals and red cards`} className={`text-sm text-muted ${className}`}>
      {list.map((p) => (
        <li key={p.key}>
          {p.red && (
            <>
              <span aria-hidden="true" className="mr-1 inline-block h-3 w-2 rounded-[1px] bg-loss align-[-1px]" />
              <span className="sr-only">Red card: </span>
            </>
          )}
          {p.playerId ? (
            <a
              href={toHash({ name: "player", playerId: p.playerId })}
              className="inline-flex min-h-11 items-center text-ink underline-offset-2 hover:underline sm:min-h-0"
            >
              {p.name}
            </a>
          ) : (
            <span className="text-ink">{p.name}</span>
          )}{" "}
          <span className="num text-base">{p.minutes.join(", ")}</span>
        </li>
      ))}
    </ul>
  );
}

function TeamRow({ m, side, scored, lost, big }) {
  const team = m[side];
  return (
    <div>
      <div className="flex min-h-11 items-center gap-3">
        <Crest src={team.logo} size={big ? 36 : 26} />
        <TeamLink side={team} className={`flex-1 font-semibold ${big ? "text-xl" : ""} ${lost ? "text-muted" : ""}`} />
        {scored && (
          <Score value={team.score} className={`${big ? "text-5xl" : "text-3xl"} ${lost ? "text-muted" : ""}`} />
        )}
      </div>
      <Scorers
        details={m.details}
        teamId={team.id}
        teamName={team.short ?? team.name}
        className={big ? "pl-12" : "pl-[2.375rem]"}
      />
    </div>
  );
}

/** One match on the matchday page. A match in play is a scoreboard slab; the others are plain cards. */
export function MatchCard({ m, now = Date.now(), pinned = false, gw = null, pinnable = false, tag = null }) {
  const group = groupOfMatch(m, now);
  const status = classifyMatch(m, now);
  const phase = matchPhase(m, now);
  const live = group === "live";
  const scored = m.home.score != null && m.away.score != null && (live || group === "completed");
  const title = `${m.home.short ?? m.home.name} v ${m.away.short ?? m.away.name}`;
  const Frame = live ? Board : "article";
  return (
    <Frame
      {...(live ? { as: "article" } : {})}
      aria-label={title}
      data-pinned={pinned ? "true" : undefined}
      className={`flex min-w-0 flex-col rounded-lg border p-3 ${live ? "border-live" : "border-line bg-surface"} ${pinned ? "border-l-4 border-l-accent" : ""}`}
    >
      <div className="flex items-start gap-1">
        <p className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 text-sm">
          {live ? (
            <LivePill clock={m.clock} />
          ) : status === "abandoned" ? (
            <span className="font-semibold text-warn">Abandoned</span>
          ) : group === "completed" ? (
            <span className="font-semibold">Full time</span>
          ) : group === "postponed" ? (
            <span className="font-semibold text-warn">{status === "cancelled" ? "Cancelled" : "Postponed"}</span>
          ) : group === "awaiting" ? (
            <span className="font-semibold text-warn">
              {phase === "unconfirmed" ? "Result not confirmed" : "Awaiting status"}
            </span>
          ) : m.date ? (
            <time dateTime={m.date.toISOString()} className="num text-2xl leading-none font-bold">
              {fmtTime(m.date)}
            </time>
          ) : (
            <span className="font-semibold">Date to be confirmed</span>
          )}
          <span className="text-muted">{m.date ? relDay(m.date, new Date(now)) : ""}</span>
        </p>
        {pinnable && m.id !== undefined && <PinButton match={m} gw={gw} pinned={pinned} />}
      </div>
      {tag && <p className="text-sm text-muted">{tag}</p>}
      <div className="mt-2 flex-1">
        {["home", "away"].map((side) => (
          <TeamRow
            key={side}
            m={m}
            side={side}
            big={live}
            scored={scored}
            lost={group === "completed" && scored && m[side].score < m[side === "home" ? "away" : "home"].score}
          />
        ))}
      </div>
      {group === "upcoming" && phase === "upcoming" && (
        <p className="mt-1 hidden text-muted sm:block">
          <Countdown to={m.date} />
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 border-t border-line pt-1">
        {group === "upcoming" && phase === "upcoming" && (
          <span className="text-muted sm:hidden">
            <Countdown to={m.date} />
          </span>
        )}
        <span
          className={`min-w-0 text-sm text-muted ${group === "upcoming" && phase === "upcoming" ? "hidden sm:inline" : ""}`}
        >
          {m.venue ?? ""}
        </span>
        {m.id ? (
          <a
            href={toHash({ name: "match", eventId: m.id })}
            className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2"
          >
            Match centre
            <span className="sr-only">
              , {title}
              {m.date ? `, ${fmtKick(m.date)}` : ""}
            </span>
          </a>
        ) : (
          <span className="inline-flex min-h-11 items-center text-sm text-muted">No match centre from ESPN</span>
        )}
      </div>
    </Frame>
  );
}
