import { useId, useRef, useState } from "react";
import { ArrowLeftRight, CircleAlert, CircleCheck, Plus, RotateCcw } from "lucide-react";
import { CLUBS, clubBySlug } from "../config/clubs.js";
import { readableOn } from "../lib/accent.js";
import {
  availability,
  findPlayers,
  fixtureRun,
  fmtPrice,
  fromGameweek,
  minutesShare,
  POSITION_NAMES,
  POSITIONS,
  replacements,
  rows,
  sortKey,
  sortRows,
  SORTS,
  STATUS_NAMES,
} from "../lib/fpl.js";
import {
  addPlayer,
  blockedReason,
  canPromote,
  checkSquad,
  formationOf,
  promote,
  removePlayer,
  sellsFor,
  setArmband,
  squadMoney,
  squadPlayers,
  squadRules,
  swap,
  swapOptions,
  transfer,
} from "../lib/squad.js";
import { toHash } from "../lib/route.js";
import {
  control,
  Field,
  FixtureRun,
  GAMEWEEK_CHOICES,
  one,
  pct,
  PlayerName,
  PlayerTable,
  SortSelect,
  useReported,
} from "./FplShared.jsx";
import { NamePlate, Pitch, Shirt } from "./Pitch.jsx";
import { Stat } from "./Stat.jsx";
import { btn, btnAccent } from "./ui.jsx";

/** Where empty places are drawn on the pitch before the squad is full: a 4-4-2, the rest on the bench. */
const SHAPE = { GKP: 1, DEF: 4, MID: 4, FWD: 2 };
const SINGULAR = { GKP: "goalkeeper", DEF: "defender", MID: "midfielder", FWD: "forward" };

const shirtColor = (slug) => readableOn(clubBySlug(slug)?.colors.primary ?? "#121715", 4.5, "#FFFFFF");

/** One squad member on the pitch or bench: shirt, name, price and points, next fixture. */
function Token({ fpl, pick, player, squad, selected, onSelect }) {
  const club = player ? clubBySlug(player.club) : null;
  const reported = useReported();
  const state = player ? availability(player, player.espn != null && reported.has(player.espn)) : "out";
  const next = player ? fixtureRun(fpl.clubs[player.club], fromGameweek(fpl), 1).weeks[0] : null;
  const band = squad.captain === pick.id ? "C" : squad.vice === pick.id ? "V" : null;
  const fixture = !next
    ? "–"
    : next.fixtures.length
      ? next.fixtures.map((f) => `${clubBySlug(f.opp)?.abbr} ${f.home ? "H" : "A"} ${f.fdr ?? "–"}`).join(", ")
      : "Blank";
  // Read after the visible text (name, price and points, fixture): what the badges and shirt show.
  const spoken = [
    POSITION_NAMES[pick.pos],
    club?.name,
    next?.fixtures.length &&
      next.fixtures.map((f) => `${f.home ? "home" : "away"} fixture difficulty ${f.fdr ?? "not rated"}`).join(" and "),
    state === "doubtful" && "doubtful",
    state === "out" && (player ? "not expected to play" : "no longer listed by FPL"),
    band === "C" && "captain",
    band === "V" && "vice-captain",
  ].filter(Boolean);
  return (
    <button
      type="button"
      onClick={() => onSelect(pick.id)}
      aria-pressed={selected}
      data-player={player?.name ?? pick.name}
      className={`flex min-h-11 w-full max-w-28 min-w-0 flex-col items-center gap-0.5 rounded-md p-0.5 ${
        selected ? "bg-white/25 outline-2 outline-white" : "hover:bg-white/10"
      }`}
    >
      <NamePlate className="order-2">{player?.name ?? pick.name}</NamePlate>{" "}
      <span className="num order-3 block w-full truncate text-center text-sm leading-4 text-white">
        {player ? `${fmtPrice(player.price)} · ${player.points ?? "–"}` : "Not listed"}
      </span>{" "}
      <span className="num order-4 block w-full truncate rounded-[3px] bg-white px-0.5 text-center text-xs leading-4 font-semibold text-[#121715]">
        {fixture}
      </span>{" "}
      <span className="sr-only">{spoken.join(", ")}</span>
      <span aria-hidden="true" className="relative order-1">
        <Shirt color={player ? shirtColor(player.club) : "#4a555a"}>{club?.abbr ?? "?"}</Shirt>
        {band && (
          <span className="num absolute -top-1 -right-3 flex size-5 items-center justify-center rounded-full bg-live text-sm font-bold text-live-ink">
            {band}
          </span>
        )}
        {state !== "available" && (
          <span
            className={`num absolute -top-1 -left-3 flex size-5 items-center justify-center rounded-full text-sm font-bold text-white ${
              state === "out" ? "bg-[#b3261e]" : "bg-[#8a4b00]"
            }`}
          >
            !
          </span>
        )}
      </span>
    </button>
  );
}

