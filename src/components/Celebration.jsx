import { Trophy, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { darkAccent } from "../lib/accent.js";
import { announcement, celebrations, FULL_TIME_MS, GOAL_MS } from "../lib/celebrate.js";
import { Crest } from "./ui.jsx";

/** True while the visitor asks for less motion; follows the setting if it changes. */
export function usePrefersReducedMotion() {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(() => typeof matchMedia === "function" && matchMedia(query).matches);
  useEffect(() => {
    if (typeof matchMedia !== "function") return undefined;
    const mq = matchMedia(query);
    const on = () => setReduced(mq.matches);
    on();
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return reduced;
}

/**
 * Watches a list of matches and queues a celebration for each new goal and each match that has just finished.
 * `fresh` is false while the data is a saved copy or a refresh failed: nothing is observed then, so a stale
 * copy never becomes the baseline a live update is compared with.
 * @param {any[]} matches
 * @param {{ fresh: boolean, at?: number | null }} source
 */
export function useCelebrations(matches, { fresh, at = null }) {
  const [queue, setQueue] = useState(/** @type {import("../lib/celebrate.js").Celebration[]} */ ([]));
  useEffect(() => {
    if (!fresh) return;
    const found = celebrations.observe(matches, at ? { at } : undefined);
    // A celebration already queued is never queued again, whatever re-ran this effect.
    if (found.length) setQueue((q) => [...q, ...found.filter((c) => !q.some((x) => x.id === c.id))]);
  }, [matches, fresh, at]);
  // Dismissing names the celebration it means, so a timer and a click arriving together skip only one.
  const next = useCallback((/** @type {string | undefined} */ id) => {
    setQueue((q) => (q.length && (id === undefined || q[0].id === id) ? q.slice(1) : q));
  }, []);
  return { current: queue[0] ?? null, waiting: Math.max(0, queue.length - 1), next };
}

const PIECES = 28;
/** Confetti positions come from the index, so a render is always the same and needs no random numbers. */
const piece = (/** @type {number} */ i) => ({
  left: `${(i * 37 + 11) % 100}%`,
  delay: `${((i * 53) % 70) / 100}s`,
  duration: `${1.8 + ((i * 29) % 12) / 10}s`,
  drift: `${((i * 41) % 21) - 10}vw`,
  turn: `${(i % 2 ? 1 : -1) * (300 + ((i * 17) % 300))}deg`,
});

function Confetti({ colours }) {
  return (
    <div aria-hidden="true" className="cele-confetti">
      {Array.from({ length: PIECES }, (_, i) => {
        const p = piece(i);
        return (
          <span
            key={i}
            style={{
              left: p.left,
              background: colours[i % colours.length],
              animationDelay: p.delay,
              animationDuration: p.duration,
              "--drift": p.drift,
              "--turn": p.turn,
            }}
          />
        );
      })}
    </div>
  );
}

/** The scoring side's number counts up from the old score after a beat; the other side stays put. */
function ScoreNumber({ value, was, lit, still }) {
  const [shown, setShown] = useState(still ? value : was);
  useEffect(() => {
    if (still || was === value) return undefined;
    const id = setTimeout(() => setShown(value), 900);
    return () => clearTimeout(id);
  }, [still, was, value]);
  return (
    <span
      key={shown}
      className={`cele-score num text-6xl leading-none font-bold sm:text-7xl ${lit && shown === value ? "cele-bump" : ""}`}
    >
      {shown}
    </span>
  );
}

function Team({ team, children }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
      <Crest src={team.logo} size={48} />
      <span className="max-w-full truncate text-base font-semibold sm:text-lg">{team.short}</span>
      {children}
    </div>
  );
}

function Card({ c, still, onDismiss }) {
  const goal = c.type === "goal";
  const scoring = goal ? (c.side === "home" ? c.home : c.away) : null;
  const winner = !goal && c.winner ? (c.winner === "home" ? c.home : c.away) : null;
  const accent = (goal ? scoring : winner)?.colour ?? null;
  const tint = accent ? darkAccent(accent) : "#cbd5d0";
  return (
    <div
      className="cele-card pointer-events-auto relative w-full max-w-md overflow-hidden rounded-lg border border-white/20 bg-[#121715] p-4 text-[#f4f7f3] shadow-2xl sm:p-5"
      style={{ borderTop: `6px solid ${tint}`, boxShadow: `0 0 60px -10px ${tint}` }}
    >
      <div aria-hidden="true">
        <p
          className="cele-title font-display text-5xl leading-none font-extrabold tracking-tight uppercase sm:text-6xl"
          style={{ textShadow: `0 0 24px ${tint}` }}
        >
          {goal ? "Goal!" : "Full time"}
        </p>
        {goal && (
          <p className="mt-1 text-lg font-semibold" style={{ color: tint }}>
            {scoring.name}
          </p>
        )}
        {goal && c.scorer && (
          <p className="num text-base">
            {[c.scorer.name, c.scorer.minute].filter(Boolean).join(" ")}
            {c.scorer.kind === "own-goal" ? " (own goal)" : c.scorer.kind === "penalty" ? " (penalty)" : ""}
          </p>
        )}
        <div className="mt-3 flex items-center justify-between gap-2">
          <Team team={c.home}>
            {winner === c.home && (
              <span className="inline-flex items-center gap-1 rounded-sm bg-[#f4f7f3] px-2 py-0.5 text-sm font-bold text-[#121715]">
                <Trophy size={14} aria-hidden="true" /> Winner
              </span>
            )}
          </Team>
          <div className="flex items-center gap-2" style={{ color: "#f4f7f3" }}>
            <ScoreNumber
              value={c.home.score}
              was={goal ? c.before.home : c.home.score}
              lit={goal && c.side === "home"}
              still={still || !goal}
            />
            <span className="text-3xl text-white/60">–</span>
            <ScoreNumber
              value={c.away.score}
              was={goal ? c.before.away : c.away.score}
              lit={goal && c.side === "away"}
              still={still || !goal}
            />
          </div>
          <Team team={c.away}>
            {winner === c.away && (
              <span className="inline-flex items-center gap-1 rounded-sm bg-[#f4f7f3] px-2 py-0.5 text-sm font-bold text-[#121715]">
                <Trophy size={14} aria-hidden="true" /> Winner
              </span>
            )}
          </Team>
        </div>
        {!goal && !winner && <p className="mt-2 text-center text-base text-white/80">Honours even</p>}
        {!goal && winner && c.penalties && (
          <p className="mt-2 text-center text-base font-semibold">
            {winner.short} win on penalties{" "}
            <span className="num">
              ({c.penalties.home}–{c.penalties.away})
            </span>
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(c.id)}
        className="absolute top-1 right-1 inline-flex size-11 items-center justify-center rounded-md text-[#f4f7f3]"
      >
        <X aria-hidden="true" size={20} />
        <span className="sr-only">Dismiss celebration</span>
      </button>
    </div>
  );
}

/**
 * The celebration on screen: a card near the top of the page with confetti and a short flash, never covering
 * the page or taking focus. A screen reader gets one polite announcement. Mount once per page; it renders
 * nothing when there is nothing to show.
 * @param {{ current: import("../lib/celebrate.js").Celebration | null, waiting: number, next: (id?: string) => void }} props
 */
export function CelebrationLayer({ current, waiting, next }) {
  const still = usePrefersReducedMotion();
  const nextRef = useRef(next);
  nextRef.current = next;
  const id = current?.id ?? null;
  const goal = current?.type === "goal";
  // A backlog (several goals in one look) plays faster so none is lost or left for minutes.
  const ms = (goal ? GOAL_MS : FULL_TIME_MS) * (waiting > 1 ? 0.55 : 1);
  useEffect(() => {
    if (!id) return undefined;
    const timer = setTimeout(() => nextRef.current(id), ms);
    // Escape dismisses it for keyboard users; it never takes focus, so nothing else is disturbed.
    const onKey = (/** @type {KeyboardEvent} */ e) => e.key === "Escape" && nextRef.current(id);
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
    };
  }, [id, ms]);

  const accent = current
    ? ((goal
        ? current.side === "home"
          ? current.home
          : current.away
        : current.winner
          ? current[current.winner]
          : null
      )?.colour ?? null)
    : null;
  const tint = accent ? darkAccent(accent) : "#cbd5d0";
  return (
    <>
      <div role="status" aria-live="polite" className="sr-only">
        {current ? announcement(current) : ""}
      </div>
      {current && (
        <div
          key={current.id}
          className="cele-root pointer-events-none fixed inset-0 z-50 flex items-start justify-center overflow-hidden px-3 pt-20 sm:pt-28"
          style={{ "--cele-ms": `${ms}ms`, "--cele-tint": tint }}
        >
          {!still && <div aria-hidden="true" className="cele-flash" />}
          {!still && <Confetti colours={[tint, "#f4f7f3", accent ? "#ffffff" : "#9fb3a8", tint]} />}
          <Card c={current} still={still} onDismiss={next} />
        </div>
      )}
    </>
  );
}
