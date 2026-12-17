import { cloneElement, useId, useMemo } from "react";
import { useSource } from "../lib/data.js";
import {
  LEADERS_WORDS,
  clubHistory,
  clubIndex,
  clubSummary,
  groupByMonth,
  pickSeason,
  resultsFor,
} from "../lib/archive.js";
import { fmtDate, fmtDay, ordinal, signed } from "../lib/format.js";
import { toHash } from "../lib/route.js";
import { titleFor } from "../lib/titles.js";
import { Crest, Section, useTitle } from "./ui.jsx";

const control = "min-h-11 rounded-md border border-line bg-surface px-2";
const VIEWS = /** @type {const} */ ([
  ["table", "Table"],
  ["results", "Results"],
  ["clubs", "Clubs"],
  ["leaders", "Top scorers"],
]);
const monthName = (/** @type {Date} */ d) => fmtDate(d, { month: "long", year: "numeric" });

/** A labelled control: the label names the control by id. */
function Field({ label, children }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {cloneElement(children, { id })}
    </div>
  );
}

/** What was and was not possible for one season, in words. */
function CoverageLine({ season }) {
  const c = season.coverage;
  const notes = season.flags.length;
  return (
    <p className="text-sm text-muted">
      {c.results} of {c.expected} results
      {c.fromSchedules > 0 && `, ${c.fromSchedules} of them from club schedules because the scoreboard lacked them`}
      {" · "}
      {c.tableAgrees
        ? "the results add up to ESPN’s table"
        : "the results do not add up to ESPN’s table for every club"}
      {notes > 0 && ` · ${notes} ${notes === 1 ? "note" : "notes"} below`}
    </p>
  );
}

