import { useState } from "react";
import { clubBySlug } from "../config/clubs.js";
import { fmtPrice, fromGameweek, rows } from "../lib/fpl.js";
import {
  availabilityConcerns,
  bestByPosition,
  bestValue,
  clubRuns,
  improvingForm,
  mostMinutes,
} from "../lib/insights.js";
import { toHash } from "../lib/route.js";
import { control, FDR_STYLE, Field, FixtureChip, one, pct, PlayerName, useReported } from "./FplShared.jsx";
import { Crest } from "./ui.jsx";

/** #/fpl?view=fixtures: every club's next five gameweeks with FPL's difficulty. */
export function FixturesView({ fpl }) {
  const [order, setOrder] = useState("difficulty");
  const from = fromGameweek(fpl);
  const runs = clubRuns(fpl, 5);
  const list =
    order === "club" ? [...runs].sort((a, b) => clubBySlug(a.slug).name.localeCompare(clubBySlug(b.slug).name)) : runs;
  const weeks = Array.from({ length: 5 }, (_, i) => from + i);
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-muted">
        FPL rates each fixture from 1 (easiest) to 5 (hardest); the number is always shown. H is at home, A away.
        “Blank” means no match that gameweek; two fixtures in one cell is a double gameweek.
      </p>
      <ul aria-label="Difficulty scale" className="flex flex-wrap gap-2 text-sm">
        {[
          [1, "very easy"],
          [2, "easy"],
          [3, "middling"],
          [4, "hard"],
          [5, "very hard"],
        ].map(([n, word]) => (
          <li key={n} className="flex items-center gap-1">
            <DifficultyKey level={n} /> {word}
          </li>
        ))}
      </ul>
      <Field label="Order clubs by">
        <select className={`${control} w-56`} value={order} onChange={(e) => setOrder(e.target.value)}>
          <option value="difficulty">Easiest run first</option>
          <option value="club">Club name</option>
        </select>
      </Field>
      <div
        className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0"
        tabIndex={0}
        role="region"
        aria-label="Fixture difficulty table"
      >
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">
            Fixture difficulty by club, Gameweeks {weeks[0]} to {weeks[4]}
          </caption>
          <thead>
            <tr className="border-b-2 border-ink text-sm text-muted">
              <th scope="col" className="sticky left-0 bg-chalk py-2 pr-2 font-semibold">
                Club
              </th>
              {weeks.map((gw) => (
                <th key={gw} scope="col" className="num px-1 py-2 text-base font-semibold">
                  GW{gw}
                </th>
              ))}
              <th scope="col" className="num py-2 pl-1 text-right font-semibold">
                Average
              </th>
            </tr>
          </thead>
          <tbody>
            {list.map(({ slug, run }) => {
              const club = clubBySlug(slug);
              return (
                <tr key={slug} className="border-b border-line">
                  <th scope="row" className="sticky left-0 bg-chalk py-1 pr-2 font-semibold">
                    <a
                      href={toHash({ name: "club", slug })}
                      className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap"
                    >
                      <Crest espnId={club.espnId} size={20} />
                      <span className="sm:hidden">{club.abbr}</span>
                      <span className="hidden sm:inline">{club.shortName}</span>
                    </a>
                  </th>
                  {run.weeks.map((w) => (
                    <td key={w.gw} className="px-1 py-1">
                      <span className="flex flex-col items-start gap-1">
                        {w.fixtures.length ? (
                          w.fixtures.map((f, i) => <FixtureChip key={i} f={f} />)
                        ) : (
                          <span className="rounded-sm border border-dashed border-line px-1 text-xs leading-5 text-muted">
                            Blank
                          </span>
                        )}
                        {w.fixtures.length > 1 && <span className="text-xs font-semibold">Double</span>}
                      </span>
                    </td>
                  ))}
                  <td className="num py-1 pl-1 text-right text-lg font-bold">{one(run.difficulty) ?? "–"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DifficultyKey({ level }) {
  return (
    <span
      className={`num inline-flex min-w-5 justify-center rounded-sm px-1 text-xs leading-5 font-semibold ${FDR_STYLE[level]}`}
    >
      {level}
    </span>
  );
}

function Ranking({ id, title, explain, list, figure, empty = "No player qualifies yet." }) {
  return (
    <section aria-labelledby={id} className="min-w-0">
      <h2 id={id} className="font-display text-2xl font-semibold">
        {title}
      </h2>
      <p className="mb-2 text-sm text-muted">{explain}</p>
      {list.length ? (
        <ol className="divide-y divide-line border-t-2 border-ink">
          {list.map(({ row, value }) => (
            <li key={row.player.id} className="flex items-center justify-between gap-3 py-1">
              <PlayerName player={row.player} />
              <span className="num shrink-0 text-lg font-bold">{figure(value, row)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="rounded-md bg-field px-3 py-4 text-muted">{empty}</p>
      )}
    </section>
  );
}

/** #/fpl?view=insights: rankings of FPL's own figures, each with how it is worked out. */
export function InsightsView({ fpl, route }) {
  const reported = useReported();
  const all = rows(fpl, fpl.players, 5, reported);
  const easy = clubRuns(fpl, 5).slice(0, 5);
  return (
    <div className="space-y-6">
      <p className="max-w-3xl rounded-md bg-field px-3 py-3">
        These are statistics about what has happened and what is scheduled. None of them predicts points.
      </p>
      <div className="grid gap-8 md:grid-cols-2">
        {bestByPosition(all).map(({ pos, players }) => (
          <Ranking
            key={pos}
            id={`best-${pos}`}
            title={`Best ${{ GKP: "goalkeepers", DEF: "defenders", MID: "midfielders", FWD: "forwards" }[pos]}`}
            explain="Most FPL points this season."
            list={players}
            figure={(v) => `${v} pts`}
          />
        ))}
        <Ranking
          id="best-value"
          title="Best value"
          explain="Points per £1m of today’s price, among players with at least half of their club’s minutes."
          list={bestValue(all)}
          figure={(v, r) => `${v.toFixed(1)} per £1m (${fmtPrice(r.player.price)})`}
        />
        <Ranking
          id="improving"
          title="Improving form"
          explain="FPL’s form (points per match, last 30 days) above the player’s season average, by how much."
          list={improvingForm(all)}
          figure={(v, r) => `+${v.toFixed(1)} (${one(r.player.form)})`}
        />
        <Ranking
          id="minutes"
          title="Consistent minutes"
          explain="Share of the club’s league minutes played this season."
          list={mostMinutes(all)}
          figure={(v, r) => `${pct(v)} (${r.player.points ?? "–"} pts)`}
        />
        <Ranking
          id="concerns"
          title="Availability concerns"
          explain="The most widely owned players FPL flags, or recent news reports, as injured, doubtful or suspended."
          list={availabilityConcerns(all)}
          figure={(v) => `${v.toFixed(1)}% own`}
          empty="No flagged players."
        />
        <section aria-labelledby="easy-heading" className="min-w-0">
          <h2 id="easy-heading" className="font-display text-2xl font-semibold">
            Favourable fixtures
          </h2>
          <p className="mb-2 text-sm text-muted">Lowest average FPL difficulty over the next five gameweeks.</p>
          <ol className="divide-y divide-line border-t-2 border-ink">
            {easy.map(({ slug, run }) => (
              <li key={slug} className="py-2">
                <p className="flex items-center justify-between gap-2">
                  <a href={toHash({ ...route, view: "players", club: slug })} className="font-semibold underline">
                    {clubBySlug(slug).shortName} players
                  </a>
                  <span className="num text-lg font-bold">{one(run.difficulty) ?? "–"}</span>
                </p>
                <p className="mt-1 flex flex-wrap gap-1">
                  {run.weeks.flatMap((w) => w.fixtures.map((f, i) => <FixtureChip key={`${w.gw}-${i}`} f={f} />))}
                </p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
