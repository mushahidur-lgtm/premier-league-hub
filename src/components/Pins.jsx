import { Pin, PinOff } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { fmtDay } from "../lib/format.js";
import {
  getPins,
  MAX_PINS,
  getServerPins,
  splitPins,
  subscribePins,
  syncStoredPins,
  togglePin,
  unpinStored,
} from "../lib/pins.js";
import { toHash } from "../lib/route.js";

/** The saved pins, shared by every component that shows or changes them. */
export const usePins = () => useSyncExternalStore(subscribePins, getPins, getServerPins);

/** Keeps pins in step with the matches on screen (expiry, ids, gameweek) whenever that data changes. */
export function useSyncPins(matches, gw = null) {
  useEffect(() => {
    if (matches?.length) syncStoredPins(matches, gw);
  }, [matches, gw]);
}

/**
 * Pin / unpin one match. A toggle button: its name stays the same and `aria-pressed` carries the state, which the
 * icon (filled or outline) and, with `labelled`, the visible word repeat so colour is never the only cue.
 */
export function PinButton({ match, gw = null, pinned, labelled = false }) {
  const title = `${match.home.short ?? match.home.name} v ${match.away.short ?? match.away.name}`;
  return (
    <button
      type="button"
      aria-pressed={pinned}
      onClick={() => togglePin(match, gw)}
      className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md px-2 text-sm font-semibold ${
        pinned ? "text-accent" : "text-muted hover:text-ink"
      }`}
    >
      {pinned ? (
        <Pin aria-hidden="true" className="size-5" fill="currentColor" />
      ) : (
        <PinOff aria-hidden="true" className="size-5" />
      )}
      {labelled && <span aria-hidden="true">{pinned ? "Pinned" : "Pin this match"}</span>}
      <span className="sr-only">Pin {title}</span>
    </button>
  );
}

/**
 * The top of the match list's pin story: a hint when nothing is pinned, otherwise how many pinned matches are in
 * this gameweek and the ones that are not (kept from earlier visits, listed from what was saved, with a way to
 * unpin them).
 */
export function PinnedBar({ matches }) {
  const pins = usePins();
  const { here, elsewhere } = splitPins(pins, matches);
  return (
    <section aria-labelledby="pinned-heading" className="text-sm">
      <h2 id="pinned-heading" className="font-semibold">
        Pinned matches
      </h2>
      {pins.length === 0 ? (
        <p className="text-muted">
          Use the pin button on a match to keep it at the top of its section. Pins stay in this browser only.
        </p>
      ) : (
        <>
          {pins.length >= MAX_PINS && (
            <p className="text-muted">
              You have pinned the most matches allowed ({MAX_PINS}). Pinning another removes the oldest pin.
            </p>
          )}
          {here > 0 && (
            <p className="text-muted">
              {here} pinned {here === 1 ? "match is" : "matches are"} listed first in {here === 1 ? "its" : "their"}{" "}
              section.
            </p>
          )}
          {elsewhere.length > 0 && (
            <ul className="mt-1 divide-y divide-line">
              {elsewhere.map((p) => (
                <li key={`${p.id ?? ""}-${p.fplId ?? ""}`} className="flex flex-wrap items-center gap-x-3">
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold">
                      {p.home} v {p.away}
                    </span>
                    <span className="text-muted">
                      {p.kickoff ? `, ${fmtDay(new Date(p.kickoff))}` : ""}
                      {p.gw != null ? `, Gameweek ${p.gw}` : ""}
                      {p.ended ? ` (${p.ended.status})` : ""}
                    </span>
                  </span>
                  {p.gw != null && (
                    <a
                      href={toHash({ name: "matches", gw: p.gw })}
                      className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2"
                    >
                      Gameweek {p.gw}
                    </a>
                  )}
                  {p.id && (
                    <a
                      href={toHash({ name: "match", eventId: p.id })}
                      className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2"
                    >
                      Match centre
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => unpinStored(p)}
                    className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2"
                  >
                    Unpin
                    <span className="sr-only">
                      {" "}
                      {p.home} v {p.away}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
