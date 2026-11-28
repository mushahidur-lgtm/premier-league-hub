import { cloneElement, createContext, useContext, useId, useMemo, useState } from "react";
import { clubBySlug } from "../config/clubs.js";
import { fmtDay, timeAgo } from "../lib/format.js";
import { isAbsenceReport } from "../lib/injuries.js";
import { findPlayers, fmtPrice, parsePrice, SORTS, STATUS_NAMES } from "../lib/fpl.js";
import { toHash } from "../lib/route.js";
import { Stat } from "./PlayerPage.jsx";
import { Crest } from "./ui.jsx";

/**
 * Rule 3: recent reliable headlines reporting an FPL player injured or a doubt, by ESPN id. FPL's flags can
 * lag club news, so the page shows the report and never calls such a player available.
 * @type {import("react").Context<Map<string, import("../lib/injuries.js").InjuryReport>>}
 */
export const Reports = createContext(new Map());
/** ESPN ids with a report that he is injured or a doubt. */
export const useReported = () => {
  const reports = useContext(Reports);
  return useMemo(() => new Set([...reports].filter(([, r]) => isAbsenceReport(r)).map(([id]) => id)), [reports]);
};

export const control = "min-h-11 rounded-md border border-line bg-surface px-2";
export const PRICE_CAPS = [45, 50, 55, 60, 65, 70, 80, 90, 100, 120];
export const GAMEWEEK_CHOICES = [1, 3, 5];
export const LIST_LIMIT = 50;
/** "Regular starters": at least this share of the club's league minutes this season. */
export const REGULAR_SHARE = 0.6;

/** A labelled control: the label names the control by id, so its accessible name is exactly the label. */
export function Field({ label, hint = null, children }) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {cloneElement(children, { id, "aria-describedby": hint ? hintId : undefined })}
      {hint && (
        <span id={hintId} className="text-sm text-muted">
          {hint}
        </span>
      )}
    </div>
  );
}

export const pct = (v) => (v == null ? null : `${Math.round(v * 100)}%`);
export const one = (v) => (v == null ? null : v.toFixed(1));

/** FPL fixture difficulty 1–5 as a chip: the number is always shown, so colour is never the only cue. */
export const FDR_STYLE = {
  1: "bg-[#0b3f22] text-white",
  2: "bg-win text-white",
  3: "bg-field text-ink border border-line",
  4: "bg-loss text-white",
  5: "bg-[#6e1510] text-white",
};

export function FixtureChip({ f }) {
  const opp = clubBySlug(f.opp);
  const label = `${f.home ? "home to" : "away at"} ${opp?.shortName ?? f.opp}, difficulty ${f.fdr ?? "not rated"}${
    f.kickoff ? `, ${fmtDay(f.kickoff)}` : ""
  }`;
  return (
    <span
      title={label}
      className={`num inline-flex items-center gap-1 rounded-sm px-1 text-xs leading-5 font-semibold whitespace-nowrap ${
        FDR_STYLE[f.fdr] ?? "border border-line bg-surface text-ink"
      }`}
    >
      <span aria-hidden="true">
        {opp?.abbr ?? f.opp} ({f.home ? "H" : "A"}) {f.fdr ?? "–"}
      </span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** One chip per fixture in the next gameweeks; a blank gameweek says so, a double shows both. */
export function FixtureRun({ run }) {
  return (
    <span className="flex flex-wrap gap-1">
      {run.weeks.map((w) =>
        w.fixtures.length ? (
          w.fixtures.map((f, i) => <FixtureChip key={`${w.gw}-${i}`} f={f} />)
        ) : (
          <span
            key={w.gw}
            title={`No fixture in Gameweek ${w.gw} (FPL)`}
            className="inline-flex rounded-sm border border-dashed border-line px-1 text-xs leading-5 text-muted"
          >
            <span aria-hidden="true">GW{w.gw} blank</span>
            <span className="sr-only">No fixture in Gameweek {w.gw}</span>
          </span>
        ),
      )}
    </span>
  );
}

/** A news report on the player (rule 3): what, where, when, linked to the story. */
export function ReportFlag({ report }) {
  return (
    <a
      href={report.link}
      target="_blank"
      rel="noopener noreferrer"
      title={report.title}
      className="inline-flex min-h-11 items-center text-xs font-semibold text-warn underline-offset-2 hover:underline sm:min-h-0"
    >
      {report.label} · {report.source} · {timeAgo(report.date)}
      <span className="sr-only"> (opens {report.source} in a new tab)</span>
    </a>
  );
}

/** Availability, worded as FPL flags it, plus any news report; nothing when neither says anything. */
export function Flag({ player }) {
  const report = useContext(Reports).get(player.espn ?? "");
  const note = report && isAbsenceReport(report) ? <ReportFlag report={report} /> : null;
  if (player.status === "a" && (player.chance == null || player.chance >= 100)) return note;
  const word = player.status === "a" ? "Flagged" : STATUS_NAMES[player.status];
  const text = player.chance != null ? `${word}, ${player.chance}% to play` : word;
  const out = player.chance != null ? player.chance < 50 : player.status !== "d";
  const flag = (
    <span
      title={player.news || text}
      className={`inline-flex rounded-sm px-1 text-xs leading-5 font-semibold ${out ? "bg-loss text-white" : "bg-warn text-white"}`}
    >
      {text}
    </span>
  );
  return note ? (
    <>
      {flag}
      {note}
    </>
  ) : (
    flag
  );
}

export function PlayerName({ player, link = true }) {
  const club = clubBySlug(player.club);
  const name =
    link && player.espn ? (
      <a
        href={toHash({ name: "player", playerId: player.espn })}
        className="inline-flex min-h-11 items-center underline-offset-2 hover:underline sm:min-h-0"
      >
        {player.name}
      </a>
    ) : (
      <span>{player.name}</span>
    );
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
      <Crest espnId={club?.espnId} size={18} />
      <span className="font-semibold">{name}</span>
      <span className="text-sm text-muted">
        {club?.abbr} · {player.pos}
      </span>
      <Flag player={player} />
    </span>
  );
}

/** Pick an FPL player by typing part of the name; results are buttons. */
export function PlayerPicker({ label, players, onPick, exclude = null }) {
  const [q, setQ] = useState("");
  const found = findPlayers(players, q).filter((p) => p.id !== exclude);
  const id = useId();
  return (
    <div className="flex max-w-md flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <input
        id={id}
        type="search"
        autoComplete="off"
        className={control}
        placeholder="Type at least 2 letters"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {q.trim().length >= 2 && (
        <ul
          aria-label={`Players matching ${q.trim()}`}
          className="divide-y divide-line rounded-md border border-line bg-surface"
        >
          {found.length ? (
            found.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    onPick(p);
                    setQ("");
                  }}
                  className="flex min-h-11 w-full items-center justify-between gap-2 px-2 text-left hover:bg-field"
                >
                  <span>
                    {p.fullName}{" "}
                    <span className="text-sm text-muted">
                      {clubBySlug(p.club)?.abbr} · {p.pos}
                    </span>
                  </span>
                  <span className="num text-sm">{fmtPrice(p.price)}</span>
                </button>
              </li>
            ))
          ) : (
            <li className="px-2 py-3 text-muted">No player with that name.</li>
          )}
        </ul>
      )}
    </div>
  );
}

