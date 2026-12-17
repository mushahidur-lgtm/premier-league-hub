import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { useSharedPoll, useSource } from "../lib/data.js";
import { LIVE_POLL_MS } from "../lib/match.js";
import { needsPolling } from "../lib/matchday.js";
import { browserPermission, claim, createAlertTracker, showBrowserNotification, useAlertPrefs } from "../lib/notify.js";
import { isPinned } from "../lib/pins.js";
import { toHash } from "../lib/route.js";
import { useFollowedIds } from "./EventStream.jsx";
import { usePins } from "./Pins.jsx";
import { clubBySlug } from "../config/clubs.js";

/** A match is watched from shortly before kick-off until well after it should have ended. */
const LEAD_MS = 5 * 60e3;
const TAIL_MS = 3.5 * 3600e3;
const MAX_SHOWN = 3;

const espnDay = (/** @type {number} */ t) => new Date(t).toISOString().slice(0, 10).replaceAll("-", "");

/**
 * Watches followed and pinned matches while any page of the site is open, and tells what is new: in the page
 * always, and as a browser notification when the visitor turned that on. Nothing is fetched unless such a match
 * is on; the scoreboard request is the same one the match pages make.
 */
export default function Alerts({ quiet = false }) {
  const prefs = useAlertPrefs();
  const pins = usePins();
  const followed = useFollowedIds();
  const league = useSource("league");
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), LIVE_POLL_MS);
    return () => clearInterval(id);
  }, []);

  const now = Date.now();
  const inWindow = (/** @type {number | null | undefined} */ t) =>
    t != null && t - now <= LEAD_MS && now - t <= TAIL_MS;
  const kickoffs = [
    ...(prefs.followed
      ? (league.data?.fixtures ?? [])
          .filter((f) => [f.home, f.away].some((s) => followed.has(clubBySlug(s)?.espnId)))
          .map((f) => f.kickoff?.getTime())
      : []),
    ...(prefs.pinned ? pins.map((p) => p.kickoff) : []),
  ].filter(inWindow);
  const days = [...new Set(kickoffs.map(espnDay))].sort();
  const key = days.length ? `scoreboards:${days.join(",")}` : null;
  const scores = useSource(key);
  const matches = useMemo(
    () => (scores.data ? [...scores.data.results, ...scores.data.fixtures] : null),
    [scores.data],
  );
  const wanted = (/** @type {any} */ m) =>
    (prefs.followed && (followed.has(m.home.id) || followed.has(m.away.id))) || (prefs.pinned && isPinned(pins, m));
  const background = prefs.browser && browserPermission() === "granted";
  useSharedPoll(key, scores.reload, !matches || needsPolling(matches.filter(wanted), now), LIVE_POLL_MS, {
    background,
  });

  const [tracker] = useState(createAlertTracker);
  const [shown, setShown] = useState(/** @type {import("../lib/notify.js").Alert[]} */ ([]));
  const [spoken, setSpoken] = useState("");
  const fresh = !scores.stale && scores.status !== "error";
  const at = scores.savedAt?.getTime();
  useEffect(() => {
    if (!fresh || !matches) return;
    const byId = new Map(matches.map((m) => [m.id, m]));
    const due = tracker
      .observe(matches, at ? { at } : undefined)
      .filter((a) => prefs[a.type] && wanted(byId.get(a.matchId)) && claim(a));
    if (!due.length) return;
    setShown((list) => [...list, ...due].slice(-MAX_SHOWN));
    const silent = (a) => (quiet === true || quiet === a.matchId) && (a.type === "goal" || a.type === "fulltime");
    const say = due.filter((a) => !silent(a));
    if (say.length) setSpoken(say.map((a) => a.body).join(" "));
    if (prefs.browser) due.forEach((a) => showBrowserNotification(a));
    // Only new data is a new look: changing a choice or a pin must not replay anything.
  }, [matches, fresh, at]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <p role="status" className="sr-only">
        {spoken}
      </p>
      {shown.length > 0 && (
        <section aria-label="New alerts" className="fixed right-2 bottom-2 left-2 z-40 space-y-2 sm:left-auto sm:w-80">
          <ul className="space-y-2">
            {shown.map((a) => (
              <li key={a.key} className="flex items-start gap-2 rounded-md border border-ink bg-surface p-2 shadow-lg">
                <a href={toHash({ name: "match", eventId: a.matchId })} className="min-h-11 min-w-0 flex-1">
                  <span className="block font-semibold">{a.title}</span>
                  <span className="block text-sm break-words text-muted">{a.body}</span>
                </a>
                <button
                  type="button"
                  aria-label={`Dismiss alert: ${a.title}`}
                  onClick={() => setShown((list) => list.filter((x) => x !== a))}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md hover:bg-field"
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
