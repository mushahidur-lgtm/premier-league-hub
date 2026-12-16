import { useState } from "react";
import { clubBySlug } from "../config/clubs.js";
import {
  chipKey,
  chipName,
  CHIPS_KEY,
  gameweekOutlook,
  parseChipState,
  planWarnings,
  savedChipState,
  squadWeek,
} from "../lib/chips.js";
import { fromGameweek } from "../lib/fpl.js";
import { useStoredJSON } from "../lib/storage.js";
import { control, Field } from "./FplShared.jsx";

const clubList = (slugs) => (slugs.length ? slugs.map((s) => clubBySlug(s)?.abbr ?? s).join(", ") : "None");
const names = (list) => (list.length ? list.join(", ") : "–");
const windowText = (c) => `${chipName(c.name)} (Gameweeks ${c.start}–${c.stop})`;

/** FPL lists the windows in no useful order: show the first half of the season first. */
const inOrder = (chips) =>
  [...chips].sort((a, b) => a.stop - b.stop || chipName(a.name).localeCompare(chipName(b.name)));

function Outlook({ fpl, squad, fixtures, plan }) {
  const from = fromGameweek(fpl);
  const open = inOrder(fpl.chips).filter((c) => c.stop >= from);
  const [picked, setPicked] = useState(null);
  const current = open.find((c) => chipKey(c) === picked) ?? open[0];
  if (!current) return <p className="rounded-md bg-field px-3 py-6">No chip window is still open.</p>;
  const start = Math.max(from, current.start);
  const weeks = Array.from({ length: current.stop - start + 1 }, (_, i) => start + i);
  const squadIn = squad.picks.length > 0;
  const unscheduled = fixtures.filter((f) => f.gameweek == null).length;
  return (
    <div className="space-y-3">
      <Field label="Compare the gameweeks in">
        <select className={`${control} max-w-md`} value={chipKey(current)} onChange={(e) => setPicked(e.target.value)}>
          {open.map((c) => (
            <option key={chipKey(c)} value={chipKey(c)}>
              {windowText(c)}
            </option>
          ))}
        </select>
      </Field>
      <div
        className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0"
        tabIndex={0}
        role="region"
        aria-label="Gameweek outlook, scrolls sideways"
      >
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">Gameweek outlook{squadIn ? " for your squad" : ""}</caption>
          <thead>
            <tr className="border-b-2 border-ink align-bottom text-muted">
              {[
                "Gameweek",
                "Clubs with no match",
                "Clubs with two",
                ...(squadIn
                  ? ["XI matches", "Bench matches", "Your players without", "Your players with two", "Difficulty"]
                  : []),
              ].map((h) => (
                <th key={h} scope="col" className="px-1 py-1 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((gw) => {
              const outlook = gameweekOutlook(fixtures, gw);
              const mine = squadIn ? squadWeek(squad, fpl, fixtures, gw) : null;
              const planned = fpl.chips.filter((c) => plan[chipKey(c)] === gw).map((c) => chipName(c.name));
              return (
                <tr key={gw} className="border-b border-line align-top">
                  <th scope="row" className="num px-1 py-1.5 whitespace-nowrap">
                    GW{gw}
                    {planned.length > 0 && <span className="block text-xs text-accent">{planned.join(", ")}</span>}
                  </th>
                  {!outlook ? (
                    <td colSpan={squadIn ? 7 : 2} className="px-1 py-1.5 text-muted">
                      No fixtures scheduled in the data
                    </td>
                  ) : (
                    <>
                      <td className="px-1 py-1.5">{clubList(outlook.blank)}</td>
                      <td className="px-1 py-1.5">{clubList(outlook.double)}</td>
                      {mine && (
                        <>
                          <td className="num px-1 py-1.5">{mine.xiMatches}</td>
                          <td className="num px-1 py-1.5">{mine.benchMatches}</td>
                          <td className="px-1 py-1.5">{names(mine.blank)}</td>
                          <td className="px-1 py-1.5">{names(mine.double)}</td>
                          <td className="num px-1 py-1.5">{mine.difficulty?.toFixed(1) ?? "–"}</td>
                        </>
                      )}
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="max-w-3xl text-sm text-muted">
        Fixtures as FPL has them now; matches move, and blank and double gameweeks often appear later.
        {unscheduled > 0 && ` ${unscheduled} postponed matches have no gameweek yet.`} Difficulty is the average of
        FPL’s ratings for your players’ matches, given for the next few gameweeks only.
        {!squadIn && " Build a squad in My squad to see how each gameweek affects it."}
      </p>
    </div>
  );
}

/** #/fpl?view=chips: FPL's chip windows, the visitor's own marks and plan, and the gameweeks side by side. */
export function ChipsView({ fpl, squad, fixtures, loading = false }) {
  const [stored, write] = useStoredJSON(CHIPS_KEY);
  const [kept, setKept] = useState(true);
  if (!fpl.chips)
    return (
      <p className="rounded-md bg-field px-3 py-6">
        FPL’s chip list isn’t in the latest data, so chip windows can’t be shown.
      </p>
    );
  const state = parseChipState(stored, fpl);
  const save = (next) => setKept(write(savedChipState(next, fpl)));
  const from = fromGameweek(fpl);
  const warnings = planWarnings(state, fpl);
  return (
    <div className="space-y-5">
      <p className="max-w-3xl text-muted">
        The windows come from FPL. Which chips you have used isn’t public, so the ticks and plans here are yours, saved
        in this browser only.
      </p>
      {!kept && (
        <p role="alert" className="rounded-md bg-field px-3 py-2">
          This browser couldn’t save your plan, so it lasts only until you leave.
        </p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2" aria-label="Chip windows">
        {inOrder(fpl.chips).map((c) => {
          const key = chipKey(c);
          const first = Math.max(from, c.start);
          const planned = state.plan[key];
          const options = Array.from({ length: Math.max(0, c.stop - first + 1) }, (_, i) => first + i);
          if (planned != null && !options.includes(planned)) options.unshift(planned);
          return (
            <li key={key} className="space-y-2 rounded-lg border border-line bg-surface p-3">
              <p className="font-display text-xl font-semibold">{chipName(c.name)}</p>
              <p className="text-sm text-muted">
                Gameweeks {c.start}–{c.stop} (FPL){c.number > 1 ? `, ${c.number} to play` : ""}
                {c.stop < from ? ". This window has closed." : ""}
              </p>
              <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  className="size-5"
                  aria-label={`I have used ${windowText(c)}`}
                  checked={state.used[key] === true}
                  onChange={(e) => {
                    const used = { ...state.used };
                    if (e.target.checked) used[key] = true;
                    else delete used[key];
                    save({ ...state, used });
                  }}
                />
                I have used it
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold">
                <span aria-hidden="true">Plan it for</span>
                <select
                  className={control}
                  aria-label={`Plan ${windowText(c)}`}
                  value={planned ?? ""}
                  onChange={(e) => {
                    const plan = { ...state.plan };
                    if (e.target.value) plan[key] = Number(e.target.value);
                    else delete plan[key];
                    save({ ...state, plan });
                  }}
                >
                  <option value="">Not planned</option>
                  {options.map((gw) => (
                    <option key={gw} value={gw}>
                      Gameweek {gw}
                    </option>
                  ))}
                </select>
              </label>
            </li>
          );
        })}
      </ul>
      {warnings.length > 0 && (
        <ul aria-label="Problems with this plan" className="list-disc rounded-md bg-field py-2 pr-3 pl-8">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {fixtures ? (
        <Outlook fpl={fpl} squad={squad} fixtures={fixtures} plan={state.plan} />
      ) : (
        <p className="rounded-md bg-field px-3 py-6" role="status">
          {loading
            ? "Loading the fixture list…"
            : "The league fixture list isn’t available, so blank and double gameweeks can’t be shown."}
        </p>
      )}
    </div>
  );
}
