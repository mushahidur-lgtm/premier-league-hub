import { useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Plus, Trash2 } from "lucide-react";
import { clubBySlug } from "../config/clubs.js";
import { fmtPrice, fromGameweek, POSITION_NAMES, POSITIONS } from "../lib/fpl.js";
import { toHash } from "../lib/route.js";
import {
  evaluateScenario,
  MAX_MOVES,
  MAX_SCENARIOS,
  maxFree,
  newScenario,
  parseScenarios,
  savedScenarios,
  SCENARIO_KEY,
} from "../lib/scenarios.js";
import { clubCounts, formationOf, squadMoney, squadRules } from "../lib/squad.js";
import { useStoredJSON } from "../lib/storage.js";
import { control, Field, PlayerPicker } from "./FplShared.jsx";
import { btn, btnAccent } from "./ui.jsx";

const bank = (v) => (v < 0 ? `-${fmtPrice(-v)}` : fmtPrice(v));
const signed = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "0");
const hitText = (hit) => (hit.points == null ? "Not worked out" : hit.points ? `−${hit.points}` : "0");
const rulesText = (result, moves) =>
  !moves ? "No transfers yet" : result.valid ? "Passes FPL’s squad rules" : "Doesn’t pass FPL’s squad rules";

function hitReason(result, prefs) {
  const { hit, transfers } = result;
  if (hit.reason === "free") return "Enter your free transfers above to see the points hit.";
  if (hit.reason === "rules") return "FPL’s transfer rules aren’t in this data, so the hit can’t be worked out.";
  if (hit.reason === "chip")
    return "Assumed: no points hit with a Wildcard or Free Hit. FPL’s data names these transfer chips but states no cost.";
  return `${transfers} ${transfers === 1 ? "transfer" : "transfers"}, ${prefs.free} free: ${hit.extra} extra × ${prefs.hit} points (assumed).`;
}

