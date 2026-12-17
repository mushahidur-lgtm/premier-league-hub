import { cloneElement, useId, useMemo, useState } from "react";
import { CLUBS, clubBySlug } from "../config/clubs.js";
import { useSource } from "../lib/data.js";
import { fmtPrice, minutesShare } from "../lib/fpl.js";
import { reportFor } from "../lib/injuries.js";
import {
  applyMinimum,
  archiveGoals,
  compareGroup,
  GROUPS,
  MIN_ATTEMPTS,
  MIN_MINUTES,
  seasonLabel,
  seasonOptions,
  summaryNotes,
  yearOf,
} from "../lib/compare.js";
import { compareRows, seasonStats } from "../lib/player.js";
import { recentTotals, trendKeys } from "../lib/profile.js";
import { COMPARE_MODES, toHash } from "../lib/route.js";
import { search } from "../lib/search.js";
import { titleFor } from "../lib/titles.js";
import { Stat } from "./Stat.jsx";
import { ReportNote } from "./blocks.jsx";
import { btn, Crest, FreshnessLine, ResultChip, useStories, useTitle } from "./ui.jsx";
import { useAllPlayers } from "./useAllPlayers.js";

/** Go to the comparison with these two players, keeping group and season (replaces the entry, so Back leaves the tool). */
const go = (a, b, mode = "summary", season = null) =>
  window.location.replace(toHash({ name: "compare", a, b, mode, season }));

