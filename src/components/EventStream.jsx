import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { CLUBS, clubBySlug } from "../config/clubs.js";
import { useSharedPoll, useSource } from "../lib/data.js";
import { filterStream, liveEvents, MAX_EVENTS, STREAM_CATEGORIES, withSummaryExtras } from "../lib/events.js";
import { followedClubs, useFollows } from "../lib/follows.js";
import { LIVE_POLL_MS } from "../lib/match.js";
import { classifyMatch } from "../lib/matchday.js";
import { isPinned } from "../lib/pins.js";
import { useMyClub } from "../lib/storage.js";
import { EventsList } from "./EventsList.jsx";

/** Most pinned matches in play whose summaries are fetched for substitutions and VAR. */
const MAX_SUMMARIES = 5;

/** ESPN's ids of the followed clubs, the primary club included. */
export function useFollowedIds() {
  const follows = useFollows();
  const { slug } = useMyClub();
  return useMemo(() => new Set(followedClubs(follows, slug).clubs.map((c) => c.espnId)), [follows, slug]);
}

/** One pinned live match's summary, polled like the match centre polls it. Draws nothing. */
function Summary({ id, onData }) {
  const summary = useSource(`summary:${id}`);
  useSharedPoll(`summary:${id}`, summary.reload, true, LIVE_POLL_MS);
  useEffect(() => {
    if (summary.data) onData(id, summary.data);
  }, [id, summary.data, onData]);
  return null;
}

function Select({ label, value, onChange, children }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-sm text-muted">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 w-full rounded-md border border-line bg-surface px-2 font-semibold"
      >
        {children}
      </select>
    </div>
  );
}

/**
 * The league-wide events of matches in play or just finished, with filters. Goals and cards come from the
 * scoreboard the page already polls; substitutions and VAR only from the summaries of pinned matches in play.
 * @param {{ matches: any[], now: number, pins: import("../lib/pins.js").Pin[] }} props
 */
export function EventStream({ matches, now, pins }) {
  const [category, setCategory] = useState("all");
  const [who, setWho] = useState("all");
  const [club, setClub] = useState("");
  const [match, setMatch] = useState("");
  const followed = useFollowedIds();
  const [open, setOpen] = useState(false);
  const [summaries, setSummaries] = useState({});
  const onData = useCallback((id, data) => setSummaries((s) => (s[id] === data ? s : { ...s, [id]: data })), []);
  // Summaries are only asked for while the list is open.
  const detailed = open
    ? matches
        .filter((m) => m.id && m.source !== "fpl" && classifyMatch(m, now) === "live" && isPinned(pins, m))
        .slice(0, MAX_SUMMARIES)
    : [];

  const minute = Math.floor(now / 60e3);
  const feed = useMemo(
    () =>
      liveEvents(
        matches.map((m) => withSummaryExtras(m, summaries[m.id])),
        minute * 60e3,
        Infinity,
        { all: true },
      ),
    [matches, summaries, minute],
  );
  const listed = [...new Map(feed.events.map((e) => [e.matchId, `${e.home} v ${e.away}`])).entries()];
  // A match or club that has dropped out of the data is no longer a filter.
  const matchId = listed.some(([id]) => id === match) ? match : null;
  const clubIds = who === "followed" ? followed : club && clubBySlug(club) ? new Set([clubBySlug(club).espnId]) : null;
  const matchIds = who === "pinned" ? new Set(matches.filter((m) => isPinned(pins, m)).map((m) => String(m.id))) : null;
  const shown = filterStream(feed.events, { category, clubIds, matchId, matchIds });
  const filtered = category !== "all" || who !== "all" || !!club || !!matchId;

  return (
    <>
      {detailed.map((m) => (
        <Summary key={m.id} id={m.id} onData={onData} />
      ))}
      {feed.live > 0 || feed.total > 0 ? (
        <EventsList
          onToggle={setOpen}
          events={shown.slice(0, MAX_EVENTS)}
          total={shown.length}
          emptyText={filtered ? "No events match these filters." : "No events reported yet in matches in play."}
          note="Half-time and full-time come from ESPN's match status. Substitutions and VAR are listed only for pinned matches in play."
          controls={
            <fieldset className="my-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
              <legend className="sr-only">Filter events</legend>
              <Select label="Event type" value={category} onChange={setCategory}>
                {STREAM_CATEGORIES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
              <Select label="Events from" value={who} onChange={setWho}>
                <option value="all">All matches</option>
                <option value="followed">Followed clubs</option>
                <option value="pinned">Pinned matches</option>
              </Select>
              <Select
                label="Events club"
                value={who === "followed" ? "" : club}
                onChange={(v) => (setClub(v), setWho("all"))}
              >
                <option value="">Any club</option>
                {CLUBS.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.shortName}
                  </option>
                ))}
              </Select>
              <Select label="Events match" value={matchId ?? ""} onChange={setMatch}>
                <option value="">Any match</option>
                {listed.map(([id, title]) => (
                  <option key={id} value={id}>
                    {title}
                  </option>
                ))}
              </Select>
            </fieldset>
          }
        />
      ) : null}
    </>
  );
}
