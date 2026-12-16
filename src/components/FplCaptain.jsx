import { useState } from "react";
import { CAPTAIN_SORTS, captainRows, SMALL_SAMPLE_MINUTES, sortCaptains } from "../lib/captain.js";
import { fromGameweek } from "../lib/fpl.js";
import { setArmband, squadPlayers } from "../lib/squad.js";
import { control, Field, FixtureChip, one, pct, PlayerName, PlayerPicker, useReported } from "./FplShared.jsx";
import { Stat } from "./Stat.jsx";
import { btn, btnAccent } from "./ui.jsx";

const MAX_EXTRA = 10;
const two = (v) => (v == null ? null : v.toFixed(2));
const COLUMNS = [
  ["Projected", "FPL’s projected points next gameweek", (r) => one(r.ep)],
  ["Form", "FPL’s average points per match, last 30 days", (r) => one(r.form)],
  ["Min %", "Share of the club’s league minutes", (r) => pct(r.share)],
  ["Goals", "Goals this season", (r) => r.goals],
  ["Assists", "Assists this season", (r) => r.assists],
  ["xG", "Expected goals this season", (r) => two(r.xg)],
  ["xA", "Expected assists this season", (r) => two(r.xa)],
];

/** #/fpl?view=captain: the XI's figures side by side; the armband changes only when a button is pressed. */
export function CaptainView({ fpl, squad, onChange }) {
  const [extra, setExtra] = useState([]);
  const [order, setOrder] = useState(null);
  const reported = useReported();
  const starters = squadPlayers(squad, fpl).flatMap((x) => (x.pick.start && x.player ? [x.player] : []));
  const inXi = new Set(starters.map((p) => p.id));
  const others = extra.flatMap((id) => (inXi.has(id) ? [] : fpl.players.filter((p) => p.id === id)));
  const rows = captainRows(fpl, [...starters, ...others], reported);
  const sort = order ?? (rows.some((r) => r.ep != null) ? "ep" : "form");
  const sorted = sortCaptains(rows, sort);
  const nameOf = (id) => squad.picks.find((p) => p.id === id)?.name ?? "none chosen";
  const gw = fromGameweek(fpl);
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-muted">
        Figures for Gameweek {gw}. No score is calculated and nothing is recommended: order by whichever figure you
        trust. Difficulty is FPL’s rating, 1 (easiest) to 5, not a prediction of the result.
      </p>
      {starters.length ? (
        <p>
          Captain: <strong>{nameOf(squad.captain)}</strong>. Vice-captain: <strong>{nameOf(squad.vice)}</strong>.
        </p>
      ) : (
        <p className="rounded-md bg-field px-3 py-3">
          Your planner squad has no starting XI yet, so add players below to compare them.
        </p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Order by">
          <select className={control} value={sort} onChange={(e) => setOrder(e.target.value)}>
            {Object.entries(CAPTAIN_SORTS).map(([k, s]) => (
              <option key={k} value={k}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        {extra.length < MAX_EXTRA && (
          <PlayerPicker
            label="Add a player to compare"
            players={fpl.players.filter((p) => !inXi.has(p.id) && !extra.includes(p.id))}
            onPick={(p) => setExtra((x) => [...x, p.id])}
          />
        )}
      </div>
      {sorted.length > 0 && (
        <div
          className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0"
          tabIndex={0}
          role="region"
          aria-label="Captain figures, scrolls sideways"
        >
          <table className="w-full border-collapse text-left">
            <caption className="sr-only">Captain candidates</caption>
            <thead>
              <tr className="border-b-2 border-ink align-bottom text-sm text-muted">
                <th scope="col" className="py-1 pr-2 font-semibold">
                  Player
                </th>
                <th scope="col" className="px-1 py-1 font-semibold">
                  GW{gw} fixture
                </th>
                {COLUMNS.map(([label, title]) => (
                  <th key={label} scope="col" className="num px-1 py-1 text-right font-semibold">
                    <abbr title={title}>{label}</abbr>
                  </th>
                ))}
                <th scope="col" className="px-1 py-1 font-semibold">
                  Data
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.player.id} className="border-b border-line align-top">
                  <th scope="row" className="min-w-44 py-1.5 pr-2 font-normal">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <PlayerName player={r.player} />
                      {inXi.has(r.player.id) ? (
                        <span className="flex gap-1">
                          {[
                            ["captain", "C", "captain"],
                            ["vice", "V", "vice-captain"],
                          ].map(([role, short, word]) => (
                            <button
                              key={role}
                              type="button"
                              className={`${squad[role] === r.player.id ? btnAccent : btn} min-w-11 justify-center`}
                              aria-pressed={squad[role] === r.player.id}
                              aria-label={`Make ${r.player.name} ${word}`}
                              onClick={() => onChange(setArmband(squad, role, r.player.id))}
                            >
                              {short}
                            </button>
                          ))}
                        </span>
                      ) : (
                        <button
                          type="button"
                          className={btn}
                          onClick={() => setExtra((x) => x.filter((id) => id !== r.player.id))}
                        >
                          Remove<span className="sr-only"> {r.player.name} from the comparison</span>
                        </button>
                      )}
                    </span>
                    {r.availability !== "available" && r.player.news && (
                      <span className="block text-sm font-semibold text-warn">{r.player.news}</span>
                    )}
                  </th>
                  <td className="min-w-24 px-1 py-1.5">
                    {r.next.length ? (
                      <span className="flex flex-wrap gap-1">
                        {r.next.map((f, i) => (
                          <FixtureChip key={i} f={f} />
                        ))}
                      </span>
                    ) : (
                      "Blank"
                    )}
                  </td>
                  {COLUMNS.map(([label, , get]) => (
                    <td key={label} className="num px-1 py-1.5 text-right">
                      <Stat value={get(r)} />
                    </td>
                  ))}
                  <td className="min-w-28 px-1 py-1.5 text-sm">
                    {r.coverage.have} of {r.coverage.of} figures
                    {r.small && <span className="block font-semibold text-warn">Small sample</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="max-w-3xl text-sm text-muted">
        Minutes share is minutes played divided by 90 × the club’s league matches. “Small sample” means under{" "}
        {SMALL_SAMPLE_MINUTES} minutes this season. The captain’s points are doubled in the game; a Triple Captain chip
        triples them (game rules, not part of FPL’s data).
      </p>
    </div>
  );
}
