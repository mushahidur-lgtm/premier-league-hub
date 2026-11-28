import { clubByEspnId } from "../config/clubs.js";
import { fmtDay } from "../lib/format.js";
import { trend, trendKeys } from "../lib/profile.js";

const oppOf = (g) => clubByEspnId(g.opponentId)?.abbr ?? g.opponent ?? "?";

/**
 * One statistic, one bar per match, oldest on the left, from a zero baseline. A match without the figure
 * shows a dash instead of a bar. The values are printed on the chart and repeated in the match table below.
 */
function Bars({ label, data }) {
  const scale = Math.max(1, data.max);
  const spoken = data.points.map((p) => `${oppOf(p.game)} ${p.value == null ? "not available" : p.value}`).join(", ");
  return (
    <figure className="min-w-0 rounded-lg border border-line bg-surface p-3">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="font-display text-lg font-semibold">{label}</span>
        <span className="text-sm text-muted">
          <span className="num text-xl font-bold text-ink">{data.total}</span> in {data.points.length - data.missing}
        </span>
      </figcaption>
      <div role="img" aria-label={`${label} by match, oldest first: ${spoken}`} className="mt-2 flex gap-1">
        {data.points.map(({ game, value }) => (
          <div
            key={game.eventId}
            title={`${game.date ? fmtDay(game.date) : ""} ${game.home ? "v" : "at"} ${game.opponent ?? oppOf(game)}: ${value ?? "not available"}`}
            className="flex min-w-0 flex-1 flex-col items-center"
          >
            <span aria-hidden="true" className="num text-sm font-semibold">
              {value ?? "–"}
            </span>
            <span aria-hidden="true" className="flex h-20 w-full items-end justify-center border-b-2 border-ink">
              {value != null && value > 0 && (
                <span
                  className="w-full max-w-6 rounded-t-sm bg-accent"
                  style={{ height: `${(value / scale) * 100}%` }}
                />
              )}
            </span>
            <span aria-hidden="true" className="num mt-1 block w-full truncate text-center text-xs text-muted">
              {oppOf(game)}
            </span>
          </div>
        ))}
      </div>
    </figure>
  );
}

/** Small multiples of the recent matches, each statistic on its own scale (named in its heading). */
export default function PlayerCharts({ games, keeper }) {
  const charts = trendKeys(keeper)
    .map(([key, label]) => ({ key, label, data: trend(games, key) }))
    .filter((c) => c.data);
  return (
    <>
      {charts.length ? (
        <div className="grid gap-3 md:grid-cols-2">
          {charts.map((c) => (
            <Bars key={c.key} label={c.label} data={c.data} />
          ))}
        </div>
      ) : (
        <p className="rounded-md bg-field px-3 py-6 text-muted">
          Not enough matches with figures from ESPN to draw a trend.
        </p>
      )}
      <p className="mt-2 text-sm text-muted">
        Last {Math.min(10, games.length)} league appearances, oldest first; each chart has its own scale, from zero. “–”
        means ESPN gives no figure. Minutes per match aren’t charted: ESPN’s match log doesn’t include them.
      </p>
    </>
  );
}
