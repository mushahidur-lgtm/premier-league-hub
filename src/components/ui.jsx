import { Component, createContext, useContext, useEffect, useMemo, useState } from "react";
import { darkCrest, useTheme } from "../lib/theme.js";
import { Inbox, RefreshCw, TriangleAlert } from "lucide-react";
import { clubByEspnId, clubBySlug } from "../config/clubs.js";
import { sizedCrest } from "../lib/crest.js";
import { fmtFull, timeAgo } from "../lib/format.js";
import { isChunkError } from "../lib/lazy.js";
import { useConnection } from "../lib/online.js";
import { buildStories } from "../lib/news.js";
import { toHash } from "../lib/route.js";

/** Shared button look: 44 px tall, visible focus from index.css. */
export const btn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-line bg-surface px-3 font-semibold text-ink hover:border-ink";
export const btnAccent =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-accent px-4 font-semibold text-accent-ink hover:opacity-90";

/** "ESPN club schedule · updated 3m ago", with the exact time on hover and for screen readers. */
export function SourceLine({ state }) {
  const connection = useConnection();
  if (!state.source) return null;
  const at = state.asOf;
  return (
    <p className="mt-3 text-sm text-muted">
      Source: {state.source.name}, {state.source.detail}
      {at && (
        <>
          {" · "}
          <time dateTime={at.toISOString()} title={fmtFull(at)}>
            updated {timeAgo(at)}
          </time>
        </>
      )}
      {connection !== "online" && " · saved copy"}
      {state.status === "refreshing" && connection === "online" && " · checking for updates…"}
    </p>
  );
}

/**
 * A secondary "where from, how fresh" line, for sections built from more than one source.
 * @param {{ label: string, at?: Date | null, live?: boolean }} props
 */
export function FreshnessLine({ label, at = null, live = false }) {
  return (
    <p className="mt-1 text-sm text-muted">
      {label}
      {live && " · live"}
      {at && (
        <>
          {" · "}
          <time dateTime={at.toISOString()} title={fmtFull(at)}>
            updated {timeAgo(at)}
          </time>
        </>
      )}
    </p>
  );
}

/**
 * One data section: heading, then loading / error / empty / stale states around `children(data)`,
 * then the source line. Every section on every page goes through this.
 * @param {{ title: string, id: string, state: any, empty?: string, children: (data: any) => any,
 *   action?: any, className?: string, headingLevel?: 2 | 3 }} props
 */
export function Section({
  title,
  id,
  state,
  empty = "Nothing to show yet.",
  children,
  action,
  note = null,
  sourceLine = true,
  hideTitle = false,
  className = "",
}) {
  const hasData = state.data != null;
  const connection = useConnection();
  return (
    <section aria-labelledby={id} className={`min-w-0 ${className}`}>
      <div className={hideTitle ? "sr-only" : "mb-3 flex items-end justify-between gap-3"}>
        <h2 id={id} className="font-display text-2xl font-semibold leading-tight">
          {title}
        </h2>
        {action}
      </div>
      {!hasData && (state.status === "loading" || state.status === "idle") && <Skeleton lines={4} />}
      {state.status === "error" && (
        <div
          role={connection === "offline" ? "status" : "alert"}
          className="flex flex-wrap items-center gap-3 rounded-md border border-loss/40 bg-surface p-3"
        >
          <TriangleAlert aria-hidden="true" className="size-5 shrink-0 text-loss" />
          <p className="min-w-0 flex-1">
            {hasData
              ? `${connection === "offline" ? "Offline: showing a saved copy" : "Couldn’t refresh; showing the saved copy"}${
                  state.asOf ? ` from ${fmtFull(state.asOf)}` : ""
                }. Nothing here is live.`
              : "Couldn’t load this section."}{" "}
            <span className="text-muted">({state.error})</span>
          </p>
          <button
            type="button"
            className={`${btn} disabled:opacity-60`}
            disabled={connection === "offline"}
            title={connection === "offline" ? "Needs a connection" : undefined}
            onClick={() => state.reload()}
          >
            <RefreshCw aria-hidden="true" className="size-4" /> Try again
          </button>
        </div>
      )}
      {hasData && state.stale && state.status !== "error" && (
        <p className="mb-2 text-sm font-semibold text-warn">
          {connection !== "online"
            ? `${connection === "offline" ? "Offline" : "Can’t reach the data"}: showing a saved copy${
                state.asOf ? ` from ${fmtFull(state.asOf)}` : ""
              }. Nothing here is live.`
            : state.status === "refreshing"
              ? "Saved copy from an earlier visit; updating…"
              : "This may be out of date."}
        </p>
      )}
      {hasData && state.empty && (
        <p className="flex items-center gap-2 rounded-md bg-field px-3 py-6 text-muted">
          <Inbox aria-hidden="true" className="size-5 shrink-0" />
          {empty}
        </p>
      )}
      {hasData && !state.empty && children(state.data)}
      {state.warnings?.length > 0 && <p className="mt-2 text-sm text-muted">{state.warnings.join(". ")}.</p>}
      {((sourceLine && hasData) || state.status === "error") && <SourceLine state={state} />}
      {note}
    </section>
  );
}