/** Search box over every squad; picking a player selects them for this side. */
function Picker({ label, players, onPick, group = null }) {
  const id = useId();
  const [q, setQ] = useState("");
  const hits = useMemo(() => {
    if (!q) return [];
    const found = search(q, { clubs: CLUBS, players }, { limit: 24 }).players;
    // Same position as the other player first (a stable sort keeps search order within each).
    return [...found].sort((a, b) => Number(b.player.group === group) - Number(a.player.group === group)).slice(0, 8);
  }, [q, players, group]);
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-semibold">
        {label}
      </label>
      <input
        id={id}
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Type a player's name"
        aria-describedby={group ? `${id}-hint` : undefined}
        autoComplete="off"
        className="min-h-11 w-full rounded-md border border-line bg-surface px-3"
      />
      {group && (
        <p id={`${id}-hint`} className="mt-1 text-sm text-muted">
          {group} are listed first.
        </p>
      )}
      {hits.length > 0 && (
        <ul className="mt-1 divide-y divide-line rounded-md border border-line bg-surface">
          {hits.map(({ player, clubSlug }) => {
            const club = clubBySlug(clubSlug);
            return (
              <li key={`${clubSlug}-${player.id}`}>
                <button
                  type="button"
                  onClick={() => onPick(player.id)}
                  className="flex min-h-11 w-full items-center gap-2 px-3 text-left hover:bg-field"
                >
                  <Crest espnId={club?.espnId} size={20} />
                  <span className="font-semibold">{player.name}</span>
                  <span className="text-sm text-muted">
                    {club?.shortName} · {player.position || "Squad"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {q.length >= 2 && hits.length === 0 && <p className="mt-1 text-sm text-muted">No player matches “{q}”.</p>}
    </div>
  );
}

function Chosen({ entry, onClear }) {
  const club = clubBySlug(entry.clubSlug);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Crest espnId={club?.espnId} size={36} />
      <div className="min-w-0 flex-1">
        <a
          href={toHash({ name: "player", playerId: entry.player.id })}
          className="inline-flex min-h-11 items-center font-display text-2xl font-semibold underline-offset-2 hover:underline"
        >
          {entry.player.name}
        </a>
        <p className="text-sm text-muted">
          {club?.shortName} · {entry.player.position || "Squad"}
        </p>
      </div>
      <button type="button" className={btn} onClick={onClear}>
        Change
      </button>
    </div>
  );
}

/** The same facts for both players, side by side: availability, the last five matches and Fantasy value. */
function Side({ entry, fpl }) {
  const { player } = entry;
  const club = clubBySlug(entry.clubSlug);
  const gamelog = useSource(`gamelog:${player.id}`);
  const news = useSource("news");
  const stories = useStories(news.data);
  const roster = useSource(`roster:${club.espnId}`);
  const report = roster.data ? reportFor(stories, roster.data.players, player.id) : null;
  const keeper = player.group === "Goalkeepers";
  const keys = trendKeys(keeper);
  const recent = gamelog.data
    ? recentTotals(
        gamelog.data.games,
        keys.map(([k]) => k),
      )
    : null;
  const record = fpl.data?.players.find((p) => p.espn === player.id) ?? null;
  const share = record ? minutesShare(record, fpl.data.clubs[record.club]) : null;
  const availability = player.availability;
  const figures = record
    ? [
        ["Price", fmtPrice(record.price)],
        ["Total points", record.points],
        [
          "Points per £1m",
          record.points != null && record.price ? (record.points / (record.price / 10)).toFixed(1) : null,
        ],
        ["Form", record.form?.toFixed(1) ?? null],
        ["Share of minutes", share == null ? null : `${Math.round(share * 100)}%`],
      ]
    : [];
  const list = (rows) => (
    <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-sm text-muted">{k}</dt>
          <dd className="num text-right font-semibold">
            <Stat value={v} />
          </dd>
        </div>
      ))}
    </dl>
  );
  return (
    <div className="min-w-0 space-y-3 rounded-lg border border-line bg-surface p-3">
      <h3 className="font-display text-xl font-semibold">{player.name}</h3>
      <div>
        <h4 className="font-semibold">Availability</h4>
        <p className="text-sm">
          {availability && availability.key !== "clear" && availability.key !== "unknown"
            ? `ESPN: ${availability.label}`
            : availability?.key === "unknown"
              ? "ESPN’s record is unreadable."
              : "ESPN lists no injury or suspension."}
        </p>
        {report && <ReportNote report={report} now={Date.now()} />}
      </div>
      <div>
        <h4 className="font-semibold">Recent league matches</h4>
        {!recent ? (
          <p className="text-sm text-muted">{gamelog.status === "error" ? "Match log unavailable." : "Loading…"}</p>
        ) : recent.played ? (
          <>
            <p className="my-1 flex gap-1">
              {recent.results.map((r, i) => (
                <ResultChip key={i} result={r} />
              ))}
            </p>
            <p className="text-sm text-muted">Totals over the last {recent.played}:</p>
            {list(keys.map(([k, label]) => [label, recent.totals[k]]))}
          </>
        ) : (
          <p className="text-sm text-muted">No league appearances recorded.</p>
        )}
      </div>
      <div>
        <h4 className="font-semibold">Fantasy (FPL)</h4>
        {record ? (
          list(figures)
        ) : (
          <p className="text-sm text-muted">
            {fpl.data ? "No FPL record matched with confidence." : "FPL figures unavailable."}
          </p>
        )}
      </div>
    </div>
  );
}

function Context({ entries }) {
  const fpl = useSource("fpl");
  return (
    <section aria-labelledby="context-heading">
      <h2 id="context-heading" className="mb-3 font-display text-2xl font-semibold">
        Form, availability and Fantasy value
      </h2>
      <div className="grid grid-cols-2 gap-3">
        {entries.map((entry) => (
          <Side key={entry.player.id} entry={entry} fpl={fpl} />
        ))}
      </div>
      <FreshnessLine
        label="Matches and availability: ESPN. Fantasy figures: Fantasy Premier League, via this site's pipeline"
        at={fpl.asOf}
      />
    </section>
  );
}

/** The side-by-side table; bars start at zero and share each row's larger value as full width. */
function FigureTable({ rows, a, b, caption }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className="w-full table-fixed border-collapse text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b-2 border-ink text-sm text-muted">
            <th scope="col" className="w-2/5 py-2 pr-2 font-semibold">
              Statistic
            </th>
            <th scope="col" className="py-2 px-2 text-right font-semibold">
              {a}
            </th>
            <th scope="col" className="py-2 pl-2 text-right font-semibold">
              {b}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-b border-line">
              <th scope="row" className="py-1.5 pr-2 font-normal">
                {r.label}
                {r.source === "FPL" && <sup className="text-muted"> FPL</sup>}
                {r.source === "derived" && <sup className="text-muted">*</sup>}
              </th>
              {["a", "b"].map((s) => {
                const scale = Math.max(r.a ?? 0, r.b ?? 0);
                return (
                  <td key={s} className={`num py-1.5 text-right text-xl ${s === "a" ? "px-2" : "pl-2"}`}>
                    <span className={r.better === s ? "font-bold" : "text-muted"}>
                      <Stat value={r[s]} />
                    </span>
                    {r.better === s && <span className="sr-only"> (better)</span>}
                    {/* Both bars start at zero and share the row's larger value as full width. */}
                    {r.a != null && r.b != null && (
                      <span aria-hidden="true" className="mt-0.5 flex h-1.5 justify-end rounded-sm bg-field">
                        <span
                          className={`rounded-sm ${s === "a" ? "bg-ink" : "bg-accent"}`}
                          style={{ width: scale > 0 ? `${(r[s] / scale) * 100}%` : 0 }}
                        />
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const control = "min-h-11 rounded-md border border-line bg-surface px-2";

/** A labelled control: the label names the control by id, so its accessible name is exactly the label. */
function Field({ label, children }) {
  const id = useId();
  return (
    <div className="flex max-w-xs flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {cloneElement(children, { id })}
    </div>
  );
}

/** Metric group (links, so each is an address) and season (a select). */
function Controls({ a, b, mode, season, options, currentYear }) {
  const href = (patch) => toHash({ name: "compare", a, b, mode, season, ...patch });
  const year = season ?? currentYear;
  return (
    <div className="space-y-3">
      <nav aria-label="Comparison group" className="flex flex-wrap gap-x-1 border-b border-line">
        {COMPARE_MODES.map((m) => (
          <a
            key={m}
            href={href({ mode: m })}
            aria-current={m === mode ? "page" : undefined}
            className={`inline-flex min-h-11 items-center border-b-2 px-3 font-semibold ${
              m === mode ? "border-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {GROUPS[m].label}
          </a>
        ))}
      </nav>
      <p className="text-sm text-muted">{GROUPS[mode].intro}</p>
      <Field label="Season">
        <select
          className={control}
          value={year ?? ""}
          onChange={(e) => {
            const y = Number(e.target.value);
            window.location.hash = href({ season: y === currentYear ? null : y });
          }}
        >
          {options.map((o) => (
            <option key={o.year} value={o.year}>
              {o.label}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}

/** One group and season from ESPN's athlete-season statistics, the same provider for both players. */
function GroupSection({ pa, pb, mode, year, label, archive }) {
  const sa = useSource(`athleteSeason:${pa.player.id}:${year}`);
  const sb = useSource(`athleteSeason:${pb.player.id}:${year}`);
  const archived = archive?.seasons.some((s) => s.year === year);
  const arch = useSource(archived ? `archiveSeason:${year}` : null);
  const group = GROUPS[mode];
  const loading = [sa, sb].some((x) => x.status === "loading" && x.data == null);
  const failed = [
    [pa, sa],
    [pb, sb],
  ].filter(([, x]) => x.status === "error" && x.data == null);
  const result =
    !loading && !failed.length
      ? compareGroup(
          mode,
          { name: pa.player.name, figures: sa.data, position: pa.player.group },
          { name: pb.player.name, figures: sb.data, position: pb.player.group },
          label,
        )
      : null;
  const goals = archiveGoals(arch.data, pa.player.id, sa.data?.goals);
  const goalsB = archiveGoals(arch.data, pb.player.id, sb.data?.goals);
  const top = goals?.top ?? goalsB?.top ?? null;
  const entryNote = (name, g, figures) => {
    if (!g) return null;
    if (!g.entry) return `${name} is not in the archive’s list of top scorers for ${label}.`;
    const head = `${name} is in the archive’s list of top scorers with ${g.entry.value} goals (rank ${g.entry.rank})`;
    if (g.entry.agrees === false)
      return `${head}, but the season figures above give ${figures?.goals}. ESPN’s two sources differ; both are shown as given.`;
    return g.entry.agrees ? `${head}, matching the figures above.` : `${head}.`;
  };
  return (
    <section aria-labelledby="compare-heading">
      <h2 id="compare-heading" className="mb-1 font-display text-2xl font-semibold">
        {group.label}, {label}
      </h2>
      {loading && (
        <p role="status" className="text-sm text-muted">
          Loading ESPN’s {label} figures…
        </p>
      )}
      {failed.map(([p, x]) => (
        <p key={p.player.id} className="mb-2 text-warn">
          ESPN’s {label} figures for {p.player.name} couldn’t load ({x.error}).
        </p>
      ))}
      {result && (
        <>
          {result.notes.map((n, i) => (
            <p key={i} className={`mb-2 ${n.kind === "warn" ? "font-semibold text-warn" : "text-sm text-muted"}`}>
              {n.text}
            </p>
          ))}
          {result.anyData ? (
            <FigureTable
              rows={result.rows}
              a={pa.player.name}
              b={pb.player.name}
              caption={`${pa.player.name} and ${pb.player.name}, ${group.label.toLowerCase()} figures for ${label}; the better figure is in bold`}
            />
          ) : (
            <p className="text-muted">No figures to compare for this group and season.</p>
          )}
          <p className="mt-3 text-sm text-muted">
            Bold marks the better figure (lower is better for goals conceded, fouls and cards). “–” means ESPN doesn’t
            provide the figure or didn’t track it; it is not a zero. *Derived from ESPN’s totals: per-90 rates need{" "}
            {MIN_MINUTES} minutes played and percentages need {MIN_ATTEMPTS} attempts. Source: ESPN season statistics
            (Premier League, regular season), minutes included.
          </p>
        </>
      )}
      {arch.data && top && (
        <div className="mt-3 space-y-1 rounded-md border border-line bg-surface p-3 text-sm">
          <h3 className="font-semibold">Archive cross-check</h3>
          <p>
            Top scorer in {label} in this site’s archive (ESPN’s leaders list): {top.name}, {top.value} goals.
          </p>
          {[
            [pa.player.name, goals, sa.data],
            [pb.player.name, goalsB, sb.data],
          ].map(([name, g, figures]) => {
            const text = entryNote(name, g, figures);
            return text ? <p key={name}>{text}</p> : null;
          })}
        </div>
      )}
      <FreshnessLine label={`Season figures: ESPN, ${label}`} at={sa.asOf ?? sb.asOf} />
    </section>
  );
}

export default function ComparePage({ a, b, mode = "summary", season = null }) {
  const { players, loaded, failed } = useAllPlayers();
  const league = useSource("league");
  const find = (id) => (id ? (players.find((x) => x.player.id === id) ?? null) : null);
  const pa = find(a);
  const pb = find(b);
  const allLoaded = loaded + failed >= CLUBS.length;
  const both = !!(pa && pb);
  const archive = useSource(both ? "archive" : null, { isEmpty: (d) => !d?.seasons?.length }).data;
  const currentYear = yearOf(pa?.player.season) ?? yearOf(pb?.player.season);
  const year = season ?? currentYear;
  const options = seasonOptions(currentYear, archive?.seasons ?? []);
  const label = options.find((o) => o.year === year)?.label ?? (year ? seasonLabel(year) : "");
  // The default view (this season, summary) keeps the squad figures and FPL minutes; anything else is ESPN's season statistics.
  const current = mode === "summary" && (season == null || season === currentYear);
  useTitle(
    titleFor({ name: "compare", a, b }, { compareNames: pa && pb ? [pa.player.name, pb.player.name] : undefined }),
  );

  const minutes = league.data?.minutes ?? null;
  // The same 450-minute rule for per-90 rates as the other groups (seasonStats itself keeps its 90, for profiles).
  const rows =
    pa && pb
      ? compareRows(
          applyMinimum(seasonStats(pa.player, minutes?.[pa.player.id])),
          applyMinimum(seasonStats(pb.player, minutes?.[pb.player.id])),
        )
      : [];
  const notes =
    pa && pb
      ? summaryNotes(
          { name: pa.player.name, position: pa.player.group, minutes: minutes?.[pa.player.id]?.minutes ?? null },
          { name: pb.player.name, position: pb.player.group, minutes: minutes?.[pb.player.id]?.minutes ?? null },
        )
      : [];
  const seasonA = pa?.player.season ?? null;
  const seasonB = pb?.player.season ?? null;
  const sameSeason = seasonA && seasonA === seasonB;

  const side = (entry, id, label, onPick, onClear, other) =>
    entry ? (
      <Chosen entry={entry} onClear={onClear} />
    ) : id && allLoaded ? (
      <div>
        <p className="mb-2 text-warn">No player with id {id} in the current Premier League squads.</p>
        <Picker label={label} players={players} onPick={onPick} group={other?.player.group} />
      </div>
    ) : (
      <Picker label={label} players={players} onPick={onPick} group={other?.player.group} />
    );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="page-title">Compare players</h1>
        <p className="mt-1 text-muted">
          Two Premier League players, league figures side by side: a summary of this season, or attack, passing,
          defending and goalkeeping for this or an earlier season. Each view uses one source for both players: ESPN.
        </p>
      </div>

      {!allLoaded && (
        <p role="status" className="text-sm text-muted">
          Loading squads ({loaded} of {CLUBS.length})…
        </p>
      )}
      {failed > 0 && (
        <p className="text-sm text-warn">
          {failed} {failed === 1 ? "squad" : "squads"} couldn’t load; their players can’t be picked right now.
        </p>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {side(
          pa,
          a,
          "First player",
          (id) => go(id, b, mode, season),
          () => go(null, b, mode, season),
          pb,
        )}
        {side(
          pb,
          b,
          "Second player",
          (id) => go(a, id, mode, season),
          () => go(a, null, mode, season),
          pa,
        )}
      </div>

      {both && <Controls a={a} b={b} mode={mode} season={season} options={options} currentYear={currentYear} />}

      {both && !current && year != null && (
        <GroupSection
          key={`${mode}-${year}-${a}-${b}`}
          pa={pa}
          pb={pb}
          mode={mode}
          year={year}
          label={label}
          archive={archive}
        />
      )}

      {both && current && (
        <section aria-labelledby="compare-heading">
          <h2 id="compare-heading" className="mb-1 font-display text-2xl font-semibold">
            {sameSeason ? seasonA : "Season figures"}
          </h2>
          {!sameSeason && (
            <p className="mb-2 font-semibold text-warn">
              ESPN labels these two squads’ seasons differently ({seasonA ?? "none"} and {seasonB ?? "none"}), so the
              figures may not cover the same season.
            </p>
          )}
          {notes.map((n, i) => (
            <p key={i} className={`mb-2 ${n.kind === "warn" ? "font-semibold text-warn" : "text-sm text-muted"}`}>
              {n.text}
            </p>
          ))}
          <FigureTable
            rows={rows}
            a={pa.player.name}
            b={pb.player.name}
            caption={`${pa.player.name} and ${pb.player.name}, season figures; the better figure is in bold`}
          />
          <p className="mt-3 text-sm text-muted">
            Bold marks the better figure (lower is better for fouls committed, offsides, cards and goals conceded). “–”
            means the source doesn’t provide that figure; it is not a zero. *Per 90 minutes uses FPL minutes and is
            shown from {MIN_MINUTES} minutes played. Source: ESPN squad statistics.
          </p>
          <FreshnessLine
            label="Minutes: Fantasy Premier League, via this site's pipeline"
            at={league.data?.minutesAt}
          />
        </section>
      )}

      {both && current && <Context entries={[pa, pb]} />}
    </div>
  );
}