/** Every season's coverage, and what the archive leaves out. */
function CoverageAll({ index }) {
  return (
    <details className="rounded-md border border-line p-3">
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">
        Coverage for every season, and what is left out
      </summary>
      <div className="mt-2 space-y-3">
        <div className="-mx-3 overflow-x-auto px-3">
          <table className="w-full border-collapse text-left text-sm">
            <caption className="sr-only">Coverage of each archived season</caption>
            <thead>
              <tr className="border-b-2 border-ink text-muted">
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Season
                </th>
                <th scope="col" className="num py-2 pr-3 text-right font-semibold">
                  Results
                </th>
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Results v ESPN’s table
                </th>
                <th scope="col" className="py-2 font-semibold">
                  Top scorers
                </th>
              </tr>
            </thead>
            <tbody>
              {index.seasons.map((s) => (
                <tr key={s.year} className="border-b border-line">
                  <th scope="row" className="py-1.5 pr-3 text-left font-semibold">
                    <a
                      href={toHash({ name: "archive", season: s.year, view: "table", club: null, vs: null })}
                      className="inline-flex min-h-11 items-center underline-offset-2 hover:underline"
                    >
                      {s.label}
                    </a>
                  </th>
                  <td className="num py-1.5 pr-3 text-right">
                    {s.results}/380{s.fromSchedules > 0 && ` (${s.fromSchedules} from schedules)`}
                  </td>
                  <td className="py-1.5 pr-3">
                    {s.tableAgrees ? "Agree" : `Differ, ${s.flags} ${s.flags === 1 ? "note" : "notes"}`}
                  </td>
                  <td className="py-1.5">
                    {
                      {
                        checked: "Shown, top scorer checked",
                        unchecked: "Shown, unchecked",
                        rejected: "Not shown: failed a check",
                        none: "Not shown: none from ESPN",
                      }[s.leaders]
                    }
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Matchweek numbers: ESPN has none for past seasons, so results are grouped by month.</li>
          <li>
            Team statistics (possession, shots, passes, corners, cards): ESPN’s figures are missing for most seasons and
            disagree with a second source where they exist, so none are shown. Figures on the Clubs view are worked out
            from the results.
          </li>
          <li>Expected goals and per-90 figures: not available for any past season.</li>
          <li>Seasons before 2002-03: ESPN has no table for them.</li>
          <li>
            Where ESPN’s points differ from wins and draws, ESPN’s figure is shown with a note. This site never works
            out its own table.
          </li>
        </ul>
      </div>
    </details>
  );
}

function TableView({ season }) {
  const notes = season.flags;
  return (
    <div className="space-y-4">
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">{season.label} Premier League final table, as ESPN lists it</caption>
          <thead>
            <tr className="border-b-2 border-ink text-sm text-muted">
              <th scope="col" className="w-8 py-2 pr-1 text-right font-semibold">
                <abbr title="Position">Pos</abbr>
              </th>
              <th scope="col" className="py-2 pl-3 font-semibold">
                Club
              </th>
              <th scope="col" className="num px-1 py-2 text-right font-semibold">
                <abbr title="Played">P</abbr>
              </th>
              {[
                ["W", "Won"],
                ["D", "Drawn"],
                ["L", "Lost"],
              ].map(([k, t]) => (
                <th key={k} scope="col" className="num hidden px-1 py-2 text-right font-semibold sm:table-cell">
                  <abbr title={t}>{k}</abbr>
                </th>
              ))}
              {[
                ["GF", "Goals for"],
                ["GA", "Goals against"],
              ].map(([k, t]) => (
                <th key={k} scope="col" className="num hidden px-1 py-2 text-right font-semibold md:table-cell">
                  <abbr title={t}>{k}</abbr>
                </th>
              ))}
              <th scope="col" className="num px-1 py-2 text-right font-semibold">
                <abbr title="Goal difference">GD</abbr>
              </th>
              <th scope="col" className="num py-2 pl-1 text-right font-semibold">
                <abbr title="Points, as ESPN lists them">Pts</abbr>
              </th>
            </tr>
          </thead>
          <tbody>
            {season.table.map((r) => {
              const c = season.clubs[r.club];
              return (
                <tr key={c.id} className="border-b border-line">
                  <td className="num py-1.5 pr-1 text-right text-lg">{r.pos}</td>
                  <td className="py-1.5 pl-3">
                    <span className="flex min-w-0 items-center gap-2">
                      <Crest espnId={c.id} size={22} />
                      <a
                        href={toHash({ name: "archive", season: season.year, view: "clubs", club: c.id, vs: null })}
                        className="inline-flex min-h-11 items-center underline-offset-2 hover:underline sm:min-h-0"
                      >
                        <span className="sm:hidden">{c.abbr || c.short}</span>
                        <span className="hidden sm:inline">{c.short}</span>
                        <span className="sr-only sm:hidden"> ({c.name})</span>
                      </a>
                    </span>
                  </td>
                  <td className="num px-1 py-1.5 text-right text-lg">{r.gp}</td>
                  <td className="num hidden px-1 py-1.5 text-right text-lg sm:table-cell">{r.w}</td>
                  <td className="num hidden px-1 py-1.5 text-right text-lg sm:table-cell">{r.d}</td>
                  <td className="num hidden px-1 py-1.5 text-right text-lg sm:table-cell">{r.l}</td>
                  <td className="num hidden px-1 py-1.5 text-right text-lg md:table-cell">{r.gf}</td>
                  <td className="num hidden px-1 py-1.5 text-right text-lg md:table-cell">{r.ga}</td>
                  <td className="num px-1 py-1.5 text-right text-lg">{signed(r.gf - r.ga)}</td>
                  <td className="num py-1.5 pl-1 text-right text-lg font-bold">
                    {r.pts}
                    {r.ded > 0 && (
                      <>
                        <span aria-hidden="true">*</span>
                        <span className="sr-only"> (includes a deduction of {r.ded})</span>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {season.table.some((r) => r.ded > 0) && (
        <p className="text-sm text-muted">
          * Points deducted:{" "}
          {season.table
            .filter((r) => r.ded > 0)
            .map((r) => `${season.clubs[r.club].short} ${r.ded}`)
            .join(", ")}
          . ESPN’s points already include them.
        </p>
      )}
      {notes.length > 0 && (
        <div className="rounded-md border border-warn/50 p-3" role="note">
          <h3 className="font-semibold">Notes on this season’s data</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
            {notes.map((f, i) => (
              <li key={i}>
                <strong>{season.clubs[f.club].short}:</strong> {f.text}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Results grouped by month, in the viewer's time zone. */
function ResultsList({ season, results, club = -1 }) {
  const groups = useMemo(() => groupByMonth(results, monthName), [results]);
  if (!results.length) return <p className="rounded-md bg-field px-3 py-6 text-muted">No matches to show.</p>;
  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <section key={g.month} aria-label={g.month}>
          <h3 className="mb-1 font-semibold text-muted">{g.month}</h3>
          <ul className="divide-y divide-line border-y border-line">
            {g.results.map((r, i) => {
              const h = season.clubs[r.home];
              const a = season.clubs[r.away];
              return (
                <li
                  key={i}
                  className="grid min-h-11 grid-cols-[4.5rem_1fr_auto_1fr] items-center gap-2 py-1.5 text-sm sm:grid-cols-[6rem_1fr_auto_1fr] sm:text-base"
                >
                  <time dateTime={r.at.toISOString()} className="text-muted">
                    {fmtDay(r.at)}
                  </time>
                  <span className={`text-right ${club === r.home ? "font-bold" : ""}`}>{h.short}</span>
                  <span className="num min-w-12 rounded bg-field px-2 py-0.5 text-center font-bold">
                    {r.hs}–{r.as}
                  </span>
                  <span className={club === r.away ? "font-bold" : ""}>{a.short}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** A club select for this season's clubs. */
function ClubField({ season, label, value, onChange, none, skip = -1 }) {
  return (
    <Field label={label}>
      <select className={control} value={value} onChange={(e) => onChange(e.target.value || null)}>
        {none && <option value="">{none}</option>}
        {season.clubs
          .map((c, i) => ({ c, i }))
          .filter(({ i }) => i !== skip)
          .sort((x, y) => x.c.name.localeCompare(y.c.name))
          .map(({ c }) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
      </select>
    </Field>
  );
}

function ResultsView({ season, route, go }) {
  const club = clubIndex(season, route.club);
  const vs = club >= 0 ? clubIndex(season, route.vs) : -1;
  const results = useMemo(() => resultsFor(season, club, vs), [season, club, vs]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <ClubField
          season={season}
          label="Club"
          value={club >= 0 ? season.clubs[club].id : ""}
          none="All clubs"
          onChange={(id) => go({ club: id, vs: null })}
        />
        {club >= 0 && (
          <ClubField
            season={season}
            label="Against"
            value={vs >= 0 ? season.clubs[vs].id : ""}
            none="Any club"
            skip={club}
            onChange={(id) => go({ vs: id })}
          />
        )}
      </div>
      <p className="text-sm text-muted" aria-live="polite">
        {results.length} {results.length === 1 ? "match" : "matches"}. Dates are in your time zone.
      </p>
      <ResultsList season={season} results={results} club={club} />
    </div>
  );
}

const rec = (/** @type {{ p: number, w: number, d: number, l: number, gf: number, ga: number }} */ t) =>
  `${t.w}-${t.d}-${t.l}, goals ${t.gf}–${t.ga}`;

function ClubsView({ season, index, route, go }) {
  const club = Math.max(clubIndex(season, route.club), 0);
  const c = season.clubs[club];
  const row = season.table.find((r) => r.club === club);
  const sum = useMemo(() => clubSummary(season, club), [season, club]);
  const history = useMemo(() => clubHistory(index, c.id), [index, c.id]);
  const results = useMemo(() => resultsFor(season, club), [season, club]);
  const note = season.flags.filter((f) => f.club === club);
  const match = (/** @type {{ r: any, gf: number, ga: number } | null} */ m) =>
    m
      ? `${season.clubs[m.r.home].short} ${m.r.hs}–${m.r.as} ${season.clubs[m.r.away].short}, ${fmtDate(m.r.at, { day: "numeric", month: "short", year: "numeric" })}`
      : "none";
  return (
    <div className="space-y-5">
      <ClubField season={season} label="Club" value={c.id} onChange={(id) => go({ club: id, vs: null })} />
      <div className="flex items-center gap-3">
        <Crest espnId={c.id} size={40} />
        <div>
          <h3 className="font-display text-xl font-semibold">{c.name}</h3>
          {row && (
            <p className="text-muted">
              {season.label}: finished {ordinal(row.pos)}, {row.pts} points (ESPN)
            </p>
          )}
        </div>
      </div>
      {note.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm" role="note">
          {note.map((f, i) => (
            <li key={i}>{f.text}</li>
          ))}
        </ul>
      )}
      <section aria-labelledby="club-summary">
        <h3 id="club-summary" className="mb-1 font-semibold">
          Worked out from the results
        </h3>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {[
            ["Home (won-drawn-lost)", rec(sum.home)],
            ["Away (won-drawn-lost)", rec(sum.away)],
            ["Clean sheets", String(sum.cleanSheets)],
            ["Matches without a goal", String(sum.failedToScore)],
            ["Longest unbeaten run", `${sum.longestUnbeaten} matches`],
            ["Longest winning run", `${sum.longestWins} matches`],
            ["Biggest win", match(sum.biggestWin)],
            ["Heaviest defeat", match(sum.heaviestDefeat)],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap justify-between gap-x-3 border-b border-line py-1">
              <dt className="text-muted">{k}</dt>
              <dd className="num font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section aria-labelledby="club-history">
        <h3 id="club-history" className="mb-1 font-semibold">
          Every season in the archive
        </h3>
        <ol className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
          {history.map((h) => (
            <li key={h.year} className="border-b border-line">
              <a
                href={toHash({ name: "archive", season: h.year, view: "clubs", club: c.id, vs: null })}
                className="flex min-h-11 items-center justify-between gap-3 underline-offset-2 hover:underline"
                aria-current={h.year === season.year ? "true" : undefined}
              >
                <span className={h.year === season.year ? "font-bold" : ""}>{h.label}</span>
                <span className="num">
                  {h.pos}
                  {h.champion && " (champions)"} · {h.pts} pts
                </span>
              </a>
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="club-results">
        <h3 id="club-results" className="mb-2 font-semibold">
          Results
        </h3>
        <ResultsList season={season} results={results} club={club} />
      </section>
    </div>
  );
}

function LeaderList({ title, list, season }) {
  // Tied values share a position (1, 2, 2, 4).
  const rows = list.map((l, i) => ({ ...l, pos: list.findIndex((x) => x.value === l.value) + 1, i }));
  return (
    <section aria-label={title}>
      <h3 className="mb-1 font-semibold">{title}</h3>
      <ol className="border-t border-line">
        {rows.map((l) => (
          <li key={l.id + l.i} className="flex min-h-11 items-center gap-3 border-b border-line py-1">
            <span className="num w-6 text-right text-muted">{l.pos}</span>
            <span className="min-w-0 flex-1">
              {l.name}
              {l.club != null && <span className="text-muted"> · {season.clubs[l.club].short}</span>}
            </span>
            <span className="num font-bold">
              {l.value}
              {l.apps != null && <span className="font-normal text-muted"> in {l.apps}</span>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function LeadersView({ season }) {
  const c = season.coverage;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        {LEADERS_WORDS[c.leaders]}
        {c.leadersNote && ` (${c.leadersNote}.)`}
      </p>
      {season.leaders && (
        <>
          <p className="text-sm text-muted">
            A player who changed club that season is shown with his latest club. “in 30” is matches played.
          </p>
          <div className="grid gap-6 md:grid-cols-2">
            <LeaderList title="Goals" list={season.leaders.goals} season={season} />
            <LeaderList title="Assists" list={season.leaders.assists} season={season} />
          </div>
        </>
      )}
    </div>
  );
}

/** The chosen season: its views, loaded one file at a time. */
function SeasonArea({ index, route, go }) {
  const picked = pickSeason(index, route.season);
  const state = useSource(`archiveSeason:${picked.year}`);
  const view = route.view;
  // A rival only means something on the results view.
  const viewHref = (/** @type {string} */ v) =>
    toHash({ ...route, season: picked.year, view: /** @type {any} */ (v), vs: v === "results" ? route.vs : null });
  return (
    <div className="space-y-4">
      {route.season && route.season !== picked.year && (
        <p role="status" className="rounded-md bg-field px-3 py-2 text-sm">
          {route.season} is not in the archive. Showing {picked.label}.
        </p>
      )}
      <nav aria-label="Archive views" className="flex flex-wrap gap-1 border-b border-line">
        {VIEWS.map(([key, label]) => (
          <a
            key={key}
            href={viewHref(key)}
            aria-current={view === key ? "page" : undefined}
            className={`inline-flex min-h-11 items-center border-b-2 px-3 font-semibold ${
              view === key ? "border-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {label}
          </a>
        ))}
      </nav>
      <Section
        id="archive-season-heading"
        title={`${picked.label}: ${VIEWS.find(([k]) => k === view)?.[1] ?? "Table"}`}
        state={state}
        empty="This season has no data."
      >
        {(season) => (
          <div className="space-y-4">
            <CoverageLine season={season} />
            {view === "table" && <TableView season={season} />}
            {view === "results" && <ResultsView season={season} route={route} go={go} />}
            {view === "clubs" && <ClubsView season={season} index={index} route={route} go={go} />}
            {view === "leaders" && <LeadersView season={season} />}
          </div>
        )}
      </Section>
    </div>
  );
}

/** #/archive: completed seasons from 2002-03, with each season's coverage and gaps in view. */
export default function ArchivePage({ route }) {
  const index = useSource("archive", { isEmpty: (d) => !d?.seasons?.length });
  useTitle(titleFor(route));
  /** Filters live in the address; changing one replaces the entry so Back leaves the page. */
  const go = (patch) => window.location.replace(toHash({ ...route, ...patch }));
  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Archive: past seasons</h1>
        <p className="mt-1 text-muted">
          Completed Premier League seasons from 2002-03: ESPN’s final table, every result, club figures and top scorers.
          An unofficial fan site; check anything that matters against the league’s own records.
        </p>
      </div>
      <Section
        id="archive-heading"
        title="Seasons"
        state={index}
        sourceLine
        empty="The archive has not been built on this site yet."
        hideTitle
      >
        {(data) => (
          <div className="space-y-4">
            <Field label="Season">
              <select
                className={control}
                value={pickSeason(data, route.season).year}
                onChange={(e) => go({ season: Number(e.target.value) })}
              >
                {data.seasons.map((s) => (
                  <option key={s.year} value={s.year}>
                    {s.label}
                    {s.flags > 0 || s.fromSchedules > 0 ? " (with notes)" : ""}
                  </option>
                ))}
              </select>
            </Field>
            <SeasonArea index={data} route={route} go={go} />
            <CoverageAll index={data} />
          </div>
        )}
      </Section>
    </div>
  );
}