/**
 * Placeholder bars in the shape of content while it loads (the pulse stops under reduced motion). Screen
 * readers hear `label` once, from a status region.
 * @param {{ label?: string, lines?: number, heading?: boolean }} props
 */
export function Skeleton({ label = "Loading…", lines = 3, heading = false }) {
  const widths = ["w-11/12", "w-9/12", "w-10/12", "w-7/12", "w-8/12", "w-6/12"];
  return (
    <div role="status" className="space-y-3 py-1">
      <span className="sr-only">{label}</span>
      {heading && <div aria-hidden="true" className="h-9 w-1/2 animate-pulse rounded-md bg-field" />}
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} aria-hidden="true" className={`h-4 animate-pulse rounded bg-field ${widths[i % widths.length]}`} />
      ))}
    </div>
  );
}

/** Inside the scoreboard slab, crests use ESPN's dark-background versions in either theme. */
const OnBoard = createContext(false);

/** The scoreboard slab (index.css .board): charcoal in both themes, for scores and match headers. */
export function Board({ as = "div", className = "", children, ...rest }) {
  const Tag = as;
  return (
    <OnBoard.Provider value={true}>
      <Tag className={`board ${className}`} {...rest}>
        {children}
      </Tag>
    </OnBoard.Provider>
  );
}

/** ESPN CDN crest. Decorative next to a name, so alt is empty unless `label` is given. */
export function Crest({ src, espnId, size = 24, label = "" }) {
  const { theme } = useTheme();
  const onBoard = useContext(OnBoard);
  const base = src || (espnId ? `https://a.espncdn.com/i/teamlogos/soccer/500/${espnId}.png` : null);
  // ESPN draws a dark-background version of most crests (navy and black ones vanish on a dark page otherwise);
  // where it has none (a 404), fall back to the usual one.
  const [noDark, setNoDark] = useState(false);
  const knownMissing = clubByEspnId(espnId ?? /\/(\d+)\.png/.exec(base ?? "")?.[1] ?? "")?.noDarkCrest === true;
  const url = base && (theme === "dark" || onBoard) && !noDark && !knownMissing ? darkCrest(base) : base;
  if (!url) return <span style={{ width: size, height: size }} className="inline-block shrink-0" />;
  return (
    <img
      src={sizedCrest(url, size)}
      srcSet={`${sizedCrest(url, size, 2)} 2x`}
      alt={label}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={url !== base ? () => setNoDark(true) : undefined}
      className="inline-block shrink-0 object-contain"
      style={{ width: size, height: size }}
    />
  );
}

/** A team's name, linked to its club page when it's a Premier League club. */
export function TeamLink({ side, className = "" }) {
  const club = side?.id ? clubByEspnId(side.id) : null;
  const name = side?.short ?? side?.name ?? "TBD";
  if (!club) return <span className={className}>{name}</span>;
  return (
    <a
      href={toHash({ name: "club", slug: club.slug })}
      className={`inline-flex min-h-11 min-w-0 items-center underline-offset-2 hover:underline ${className}`}
    >
      {name}
    </a>
  );
}