function EmptySlot({ pos, onAdd }) {
  return (
    <button
      type="button"
      onClick={() => onAdd(pos)}
      className="flex min-h-11 w-full max-w-28 min-w-0 flex-col items-center gap-0.5 rounded-md p-0.5 hover:bg-white/10"
    >
      <span className="flex size-9 items-center justify-center rounded-full border-2 border-dashed border-white">
        <Plus aria-hidden="true" className="size-5" />
      </span>
      <NamePlate>
        <span aria-hidden="true">{pos}</span>
        <span className="sr-only">Add a {SINGULAR[pos]}</span>
      </NamePlate>
    </button>
  );
}

/** The XI on a pitch (goalkeeper at the top, as FPL draws it) and the bench below. */
function Board({ fpl, squad, rules, selected, onSelect, onAdd }) {
  const all = squadPlayers(squad, fpl);
  const token = ({ pick, player }) => (
    <Token
      key={pick.id}
      fpl={fpl}
      pick={pick}
      player={player}
      squad={squad}
      selected={selected === pick.id}
      onSelect={onSelect}
    />
  );
  const starters = all.filter((x) => x.pick.start);
  const bench = all.filter((x) => !x.pick.start);
  let free = Math.max(0, rules.play - starters.length);
  const onPitch = {};
  for (const pos of POSITIONS) {
    const have = squad.picks.filter((p) => p.pos === pos).length;
    const starting = starters.filter((x) => x.pick.pos === pos).length;
    const n = Math.max(0, Math.min(free, SHAPE[pos] - starting, rules.perPosition[pos] - have));
    onPitch[pos] = n;
    free -= n;
  }
  const lines = POSITIONS.map((pos) => ({
    key: pos,
    items: [
      ...starters.filter((x) => x.pick.pos === pos).map(token),
      ...Array.from({ length: onPitch[pos] }, (_, i) => <EmptySlot key={`e${i}`} pos={pos} onAdd={onAdd} />),
    ],
  })).filter((l) => l.items.length);
  const benchEmpty = POSITIONS.flatMap((pos) => {
    const have = squad.picks.filter((p) => p.pos === pos).length;
    return Array.from({ length: Math.max(0, rules.perPosition[pos] - have - onPitch[pos]) }, (_, i) => (
      <EmptySlot key={`${pos}${i}`} pos={pos} onAdd={onAdd} />
    ));
  });
  const benchItems = [...bench.map(token), ...benchEmpty];
  return (
    <div className="space-y-2">
      <Pitch label={`Starting XI, ${formationOf(squad)}`} rows={lines} />
      <div role="group" aria-labelledby="bench-label" className="rounded-lg bg-board p-2 text-white">
        <h3 id="bench-label" className="px-1 font-display text-lg font-semibold">
          Bench ({rules.size - rules.play})
        </h3>
        <ul className="grid grid-cols-4 gap-1">
          {benchItems.map((item, i) => (
            <li key={i} className="flex min-w-0 justify-center">
              {item}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Money({ fpl, squad, rules }) {
  const money = squadMoney(squad, fpl);
  const check = checkSquad(squad, fpl);
  const figures = [
    ["Budget", fmtPrice(rules.budget)],
    ["Squad cost", fmtPrice(money.paid)],
    ["In the bank", money.bank < 0 ? `-${fmtPrice(-money.bank)}` : fmtPrice(money.bank)],
    ["Players", `${squad.picks.length} / ${rules.size}`],
    ["Formation", squad.picks.some((p) => p.start) ? formationOf(squad) : "–"],
    ["Selling value", fmtPrice(money.selling)],
  ];
  return (
    <div className="space-y-3 rounded-lg border border-line bg-surface p-3">
      <dl className="grid grid-cols-3 gap-3">
        {figures.map(([k, v]) => (
          <div key={k} className="flex min-w-0 flex-col-reverse justify-end">
            <dt className="text-sm text-muted">{k}</dt>
            <dd
              className={`num text-2xl leading-tight font-bold ${k === "In the bank" && money.bank < 0 ? "text-loss" : ""}`}
            >
              {v}
            </dd>
          </div>
        ))}
      </dl>
      <div aria-live="polite" className="border-t border-line pt-3">
        {check.valid ? (
          <p className="flex items-center gap-2 font-semibold text-win">
            <CircleCheck aria-hidden="true" className="size-5 shrink-0" />
            Valid squad under FPL’s rules.
          </p>
        ) : (
          <>
            <p className="flex items-center gap-2 font-semibold text-warn">
              <CircleAlert aria-hidden="true" className="size-5 shrink-0" />
              Not a valid squad yet
            </p>
            <ul aria-label="What is still wrong" className="mt-1 list-disc pl-6 text-sm">
              {check.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </>
        )}
      </div>
      {money.changed.length > 0 && (
        <details className="text-sm">
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold">
            {money.changed.length} price {money.changed.length === 1 ? "change" : "changes"} since you added them
          </summary>
          <ul>
            {money.changed.map(({ pick, player }) => (
              <li key={pick.id}>
                {player.name}: paid {fmtPrice(pick.paid)}, now {fmtPrice(player.price)}, sells for{" "}
                {fmtPrice(sellsFor(pick, player, rules.fee))}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** What can be done with the chosen squad member. */
function Actions({ fpl, squad, id, onChange, onTransfer, onClose }) {
  const found = squadPlayers(squad, fpl).find((x) => x.pick.id === id);
  if (!found) return null;
  const { pick, player } = found;
  const options = swapOptions(squad, id, fpl);
  const name = player?.name ?? pick.name;
  return (
    <section aria-label={`${name} options`} className="space-y-2 rounded-lg border-2 border-ink bg-surface p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {player ? <PlayerName player={player} /> : <p className="font-semibold">{name}: no longer listed by FPL</p>}
        <button type="button" className={btn} onClick={onClose}>
          Close
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {pick.start && (
          <>
            <button
              type="button"
              className={btn}
              aria-pressed={squad.captain === id}
              onClick={() => onChange(setArmband(squad, "captain", id))}
            >
              {squad.captain === id ? "Captain ✓" : "Make captain"}
            </button>
            <button
              type="button"
              className={btn}
              aria-pressed={squad.vice === id}
              onClick={() => onChange(setArmband(squad, "vice", id))}
            >
              {squad.vice === id ? "Vice-captain ✓" : "Make vice-captain"}
            </button>
          </>
        )}
        {canPromote(squad, id, fpl) && (
          <button type="button" className={btn} onClick={() => onChange(promote(squad, id, fpl))}>
            Move into the XI
          </button>
        )}
        {player && (
          <button type="button" className={btnAccent} onClick={() => onTransfer(id)}>
            <ArrowLeftRight aria-hidden="true" className="size-4" /> Transfer out
          </button>
        )}
        <button
          type="button"
          className={btn}
          onClick={() => {
            onChange(removePlayer(squad, id, fpl));
            onClose();
          }}
        >
          Remove ({fmtPrice(sellsFor(pick, player, fpl.rules.sellOnFee ?? 0.5))} back)
        </button>
      </div>
      {options.length > 0 ? (
        <div>
          <p className="text-sm font-semibold">{pick.start ? "Swap to the bench for" : "Bring into the XI for"}</p>
          <div className="flex flex-wrap gap-2">
            {options.map((o) => (
              <button
                key={o.id}
                type="button"
                className={btn}
                onClick={() => {
                  onChange(swap(squad, id, o.id, fpl));
                  onClose();
                }}
              >
                {o.name} <span className="text-sm text-muted">{o.pos}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted">
          No {pick.start ? "substitution" : "way into the XI"} keeps a formation FPL allows right now.
        </p>
      )}
    </section>
  );
}

/** Pick players from FPL's list into the squad; anything not allowed says why. */
function AddPlayers({ fpl, squad, pos, setPos, onChange, searchRef }) {
  const [q, setQ] = useState("");
  const [club, setClub] = useState("");
  const [sort, setSort] = useState("points");
  const [limit, setLimit] = useState(10);
  const reported = useReported();
  const searchId = useId();
  const matching = q.trim().length >= 2 ? new Set(findPlayers(fpl.players, q, 40).map((p) => p.id)) : null;
  const pool = fpl.players.filter(
    (p) => (!pos || p.pos === pos) && (!club || p.club === club) && (!matching || matching.has(p.id)),
  );
  const list = sortRows(rows(fpl, pool, 3, reported), sortKey(sort));
  const shown = list.slice(0, limit);
  return (
    <section aria-labelledby="add-heading" className="space-y-3">
      <h2 id="add-heading" className="font-display text-2xl font-semibold">
        Add players
      </h2>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={searchId} className="text-sm font-semibold">
            Name
          </label>
          <input
            ref={searchRef}
            id={searchId}
            type="search"
            autoComplete="off"
            className={control}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <Field label="Position to add">
          <select className={control} value={pos} onChange={(e) => setPos(e.target.value)}>
            <option value="">All positions</option>
            {POSITIONS.map((p) => (
              <option key={p} value={p}>
                {POSITION_NAMES[p]}s
              </option>
            ))}
          </select>
        </Field>
        <Field label="From club">
          <select className={control} value={club} onChange={(e) => setClub(e.target.value)}>
            <option value="">All clubs</option>
            {CLUBS.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <SortSelect value={sort} onChange={setSort} />
      </div>
      <p className="text-sm text-muted">
        {pool.length} players{pool.length > shown.length ? `; top ${shown.length} shown` : ""}.
      </p>
      {shown.length ? (
        <ul aria-label="Players you can add" className="divide-y divide-line border-y border-line">
          {shown.map(({ player, run }) => {
            const why = blockedReason(squad, player, fpl);
            return (
              <li key={player.id} className="flex items-start gap-3 py-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <PlayerName player={player} />
                  <p className="num text-base">
                    {fmtPrice(player.price)} · {player.points ?? "–"} pts · form {one(player.form) ?? "–"}
                  </p>
                  <FixtureRun run={run} />
                  {why && <p className="text-sm text-muted">{why}</p>}
                </div>
                <button
                  type="button"
                  className={why ? `${btn} cursor-not-allowed opacity-60` : btnAccent}
                  disabled={why != null}
                  onClick={() => onChange(addPlayer(squad, player, fpl))}
                >
                  Add<span className="sr-only"> {player.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-md bg-field px-3 py-6 text-muted">No player matches these filters.</p>
      )}
      {list.length > shown.length && (
        <button type="button" className={btn} onClick={() => setLimit((n) => n + 10)}>
          Show 10 more
        </button>
      )}
    </section>
  );
}

/** Before and after for a chosen transfer, with the bank it leaves. */
function Preview({ fpl, squad, outPick, out, into, n, onConfirm, onCancel }) {
  const fee = fpl.rules.sellOnFee ?? 0.5;
  const from = fromGameweek(fpl);
  const reported = useReported();
  const sell = sellsFor(outPick, out, fee);
  const bankAfter = squad.bank + sell - into.price;
  const word = (p) =>
    p.chance != null
      ? `${STATUS_NAMES[p.status]}, ${p.chance}% to play`
      : p.status === "a"
        ? "No FPL flag"
        : STATUS_NAMES[p.status];
  const news = (p) => (p.espn != null && reported.has(p.espn) ? "; reported injured or doubtful in the news" : "");
  const lines = [
    ["Price now", (p) => fmtPrice(p.price)],
    ["Form", (p) => one(p.form)],
    ["Total points", (p) => p.points],
    ["Points per match", (p) => one(p.ppg)],
    ["Minutes", (p) => p.minutes],
    ["Share of minutes", (p) => pct(minutesShare(p, fpl.clubs[p.club]))],
    ["Selected by", (p) => (p.owned == null ? null : `${one(p.owned)}%`)],
    ["Availability", (p) => word(p) + news(p)],
    [`Difficulty, next ${n}`, (p) => one(fixtureRun(fpl.clubs[p.club], from, n).difficulty)],
  ];
  return (
    <section aria-labelledby="preview-heading" className="space-y-3 rounded-lg border-2 border-ink bg-surface p-3">
      <h3 id="preview-heading" className="font-display text-xl font-semibold">
        {out.name} out, {into.name} in
      </h3>
      <table className="w-full table-fixed text-left">
        <caption className="sr-only">Before and after this transfer</caption>
        <thead>
          <tr className="border-b-2 border-ink align-bottom text-sm text-muted">
            <th scope="col" className="w-1/3 py-1 font-semibold">
              Figure
            </th>
            <th scope="col" className="px-1 py-1 font-semibold">
              Before: {out.name}
            </th>
            <th scope="col" className="px-1 py-1 font-semibold">
              After: {into.name}
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map(([label, get]) => (
            <tr key={label} className="border-b border-line align-top">
              <th scope="row" className="py-1 pr-1 text-sm font-semibold text-muted">
                {label}
              </th>
              {[out, into].map((p) => (
                <td key={p.id} className="num px-1 py-1 break-words">
                  <Stat value={get(p)} />
                </td>
              ))}
            </tr>
          ))}
          <tr className="align-top">
            <th scope="row" className="py-1 pr-1 text-sm font-semibold text-muted">
              Fixtures
            </th>
            {[out, into].map((p) => (
              <td key={p.id} className="px-1 py-1">
                <FixtureRun run={fixtureRun(fpl.clubs[p.club], from, n)} />
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      <p className="num text-lg" aria-live="polite">
        Bank {fmtPrice(squad.bank)} + selling {fmtPrice(sell)} - {fmtPrice(into.price)} ={" "}
        <strong>{fmtPrice(bankAfter)} left</strong>
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnAccent} onClick={onConfirm}>
          Confirm transfer in my planner
        </button>
        <button type="button" className={btn} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}

function Planner({ fpl, squad, outId, route, go, onChange }) {
  const [chosen, setChosen] = useState(null);
  const [doubtful, setDoubtful] = useState(false);
  const reported = useReported();
  const { pick, player: out } = squadPlayers(squad, fpl).find((x) => x.pick.id === outId);
  const n = route.gws ?? 5;
  const sort = sortKey(route.sort);
  const budget = squad.bank + sellsFor(pick, out, fpl.rules.sellOnFee ?? 0.5);
  const result = replacements(fpl, out, {
    budget,
    sort,
    n,
    includeDoubtful: doubtful,
    reported,
    exclude: (p) => blockedReason(squad, p, fpl, outId) != null,
  });
  const into = chosen == null ? null : fpl.players.find((p) => p.id === chosen);
  const done = () => go({ out: null });
  return (
    <section aria-labelledby="planner-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="planner-heading" className="font-display text-2xl font-semibold">
          Replace {out.name}
        </h2>
        <button type="button" className={btn} onClick={done}>
          Keep {out.name}
        </button>
      </div>
      <p>
        {fmtPrice(budget)} to spend: selling price {fmtPrice(budget - squad.bank)} plus {fmtPrice(squad.bank)} in the
        bank. Only {POSITION_NAMES[out.pos].toLowerCase()}s you can afford and are allowed to hold are listed.
      </p>
      {into && (
        <Preview
          fpl={fpl}
          squad={squad}
          outPick={pick}
          out={out}
          into={into}
          n={Math.min(n, 5)}
          onCancel={() => setChosen(null)}
          onConfirm={() => {
            onChange(transfer(squad, outId, into, fpl));
            done();
          }}
        />
      )}
      <div className="flex flex-wrap items-end gap-3">
        <SortSelect value={sort} onChange={(v) => go({ sort: v })} />
        <Field label="Fixtures over">
          <select className={control} value={n} onChange={(e) => go({ gws: Number(e.target.value) })}>
            {GAMEWEEK_CHOICES.map((g) => (
              <option key={g} value={g}>
                {g === 1 ? "Next gameweek" : `Next ${g} gameweeks`}
              </option>
            ))}
          </select>
        </Field>
        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            className="size-5"
            checked={doubtful}
            onChange={(e) => setDoubtful(e.target.checked)}
          />
          Include doubtful players
        </label>
      </div>
      <p className="text-sm text-muted">
        {result.total} {result.total === 1 ? "player" : "players"}
        {result.total > result.rows.length ? `; top ${result.rows.length} shown` : ""}, sorted by “{SORTS[sort].label}”.
      </p>
      {result.rows.length ? (
        <PlayerTable
          list={result.rows}
          n={n}
          caption={`Transfer options for ${out.name}`}
          action={(p) => (
            <button type="button" className={btn} onClick={() => setChosen(p.id)}>
              Choose<span className="sr-only"> {p.name}</span>
            </button>
          )}
        />
      ) : (
        <p className="rounded-md bg-field px-3 py-6 text-muted">No player fits this budget and these rules.</p>
      )}
    </section>
  );
}

/** Every squad member with the figures, for reading rather than arranging. */
function SquadList({ fpl, squad }) {
  const from = fromGameweek(fpl);
  const reported = useReported();
  const list = rows(
    fpl,
    squadPlayers(squad, fpl).flatMap((x) => (x.player ? [x.player] : [])),
    5,
    reported,
  );
  if (!list.length) return null;
  return (
    <section aria-labelledby="squad-list-heading">
      <h2 id="squad-list-heading" className="mb-2 font-display text-2xl font-semibold">
        Squad list: Gameweek {from} onwards
      </h2>
      <PlayerTable
        list={POSITIONS.flatMap((pos) => list.filter((r) => r.player.pos === pos))}
        n={5}
        caption="Your planned squad"
      />
    </section>
  );
}

function Reset({ onReset }) {
  const [asking, setAsking] = useState(false);
  return asking ? (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Confirm reset">
      <p className="font-semibold">Clear every player from this planner?</p>
      <button
        type="button"
        className={btn}
        onClick={() => {
          onReset();
          setAsking(false);
        }}
      >
        Yes, clear it
      </button>
      <button type="button" className={btn} onClick={() => setAsking(false)}>
        Keep it
      </button>
    </div>
  ) : (
    <button type="button" className={btn} onClick={() => setAsking(true)}>
      <RotateCcw aria-hidden="true" className="size-4" /> Reset squad
    </button>
  );
}

/** #/fpl?view=squad: the planner. `out` in the address is the squad player being replaced. */
export default function SquadView({ fpl, route, go, squad, onChange, onReset }) {
  const [selected, setSelected] = useState(null);
  const [pos, setPos] = useState("");
  const search = useRef(null);
  const rules = squadRules(fpl);
  if (!rules)
    return (
      <p className="rounded-md bg-field px-3 py-6">
        FPL’s squad rules aren’t in the latest data, so the planner is unavailable. The other Fantasy views still work.
      </p>
    );
  const outId =
    route.out && squadPlayers(squad, fpl).some((x) => x.player && String(x.pick.id) === route.out)
      ? Number(route.out)
      : null;
  const add = (p) => {
    setPos(p);
    setSelected(null);
    if (outId != null) go({ out: null });
    // After the add panel is showing.
    setTimeout(() => {
      search.current?.focus();
      search.current?.scrollIntoView({ block: "center" });
    }, 0);
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-muted">
          A planner saved in this browser only. It isn’t connected to your official FPL account and changes nothing
          there. Build {rules.size} players within {fmtPrice(rules.budget)}, at most {rules.perClub} from one club.
        </p>
        <Reset
          onReset={() => {
            onReset();
            setSelected(null);
          }}
        />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
        <div className="min-w-0 space-y-3 lg:sticky lg:top-3">
          <Board
            fpl={fpl}
            squad={squad}
            rules={rules}
            selected={selected}
            onSelect={(id) => setSelected((s) => (s === id ? null : id))}
            onAdd={add}
          />
          {selected != null && (
            <Actions
              fpl={fpl}
              squad={squad}
              id={selected}
              onChange={onChange}
              onClose={() => setSelected(null)}
              onTransfer={(id) => {
                setSelected(null);
                go({ out: String(id) });
              }}
            />
          )}
        </div>
        <div className="min-w-0 space-y-6">
          <Money fpl={fpl} squad={squad} rules={rules} />
          {outId == null && (
            <AddPlayers fpl={fpl} squad={squad} pos={pos} setPos={setPos} onChange={onChange} searchRef={search} />
          )}
        </div>
      </div>
      {outId != null && (
        <Planner key={outId} fpl={fpl} squad={squad} outId={outId} route={route} go={go} onChange={onChange} />
      )}
      <SquadList fpl={fpl} squad={squad} />
      <p>
        <a href={toHash({ ...route, view: "fixtures", out: null })} className="font-semibold text-accent underline">
          Compare every club’s next five fixtures
        </a>
      </p>
    </div>
  );
}