/** A price field typed in £m, committed to the address once it reads as a price. */
export function PriceInput({ label, value, onCommit, hint, placeholder = "0.0" }) {
  const [text, setText] = useState(value == null ? "" : (value / 10).toFixed(1));
  const parsed = text.trim() === "" ? null : parsePrice(text);
  const invalid = text.trim() !== "" && parsed == null;
  return (
    <Field label={label} hint={invalid ? "Enter an amount such as 1.5" : hint}>
      <input
        type="text"
        inputMode="decimal"
        className={`${control} w-32`}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const v = e.target.value.trim() === "" ? null : parsePrice(e.target.value);
          if (e.target.value.trim() === "" || v != null) onCommit(v);
        }}
      />
    </Field>
  );
}

export function GameweeksSelect({ value, onChange }) {
  return (
    <Field label="Fixtures over">
      <select className={control} value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {GAMEWEEK_CHOICES.map((n) => (
          <option key={n} value={n}>
            {n === 1 ? "Next gameweek" : `Next ${n} gameweeks`}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function SortSelect({ value, onChange }) {
  return (
    <Field label="Sort by">
      <select className={control} value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(SORTS).map(([k, s]) => (
          <option key={k} value={k}>
            {s.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** The table of players shared by the list and the assistant. */
export function PlayerTable({ list, caption, n, action }) {
  return (
    <div className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b-2 border-ink text-sm text-muted">
            <th scope="col" className="py-1 pr-2 font-semibold">
              Player
            </th>
            <th scope="col" className="num px-1 py-1 text-right font-semibold">
              Price
            </th>
            <th scope="col" className="num px-1 py-1 text-right font-semibold">
              Form
            </th>
            <th scope="col" className="num px-1 py-1 text-right font-semibold">
              <abbr title="Total points">Pts</abbr>
            </th>
            <th scope="col" className="num px-1 py-1 text-right font-semibold">
              <abbr title="Points per match">PPM</abbr>
            </th>
            <th scope="col" className="num px-1 py-1 text-right font-semibold">
              <abbr title="Minutes played this season">Mins</abbr>
            </th>
            <th scope="col" className="num px-1 py-1 text-right font-semibold">
              <abbr title="Share of the club's league minutes this season">Min %</abbr>
            </th>
            <th scope="col" className="num px-1 py-1 text-right font-semibold">
              <abbr title="Selected by, % of FPL teams">Own</abbr>
            </th>
            <th scope="col" className="px-1 py-1 font-semibold">
              {n === 1 ? "Next fixture" : `Next ${n} gameweeks`} <span className="font-normal">(difficulty)</span>
            </th>
            {action && (
              <th scope="col" className="py-1 pl-1 font-semibold">
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.player.id} className="border-b border-line align-top">
              <th scope="row" className="min-w-44 py-1.5 pr-2 font-normal">
                <PlayerName player={r.player} />
              </th>
              <td className="num px-1 py-1.5 text-right font-semibold">{fmtPrice(r.player.price)}</td>
              <td className="num px-1 py-1.5 text-right">
                <Stat value={one(r.player.form)} />
              </td>
              <td className="num px-1 py-1.5 text-right">
                <Stat value={r.player.points} />
              </td>
              <td className="num px-1 py-1.5 text-right">
                <Stat value={one(r.player.ppg)} />
              </td>
              <td className="num px-1 py-1.5 text-right">
                <Stat value={r.player.minutes} />
              </td>
              <td className="num px-1 py-1.5 text-right">
                <Stat value={pct(r.share)} />
              </td>
              <td className="num px-1 py-1.5 text-right text-muted">
                <Stat value={r.player.owned == null ? null : `${one(r.player.owned)}%`} />
              </td>
              <td className="min-w-40 px-1 py-1.5">
                <FixtureRun run={r.run} />
                {r.run.difficulty != null && n > 1 && (
                  <span className="mt-0.5 block text-xs text-muted">Average {r.run.difficulty.toFixed(1)}</span>
                )}
              </td>
              {action && <td className="py-1 pl-1">{action(r.player)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const actionLink =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md px-2 text-sm font-semibold whitespace-nowrap hover:bg-field";
