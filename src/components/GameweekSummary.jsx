/**
 * The gameweek's counts: played, live, remaining, goals, draws and wins, from lib/matchday.js summariseGameweek.
 * A row of figures on the gameweek board, with a quiet note under it for anything the figures leave out.
 */
const METRICS = [
  ["played", "Played"],
  ["live", "Live"],
  ["remaining", "Remaining"],
  ["goals", "Goals"],
  ["draws", "Draws"],
  ["homeWins", "Home wins"],
  ["awayWins", "Away wins"],
];

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** @param {{ summary: ReturnType<typeof import("../lib/matchday.js").summariseGameweek>, scoresStatus?: string }} props */
export function GameweekSummary({ summary, scoresStatus = "ok" }) {
  const notes = [];
  if (scoresStatus === "loading") notes.push("Live scores are loading, so these figures may change.");
  if (scoresStatus === "error")
    notes.push("ESPN live scores are unavailable, so these figures come from what is saved.");
  if (summary.fromFpl > 0) notes.push(`${plural(summary.fromFpl, "result")} from Fantasy Premier League, not ESPN.`);
  if (summary.unscored > 0)
    notes.push(
      `${plural(summary.unscored, "finished match", "finished matches")} without a score: left out of goals, draws and wins.`,
    );
  if (summary.liveGoals > 0) notes.push(`${plural(summary.liveGoals, "goal")} in live matches, not included in Goals.`);
  if (summary.awaiting > 0)
    notes.push(
      `${plural(summary.awaiting, "match", "matches")} past kick-off and awaiting a status from ESPN: not counted as remaining, live or played.`,
    );
  const out = summary.postponed + summary.cancelled;
  if (out > 0) notes.push(`${plural(out, "match", "matches")} postponed or cancelled: not counted as played.`);
  const unsure = summary.abandoned + summary.unknown;
  if (unsure > 0) notes.push(`${plural(unsure, "match", "matches")} with no confirmed status: not counted.`);
  return (
    <div>
      <dl className="mt-4 grid grid-cols-4 gap-x-4 gap-y-3 sm:grid-cols-7">
        {METRICS.map(([key, label]) => {
          const n = summary[key];
          return (
            <div key={key} className="flex min-w-0 flex-col-reverse">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className={`num text-4xl leading-none font-bold ${key === "live" && n > 0 ? "text-live-text" : ""}`}>
                {n}
              </dd>
            </div>
          );
        })}
      </dl>
      {notes.length > 0 && (
        <ul className="mt-3 space-y-0.5 text-sm text-muted">
          {notes.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The one-line count on the home slab, from the same summary as the Match Day figures: played, still to play
 * (kick-off in the future only) and, separately, matches past kick-off that are awaiting a status from ESPN.
 * @param {{ summary: ReturnType<typeof import("../lib/matchday.js").summariseGameweek>, scoresUnavailable?: boolean }} props
 */
export function CountsLine({ summary, scoresUnavailable = false }) {
  return (
    <>
      {summary.live > 0 && <strong className="text-live-text">{summary.live} live now. </strong>}
      {summary.played} played, {summary.remaining} to play
      {summary.awaiting > 0 ? `, ${summary.awaiting} awaiting status` : ""}
      {scoresUnavailable ? " (live scores unavailable)" : ""}
    </>
  );
}