export const RESULT = {
  W: { label: "Win", cls: "bg-win text-white" },
  D: { label: "Draw", cls: "bg-draw text-white" },
  L: { label: "Loss", cls: "bg-loss text-white" },
};

/**
 * A club's recent results as small W/D/L squares, oldest first, read out as words. Not links (the form comes
 * from FPL's fixture list, which has no ESPN match ids).
 * @param {{ entries: { result: "W" | "D" | "L", opponent: string, home: boolean, for: number, against: number }[] }} props
 */
export function FormMini({ entries }) {
  if (!entries?.length) return <span className="text-muted">–</span>;
  return (
    <span className="inline-flex gap-0.5 align-middle">
      <span className="sr-only">{entries.map((e) => RESULT[e.result].label).join(", ")}</span>
      {entries.map((e, i) => (
        <span
          key={i}
          aria-hidden="true"
          title={`${RESULT[e.result].label} ${e.for}–${e.against} ${e.home ? "v" : "at"} ${clubBySlug(e.opponent)?.shortName ?? e.opponent}`}
          className={`num inline-flex size-4 items-center justify-center rounded-[2px] text-[10px] leading-none font-bold sm:size-5 sm:text-xs ${RESULT[e.result].cls}`}
        >
          {e.result}
        </span>
      ))}
    </span>
  );
}

/** W / D / L chip with the full word for screen readers. */
export function ResultChip({ result, title }) {
  const r = RESULT[result];
  if (!r) return null;
  return (
    <span
      title={title}
      className={`num inline-flex size-7 items-center justify-center rounded-sm text-base font-bold ${r.cls}`}
    >
      <span aria-hidden="true">{result}</span>
      <span className="sr-only">{r.label}</span>
    </span>
  );
}

/** Ticking countdown to a kick-off; only this component re-renders every second. */
export function Countdown({ to }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const ms = to.getTime() - now;
  if (ms <= 0) return <span>Kick-off time reached</span>;
  const d = Math.floor(ms / 86400e3);
  const h = Math.floor((ms % 86400e3) / 3600e3);
  const m = Math.floor((ms % 3600e3) / 60e3);
  const s = Math.floor((ms % 60e3) / 1000);
  const parts = [
    [d, "d"],
    [h, "h"],
    [m, "m"],
  ].filter(([v], i) => v > 0 || i > 0);
  return (
    <span>
      {/* Screen readers get a calm, minute-level reading instead of a ticking one. */}
      <span aria-hidden="true" className="num text-2xl font-semibold tracking-wide">
        {parts.map(([v, u]) => `${v}${u}`).join(" ")} {d === 0 && `${s}s`}
      </span>
      <span className="sr-only">
        Kick-off in {d ? `${d} days, ` : ""}
        {h} hours and {m} minutes
      </span>
    </span>
  );
}

/** Catches render errors per route; a missing code chunk (after a deploy) offers a reload. */
export class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidUpdate(prev) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const chunk = isChunkError(error);
    return (
      <div role="alert" className="rounded-md border border-loss/40 bg-surface p-4">
        <h2 className="font-display text-2xl font-semibold">
          {chunk ? "This page needs a reload" : "Something went wrong on this page"}
        </h2>
        <p className="mt-1 text-muted">
          {chunk
            ? "The site was updated since you opened it, so part of this page couldn’t load."
            : "The rest of the site still works. Reloading usually fixes it."}
        </p>
        <button type="button" className={`${btnAccent} mt-3`} onClick={() => window.location.reload()}>
          Reload the page
        </button>
      </div>
    );
  }
}

/** Stories built once per news.json copy and shared by every component that shows news. */
const storyCache = new WeakMap();
export function useStories(data) {
  return useMemo(() => {
    if (!data?.items) return [];
    if (!storyCache.has(data)) storyCache.set(data, buildStories(data.items));
    return storyCache.get(data);
  }, [data]);
}

/** Sets the document title while mounted. */
export function useTitle(title) {
  useEffect(() => {
    if (title) document.title = title;
  }, [title]);
}
