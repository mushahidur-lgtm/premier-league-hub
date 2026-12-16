import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { isTimeOrdered, MAX_EVENTS } from "../lib/events.js";
import { toHash } from "../lib/route.js";

const LABEL = {
  goal: "Goal",
  penalty: "Penalty",
  "own-goal": "Own goal",
  red: "Red card",
  var: "VAR",
  score: "Score changed",
  yellow: "Yellow card",
  sub: "Substitution",
  "half-time": "Half-time",
  "full-time": "Full time",
};

function Row({ e, showMatch }) {
  // The score stays on one line ("(2–0)" never breaks in the middle), so it is its own no-wrap span.
  const score = e.kind !== "score" && e.score ? `(${e.score.home}–${e.score.away})` : null;
  const text =
    e.kind === "score"
      ? `${e.team}: score changed, scorer not listed yet`
      : [e.team, LABEL[e.kind], e.kind === "var" ? e.text : e.name].filter(Boolean).join(" · ");
  return (
    <li className="flex flex-wrap items-baseline gap-x-3 py-1.5">
      <span className="num w-14 shrink-0 text-lg font-bold">
        {e.minute ?? <span aria-label="no minute given">–</span>}
      </span>
      <span className="min-w-0 flex-1 break-words">
        {text}
        {score && (
          <>
            {" · "}
            <span className="whitespace-nowrap">{score}</span>
          </>
        )}
      </span>
      {showMatch && e.matchId && (
        <a
          href={toHash({ name: "match", eventId: e.matchId })}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-accent underline underline-offset-2"
        >
          {e.home} v {e.away}
          <span className="sr-only">, match centre</span>
        </a>
      )}
    </li>
  );
}

/**
 * A collapsed-by-default list of events, newest first. A disclosure button (`aria-expanded`) opens it; nothing
 * moves or scrolls by itself, and the list is not a live region (the celebrations already announce goals).
 * @param {{ events: import("../lib/events.js").LiveEvent[], total?: number, title?: string, showMatch?: boolean,
 *   defaultOpen?: boolean, emptyText?: string }} props
 */
export function EventsList({
  events,
  total = events.length,
  title = "Latest events",
  showMatch = true,
  defaultOpen = false,
  emptyText,
  controls = null,
  note = null,
  onToggle = null,
}) {
  const [open, setOpen] = useState(defaultOpen);
  const toggle = () => {
    setOpen(!open);
    onToggle?.(!open);
  };
  const id = useId();
  return (
    <section aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className="font-display text-2xl font-semibold">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-body`}
          onClick={toggle}
          className="inline-flex min-h-11 items-center gap-2 text-left"
        >
          <ChevronDown aria-hidden="true" className={`size-5 transition-transform ${open ? "" : "-rotate-90"}`} />
          {title} <span className="num text-muted">{total}</span>
        </button>
      </h2>
      <div id={`${id}-body`} hidden={!open}>
        {controls}
        {events.length === 0 ? (
          <p className="text-muted">{emptyText ?? "No goals or red cards reported yet."}</p>
        ) : (
          <>
            <ol className="divide-y divide-line">
              {events.map((e) => (
                <Row key={e.key} e={e} showMatch={showMatch} />
              ))}
            </ol>
            <p className="mt-1 text-sm text-muted">
              {isTimeOrdered(events)
                ? "Newest first, by the time ESPN recorded"
                : showMatch
                  ? "Newest first, by match minute (across matches this is not exact clock order)"
                  : "Newest first, by match minute"}
              {total > MAX_EVENTS ? `; the latest ${MAX_EVENTS} of ${total} shown` : ""}. From ESPN; a row with no
              minute or name means ESPN has not given one.{note ? ` ${note}` : ""}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