function Figures({ list }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {list.map(([k, v]) => (
        <div key={k} className="flex min-w-0 flex-col">
          <dt className="text-sm text-muted">{k}</dt>
          <dd className="num text-xl leading-tight font-bold break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One transfer: who goes, and who comes in (searched among players of the same position). */
function Move({ fpl, squad, info, onSet, onRemove }) {
  const { pick, inPlayer, sells } = info;
  const name = pick?.name ?? "A player no longer in your squad";
  const held = new Set(squad.picks.map((p) => p.id));
  return (
    <li className="space-y-2 rounded-lg border border-line bg-surface p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>
          <span className="text-sm text-muted">Out </span>
          <strong>{name}</strong>
          {sells != null && <span className="num"> sells for {fmtPrice(sells)}</span>}
        </p>
        <button type="button" className={btn} onClick={onRemove}>
          <Trash2 aria-hidden="true" className="size-4" /> Remove<span className="sr-only"> the {name} transfer</span>
        </button>
      </div>
      {inPlayer ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p>
            <span className="text-sm text-muted">In </span>
            <strong>{inPlayer.name}</strong>
            <span className="num">
              {" "}
              {clubBySlug(inPlayer.club)?.abbr} · costs {fmtPrice(inPlayer.price)}
            </span>
          </p>
          <button type="button" className={btn} onClick={() => onSet(null)}>
            Change<span className="sr-only"> the replacement for {name}</span>
          </button>
        </div>
      ) : (
        pick && (
          <PlayerPicker
            label={`Replacement for ${name}`}
            players={fpl.players.filter((p) => p.pos === pick.pos && !held.has(p.id))}
            onPick={(p) => onSet(p.id)}
          />
        )
      )}
    </li>
  );
}

/** The squad as it would be, and what would change. */
function After({ fpl, squad, result }) {
  const rules = squadRules(fpl);
  const before = clubCounts(squad, fpl);
  const after = clubCounts(result.squad, fpl);
  const clubs = [...new Set([...before.keys(), ...after.keys()])].filter(
    (c) => (before.get(c) ?? 0) !== (after.get(c) ?? 0) || (after.get(c) ?? 0) >= rules.perClub,
  );
  const held = new Set(squad.picks.map((p) => p.id));
  return (
    <details className="rounded-lg border border-line p-3">
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">Squad and clubs after these transfers</summary>
      <div className="grid gap-4 sm:grid-cols-2">
        {POSITIONS.map((pos) => (
          <div key={pos}>
            <h4 className="font-semibold">{POSITION_NAMES[pos]}s</h4>
            <ul>
              {result.squad.picks
                .filter((p) => p.pos === pos)
                .map((p) => (
                  <li key={p.id}>
                    {p.name}
                    {!p.start && <span className="text-sm text-muted"> (bench)</span>}
                    {!held.has(p.id) && <strong className="text-sm"> new</strong>}
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
      {clubs.length > 0 && (
        <p className="mt-3 text-sm">
          Players per club (limit {rules.perClub}):{" "}
          {clubs.map((c) => `${clubBySlug(c)?.shortName ?? c} ${before.get(c) ?? 0} → ${after.get(c) ?? 0}`).join(", ")}
        </p>
      )}
    </details>
  );
}

function Scenario({ fpl, squad, scenario, result, prefs, change, onApply }) {
  // null: not asked yet; true: asking; false: cancelled, so focus goes back to the button that asked.
  const [asking, setAsking] = useState(null);
  const [applied, setApplied] = useState(0);
  const heading = useRef(null);
  useEffect(() => {
    if (applied) heading.current?.focus();
  }, [applied]);
  const selling = new Set(scenario.moves.map((m) => m.out));
  const setMoves = (moves) => {
    setAsking(null);
    setApplied(0);
    change({ ...scenario, moves });
  };
  const money = squadMoney(squad, fpl);
  const afterMoney = squadMoney(result.squad, fpl);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Scenario name">
          <input
            type="text"
            maxLength={30}
            className={control}
            value={scenario.name}
            onChange={(e) => change({ ...scenario, name: e.target.value })}
          />
        </Field>
        <Field label="Chip you would play">
          <select
            className={control}
            value={scenario.chip ?? ""}
            onChange={(e) => change({ ...scenario, chip: e.target.value || null })}
          >
            <option value="">No transfer chip</option>
            <option value="wildcard">Wildcard</option>
            <option value="freehit">Free Hit</option>
          </select>
        </Field>
      </div>
      <ul className="space-y-2" aria-label="Transfers in this scenario">
        {result.moves.map((info, i) => (
          <Move
            key={info.move.out}
            fpl={fpl}
            squad={squad}
            info={info}
            onSet={(id) => setMoves(scenario.moves.map((m, j) => (j === i ? { ...m, in: id } : m)))}
            onRemove={() => setMoves(scenario.moves.filter((_, j) => j !== i))}
          />
        ))}
      </ul>
      <Field label="Sell a player">
        <select
          className={`${control} max-w-md`}
          value=""
          disabled={scenario.moves.length >= MAX_MOVES}
          onChange={(e) => e.target.value && setMoves([...scenario.moves, { out: Number(e.target.value), in: null }])}
        >
          <option value="">Choose from your squad…</option>
          {POSITIONS.map((pos) => (
            <optgroup key={pos} label={`${POSITION_NAMES[pos]}s`}>
              {squad.picks
                .filter((p) => p.pos === pos && !selling.has(p.id))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </Field>

      <section aria-labelledby="outcome-heading" className="space-y-3 rounded-lg border-2 border-ink bg-surface p-3">
        <h3 ref={heading} tabIndex={-1} id="outcome-heading" className="font-display text-xl font-semibold">
          What this scenario does
        </h3>
        <p aria-live="polite" className="flex items-center gap-2 font-semibold">
          {result.valid ? (
            <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-win" />
          ) : (
            <CircleAlert aria-hidden="true" className="size-5 shrink-0 text-warn" />
          )}
          {rulesText(result, scenario.moves.length)}
        </p>
        {scenario.moves.length > 0 && result.problems.length > 0 && (
          <ul aria-label="What is wrong with this scenario" className="list-disc pl-6 text-sm">
            {result.problems.map((p) => (
              <li key={p.text}>
                {p.text} <span className="text-muted">{p.fix}</span>
              </li>
            ))}
          </ul>
        )}
        <Figures
          list={[
            ["Transfers", result.transfers],
            ["Points hit", hitText(result.hit)],
            ["Bank after", bank(result.bankAfter)],
            ["Bank now", bank(squad.bank)],
            ["Selling value after", fmtPrice(afterMoney.selling)],
            ["Selling value now", fmtPrice(money.selling)],
            ["Formation", `${formationOf(squad)} → ${formationOf(result.squad)}`],
            ["Projected change", result.ep == null ? "–" : `${signed(result.ep)} pts`],
          ]}
        />
        <p className="text-sm">{hitReason(result, prefs)}</p>
        {result.hit.nextFree != null && (
          <p className="text-sm">
            Free transfers next gameweek: {result.hit.nextFree} (assuming one more each gameweek, and a limit of{" "}
            {maxFree(fpl)}: that one plus the {fpl.rules.extraFreeTransfers} FPL says can be saved).
          </p>
        )}
        <p className="text-sm text-muted">
          Projected change is FPL’s own projection for Gameweek {fromGameweek(fpl)} only: the players coming in less the
          players going out, before any points hit, bench or captaincy. It is a projection, not points.
          {result.ep == null && result.transfers > 0 && " FPL gives no projection for at least one of these players."}
        </p>
        <After fpl={fpl} squad={squad} result={result} />
        {asking ? (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Confirm apply">
            <p className="font-semibold">Replace your planner squad with this scenario?</p>
            <button
              type="button"
              autoFocus
              className={btnAccent}
              onClick={() => {
                setAsking(null);
                setApplied((n) => n + 1);
                onApply(result.squad);
              }}
            >
              Yes, apply
            </button>
            <button type="button" className={btn} onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={result.valid ? btnAccent : `${btn} cursor-not-allowed opacity-60`}
            disabled={!result.valid}
            autoFocus={asking === false}
            onClick={() => setAsking(true)}
          >
            Apply to my planner squad
          </button>
        )}
        <p role="status" className="font-semibold">
          {applied > 0 && "Applied to your planner squad."}
        </p>
        <p className="text-sm text-muted">
          Applying changes this planner only, never your FPL team. A sold captain or vice-captain is not replaced for
          you: choose again in My squad.
        </p>
      </section>
    </div>
  );
}

function Comparison({ state, results }) {
  const rows = [
    ["Transfers", (r) => r.transfers],
    ["Points hit", (r) => hitText(r.hit)],
    ["Bank after", (r) => bank(r.bankAfter)],
    ["Squad rules", (r, s) => (!s.moves.length ? "No transfers yet" : r.valid ? "Passes" : "Doesn’t pass")],
    ["Projected change (next gameweek)", (r) => (r.ep == null ? "–" : `${signed(r.ep)} pts`)],
  ];
  return (
    <div
      className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0"
      tabIndex={0}
      role="region"
      aria-label="Scenario comparison, scrolls sideways"
    >
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">Scenarios side by side</caption>
        <thead>
          <tr className="border-b-2 border-ink">
            <td />
            {state.list.map((s) => (
              <th key={s.id} scope="col" className="min-w-28 px-2 py-2">
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, get]) => (
            <tr key={label} className="border-b border-line">
              <th scope="row" className="py-1.5 pr-2 text-sm font-semibold text-muted">
                {label}
              </th>
              {state.list.map((s, i) => (
                <td key={s.id} className="num px-2 py-1.5">
                  {get(results[i], s)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** #/fpl?view=planner: several transfers at once, tried out before anything changes. */
export function PlannerView({ fpl, squad, onChange }) {
  const [stored, write] = useStoredJSON(SCENARIO_KEY);
  const state = parseScenarios(stored, fpl);
  const [chosen, setChosen] = useState(null);
  const [kept, setKept] = useState(true);
  const rules = squadRules(fpl);
  if (!rules)
    return (
      <p className="rounded-md bg-field px-3 py-6">
        FPL’s squad rules aren’t in the latest data, so transfers can’t be checked.
      </p>
    );
  if (!squad.picks.length)
    return (
      <p className="rounded-md bg-field px-3 py-6">
        Transfer scenarios start from your planner squad.{" "}
        <a
          href={toHash({ name: "fpl", view: "squad" })}
          className="inline-flex min-h-11 items-center font-semibold text-accent underline"
        >
          Build one in My squad
        </a>
        .
      </p>
    );
  const save = (next) => setKept(write(savedScenarios(next, fpl)));
  const active = state.list.find((s) => s.id === chosen) ?? state.list[0];
  const results = state.list.map((s) => evaluateScenario(squad, s, fpl, state));
  const change = (next) => save({ ...state, list: state.list.map((s) => (s.id === active.id ? next : s)) });
  const add = () => {
    let n = 1;
    while (state.list.some((s) => s.name === `Scenario ${n}`)) n++;
    const next = newScenario(n);
    save({ ...state, list: [...state.list, next] });
    setChosen(next.id);
  };
  const cap = maxFree(fpl);
  return (
    <div className="space-y-5">
      <p className="max-w-3xl text-muted">
        Try several transfers together. Nothing changes your planner squad until you apply a scenario, and nothing here
        touches your FPL account. Prices you paid are the ones your planner recorded.
      </p>
      {!kept && (
        <p role="alert" className="rounded-md bg-field px-3 py-2">
          This browser couldn’t save your scenarios, so they last only until you leave.
        </p>
      )}
      <fieldset className="flex flex-wrap items-start gap-3 rounded-md border border-line p-3">
        <legend className="px-1 font-display text-xl font-semibold">Entered by you</legend>
        <Field label="Free transfers you have" hint="FPL doesn’t publish this">
          <select
            className={control}
            value={state.free ?? ""}
            onChange={(e) => save({ ...state, free: e.target.value === "" ? null : Number(e.target.value) })}
          >
            <option value="">Not entered</option>
            {cap != null && Array.from({ length: cap + 1 }, (_, i) => <option key={i}>{i}</option>)}
          </select>
        </Field>
        <Field label="Points per extra transfer (assumption)" hint="Not in FPL’s data; change it if the game does">
          <input
            type="number"
            inputMode="numeric"
            min="0"
            max="20"
            className={`${control} w-24`}
            value={state.hit}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (e.target.value !== "" && Number.isInteger(v) && v >= 0 && v <= 20) save({ ...state, hit: v });
            }}
          />
        </Field>
      </fieldset>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Scenarios">
        {state.list.map((s) => (
          <button
            key={s.id}
            type="button"
            className={s.id === active.id ? btnAccent : btn}
            aria-pressed={s.id === active.id}
            onClick={() => setChosen(s.id)}
          >
            {s.name || "Unnamed scenario"}
          </button>
        ))}
        {state.list.length < MAX_SCENARIOS && (
          <button type="button" className={btn} onClick={add}>
            <Plus aria-hidden="true" className="size-4" /> Add scenario
          </button>
        )}
        {state.list.length > 1 && (
          <button
            type="button"
            className={btn}
            onClick={() => save({ ...state, list: state.list.filter((s) => s.id !== active.id) })}
          >
            <Trash2 aria-hidden="true" className="size-4" /> Delete {active.name || "this scenario"}
          </button>
        )}
      </div>
      <Scenario
        key={active.id}
        fpl={fpl}
        squad={squad}
        scenario={active}
        result={results[state.list.indexOf(active)]}
        prefs={state}
        change={change}
        onApply={(next) => {
          onChange(next);
          change({ ...active, moves: [] });
        }}
      />
      {state.list.length > 1 && <Comparison state={state} results={results} />}
      <p>
        <a
          href={toHash({ name: "fpl", view: "assistant" })}
          className="inline-flex min-h-11 items-center font-semibold text-accent underline"
        >
          Replacing just one player? Use the transfer assistant
        </a>
      </p>
    </div>
  );
}
