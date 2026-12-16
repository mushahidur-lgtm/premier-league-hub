import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Repeat } from "lucide-react";
import { CLUBS } from "../config/clubs.js";
import { useSource } from "../lib/data.js";
import { fmtFull } from "../lib/format.js";
import { injuryReports } from "../lib/injuries.js";
import {
  espnSquads,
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
  transferBudget,
} from "../lib/fpl.js";
import { toHash } from "../lib/route.js";
import { blockedReason, emptySquad, parseSavedSquad, SQUAD_KEY, squadRules } from "../lib/squad.js";
import { readJSON, writeJSON } from "../lib/storage.js";
import { titleFor } from "../lib/titles.js";
import { CaptainView } from "./FplCaptain.jsx";
import { ChipsView } from "./FplChips.jsx";
import { FixturesView, InsightsView } from "./FplInsights.jsx";
import { PlannerView } from "./FplPlanner.jsx";
import {
  actionLink,
  control,
  Field,
  FixtureRun,
  GameweeksSelect,
  LIST_LIMIT,
  one,
  pct,
  PlayerName,
  PlayerPicker,
  PlayerTable,
  PRICE_CAPS,
  PriceInput,
  REGULAR_SHARE,
  Reports,
  SortSelect,
  useReported,
} from "./FplShared.jsx";
import { Snapshots } from "./FplSnapshots.jsx";
import { Stat } from "./Stat.jsx";
import SquadView from "./SquadView.jsx";
import { Board, Countdown, FreshnessLine, Section, useStories, useTitle } from "./ui.jsx";

const VIEWS = [
  ["players", "Players"],
  ["squad", "My squad"],
  ["planner", "Transfer planner"],
  ["captain", "Captain"],
  ["chips", "Chips"],
  ["assistant", "Transfer assistant"],
  ["fixtures", "Fixtures"],
  ["insights", "Insights"],
  ["compare", "Compare"],
];

/** The planner's squad, saved in this browser only. */
function useSquad(fpl) {
  const [saved, setSaved] = useState(() => parseSavedSquad(readJSON(SQUAD_KEY, null)));
  const rules = fpl ? squadRules(fpl) : null;
  return {
    squad: saved ?? emptySquad(rules?.budget ?? 0),
    saved,
    onChange: (next) => {
      setSaved(next);
      writeJSON(SQUAD_KEY, next);
    },
    onReset: () => {
      setSaved(null);
      writeJSON(SQUAD_KEY, null);
    },
  };
}
function PlayersView({ fpl, route, go }) {
  const n = route.gws ?? 3;
  const sort = sortKey(route.sort);
  const pool = fpl.players.filter(
    (p) =>
      (!route.pos || p.pos === route.pos) &&
      (!route.club || p.club === route.club) &&
      (route.max == null || p.price <= route.max),
  );
  const reported = useReported();
  const list = sortRows(rows(fpl, pool, n, reported), sort).slice(0, LIST_LIMIT);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Position">
          <select className={control} value={route.pos ?? ""} onChange={(e) => go({ pos: e.target.value || null })}>
            <option value="">All positions</option>
            {POSITIONS.map((p) => (
              <option key={p} value={p}>
                {POSITION_NAMES[p]}s
              </option>
            ))}
          </select>
        </Field>
        <Field label="Club">
          <select className={control} value={route.club ?? ""} onChange={(e) => go({ club: e.target.value || null })}>
            <option value="">All clubs</option>
            {CLUBS.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Price up to">
          <select
            className={control}
            value={route.max ?? ""}
            onChange={(e) => go({ max: e.target.value ? Number(e.target.value) : null })}
          >
            <option value="">Any price</option>
            {PRICE_CAPS.map((v) => (
              <option key={v} value={v}>
                {fmtPrice(v)}
              </option>
            ))}
          </select>
        </Field>
        <SortSelect value={sort} onChange={(v) => go({ sort: v })} />
        <GameweeksSelect value={n} onChange={(v) => go({ gws: v })} />
      </div>
      <p className="text-sm text-muted">
        {pool.length} players{pool.length > LIST_LIMIT ? `; top ${LIST_LIMIT} shown` : ""}. Form is FPL’s average points
        per match over the last 30 days. Difficulty is FPL’s rating, 1 (easiest) to 5.
      </p>
      {list.length ? (
        <PlayerTable
          list={list}
          n={n}
          caption={`FPL players sorted by “${SORTS[sort].label}”`}
          action={(p) => (
            <a
              href={toHash({ ...route, view: "assistant", out: String(p.id), a: null, b: null })}
              className={actionLink}
            >
              <Repeat aria-hidden="true" className="size-4" />
              <span>
                Replace<span className="sr-only"> {p.name}</span>
              </span>
            </a>
          )}
        />
      ) : (
        <p className="rounded-md bg-field px-3 py-6 text-muted">No player matches these filters.</p>
      )}
    </div>
  );
}

function OutSummary({ fpl, out, n }) {
  const run = fixtureRun(fpl.clubs[out.club], fromGameweek(fpl), n);
  const share = minutesShare(out, fpl.clubs[out.club]);
  return (
    <div className="rounded-md border border-line bg-surface p-3">
      <p className="text-sm font-semibold text-muted">Player out</p>
      <PlayerName player={out} />
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        {[
          ["Price", fmtPrice(out.price)],
          ["Form", one(out.form)],
          ["Total points", out.points],
          ["Share of minutes", pct(share)],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-muted">{k}</dt>
            <dd className="num font-semibold">
              <Stat value={v} />
            </dd>
          </div>
        ))}
      </dl>
      {out.news && <p className="mt-2 text-sm">FPL news: {out.news}</p>}
      <div className="mt-2">
        <FixtureRun run={run} />
      </div>
    </div>
  );
}

function AssistantView({ fpl, route, go, saved }) {
  const n = route.gws ?? 3;
  const sort = sortKey(route.sort);
  const out = route.out ? fpl.players.find((p) => String(p.id) === route.out) : null;
  const fee = fpl.rules.sellOnFee ?? 0.5;
  const budget = out ? transferBudget({ out, bank: route.bank ?? 0, paid: route.paid, fee }) : null;
  const reported = useReported();
  // When the player out is in the planned squad, FPL's three-per-club rule can be applied for real.
  const held = out && saved?.picks.some((x) => x.id === out.id) ? saved : null;
  const result =
    out && budget
      ? replacements(fpl, out, {
          budget: budget.total,
          sort,
          n,
          includeDoubtful: route.doubtful,
          reported,
          minShare: route.regular ? REGULAR_SHARE : null,
          exclude: held
            ? (p) => blockedReason({ ...held, bank: Number.MAX_SAFE_INTEGER }, p, fpl, out.id) != null
            : undefined,
        })
      : null;
  return (
    <div className="space-y-5">
      <p className="max-w-3xl text-muted">
        Choose a player to sell. The assistant lists players in the same position you can afford, who FPL expects to be
        available and no recent report says are injured, with their form, playing time and next fixtures. It can’t see
        your FPL team, so check you’d still have at most {fpl.rules.perClub ?? 3} players from one club.
      </p>
      {held && (
        <p className="max-w-3xl font-semibold">
          {out.name} is in your planned squad, so players you already hold, and any who would break the club limit, are
          left out. The budget is still the one you enter here.
        </p>
      )}
      <PlayerPicker
        label={out ? "Change the player out" : "Player out"}
        players={fpl.players}
        onPick={(p) => go({ out: String(p.id) })}
      />
      {route.out && !out && (
        <p className="rounded-md bg-field px-3 py-3 text-muted">That player isn’t in FPL’s current player list.</p>
      )}
      {out && budget && (
        <>
          <OutSummary fpl={fpl} out={out} n={n} />
          <fieldset className="space-y-3 rounded-md border border-line p-3">
            <legend className="px-1 font-display text-xl font-semibold">Budget</legend>
            <div className="flex flex-wrap items-start gap-3">
              <PriceInput
                key={`bank-${route.out}`}
                label="Money in the bank (£m)"
                value={route.bank}
                onCommit={(v) => go({ bank: v })}
                hint="Shown in FPL’s transfers screen"
              />
              <PriceInput
                key={`paid-${route.out}`}
                label="Price you paid (£m, optional)"
                value={route.paid}
                placeholder={(out.price / 10).toFixed(1)}
                onCommit={(v) => go({ paid: v })}
                hint="For FPL’s selling price"
              />
            </div>
            <p aria-live="polite" className="num">
              Selling price <strong>{fmtPrice(budget.sell)}</strong> + bank <strong>{fmtPrice(budget.bank)}</strong> ={" "}
              <strong className="text-lg">{fmtPrice(budget.total)}</strong> to spend
            </p>
            <p className="text-sm text-muted">
              {budget.assumedPrice
                ? "Using his current price as the selling price. If his price has risen since you bought him, FPL pays you less: enter what you paid."
                : `FPL pays the price you paid plus ${Math.round(fee * 100)}% of any rise (rounded down to £0.1m), or the current price if it has fallen.`}
            </p>
          </fieldset>
          <div className="flex flex-wrap items-end gap-3">
            <SortSelect value={sort} onChange={(v) => go({ sort: v })} />
            <GameweeksSelect value={n} onChange={(v) => go({ gws: v })} />
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                className="size-5"
                checked={route.doubtful}
                onChange={(e) => go({ doubtful: e.target.checked })}
              />
              Include doubtful players
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                className="size-5"
                checked={route.regular}
                onChange={(e) => go({ regular: e.target.checked })}
              />
              Regular starters only ({Math.round(REGULAR_SHARE * 100)}%+ of minutes)
            </label>
          </div>
          <div>
            <h2 className="font-display text-xl font-semibold">
              {POSITION_NAMES[out.pos]}s up to {fmtPrice(budget.total)}
            </h2>
            <p className="mb-2 text-sm text-muted">
              {result.total} {result.total === 1 ? "player" : "players"}
              {result.total > result.rows.length ? `; top ${result.rows.length} shown` : ""}, sorted by “
              {SORTS[sort].label}”. Not listed: players FPL rules out
              {route.doubtful ? "" : ", or flags as doubtful, or the news reports injured"}
              {route.regular
                ? `, or who have played under ${Math.round(REGULAR_SHARE * 100)}% of their club’s minutes`
                : ""}
              .
            </p>
            {result.rows.length ? (
              <PlayerTable
                list={result.rows}
                n={n}
                caption={`Possible replacements for ${out.name}`}
                action={(p) => (
                  <a
                    href={toHash({ ...route, view: "compare", a: String(out.id), b: String(p.id) })}
                    className={actionLink}
                  >
                    <ArrowLeftRight aria-hidden="true" className="size-4" />
                    <span>
                      Compare
                      <span className="sr-only">
                        {" "}
                        {p.name} with {out.name}
                      </span>
                    </span>
                  </a>
                )}
              />
            ) : (
              <p className="rounded-md bg-field px-3 py-6 text-muted">
                No available {POSITION_NAMES[out.pos].toLowerCase()} costs {fmtPrice(budget.total)} or less.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function CompareView({ fpl, route, go }) {
  const n = route.gws ?? 3;
  const pick = (id) => (id ? (fpl.players.find((p) => String(p.id) === id) ?? null) : null);
  const a = pick(route.a);
  const b = pick(route.b);
  const both = [a, b];
  const from = fromGameweek(fpl);
  const runs = both.map((p) => (p ? fixtureRun(fpl.clubs[p.club], from, n) : null));
  const lines = [
    ["Price", (p) => fmtPrice(p.price)],
    ["Total points", (p) => p.points],
    ["Points per match", (p) => one(p.ppg)],
    ["Form", (p) => one(p.form)],
    ["Minutes", (p) => p.minutes],
    ["Starts", (p) => p.starts],
    ["Share of minutes", (p) => pct(minutesShare(p, fpl.clubs[p.club]))],
    ["Expected goals (xG)", (p) => (p.xg == null ? null : p.xg.toFixed(2))],
    ["Expected assists (xA)", (p) => (p.xa == null ? null : p.xa.toFixed(2))],
    ["FPL’s projected points, next gameweek", (p) => one(p.ep)],
    ["Selected by", (p) => (p.owned == null ? null : `${one(p.owned)}%`)],
    [
      "FPL availability flag",
      (p) =>
        p.chance != null
          ? `${STATUS_NAMES[p.status]}, ${p.chance}% to play`
          : p.status === "a"
            ? "No flag"
            : STATUS_NAMES[p.status],
    ],
  ];
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <PlayerPicker
          label={a ? "Change player 1" : "Player 1"}
          players={fpl.players}
          exclude={b?.id}
          onPick={(p) => go({ a: String(p.id) })}
        />
        <PlayerPicker
          label={b ? "Change player 2" : "Player 2"}
          players={fpl.players}
          exclude={a?.id}
          onPick={(p) => go({ b: String(p.id) })}
        />
      </div>
      <GameweeksSelect value={n} onChange={(v) => go({ gws: v })} />
      {a || b ? (
        <div className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <table className="w-full max-w-3xl border-collapse text-left">
            <caption className="sr-only">
              {a?.name ?? "Player 1"} compared with {b?.name ?? "Player 2"}, Fantasy Premier League figures
            </caption>
            <thead>
              <tr className="border-b-2 border-ink">
                <td />
                {both.map((p, i) => (
                  <th key={i} scope="col" className="w-2/5 px-2 py-2 align-bottom font-normal">
                    {p ? <PlayerName player={p} /> : <span className="text-muted">Choose player {i + 1}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map(([label, get]) => (
                <tr key={label} className="border-b border-line">
                  <th scope="row" className="py-1.5 pr-2 text-sm font-semibold text-muted">
                    {label}
                  </th>
                  {both.map((p, i) => (
                    <td key={i} className="num px-2 py-1.5">
                      {p ? <Stat value={get(p)} /> : null}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="border-b border-line align-top">
                <th scope="row" className="py-1.5 pr-2 text-sm font-semibold text-muted">
                  {n === 1 ? "Next fixture" : `Next ${n} gameweeks`}
                </th>
                {runs.map((run, i) => (
                  <td key={i} className="px-2 py-1.5">
                    {run && (
                      <>
                        <FixtureRun run={run} />
                        {run.difficulty != null && (
                          <span className="mt-0.5 block text-xs text-muted">
                            Average difficulty {run.difficulty.toFixed(1)}
                          </span>
                        )}
                      </>
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-md bg-field px-3 py-6 text-muted">Choose two players to compare their FPL figures.</p>
      )}
    </div>
  );
}

/** The chip planner also needs every scheduled fixture, which is in league.json. */
function Chips({ fpl, squad }) {
  const league = useSource("league");
  return (
    <>
      <ChipsView
        fpl={fpl}
        squad={squad}
        fixtures={league.data?.fixtures ?? null}
        loading={league.status === "loading"}
      />
      <FreshnessLine label="Fixtures: Fantasy Premier League, via this site's pipeline" at={league.asOf} />
    </>
  );
}

/** The slab at the top of every Fantasy view: gameweek, deadline, what's listed and the way in. */
function Dashboard({ fpl, saved, viewHref, compact }) {
  const gw = fpl?.next;
  const rules = fpl ? squadRules(fpl) : null;
  const deadline = gw?.deadline;
  const link = "inline-flex min-h-11 items-center rounded-md px-4 font-semibold";
  return (
    <Board className="space-y-4 rounded-lg p-4 sm:p-6">
      <div>
        <h1 className="page-title">Fantasy Premier League</h1>
        <p className={`mt-2 max-w-3xl text-muted ${compact ? "hidden sm:block" : ""}`}>
          Prices, ownership, points, form and fixture difficulty from Fantasy Premier League, the official fantasy game.
          These are the game’s figures, not match statistics.
        </p>
      </div>
      {fpl && (
        <>
          <div className="flex flex-wrap items-end gap-x-10 gap-y-3">
            {gw && (
              <div>
                {fpl.current && (
                  <p className="text-sm text-muted">
                    Gameweek {fpl.current.id} {fpl.current.finished ? "is finished" : "is the current one"}
                  </p>
                )}
                <p>
                  Next: <strong>Gameweek {gw.id} (FPL)</strong>
                </p>
                {deadline && (
                  <p className="text-sm text-muted">
                    Deadline <time dateTime={deadline.toISOString()}>{fmtFull(deadline)}</time>
                  </p>
                )}
                {deadline && deadline.getTime() > Date.now() && <Countdown to={deadline} />}
              </div>
            )}
            <dl className={`gap-8 ${compact ? "hidden sm:flex" : "flex"}`}>
              <div className="flex flex-col-reverse">
                <dt className="text-sm text-muted">Players listed</dt>
                <dd className="num text-3xl font-bold">{fpl.players.length}</dd>
              </div>
              <div className="flex flex-col-reverse">
                <dt className="text-sm text-muted">Your planned squad</dt>
                <dd className="num text-3xl font-bold">
                  {saved?.picks.length ?? 0}
                  {rules && <span className="text-muted"> / {rules.size}</span>}
                </dd>
              </div>
              {saved && saved.picks.length > 0 && (
                <div className="flex flex-col-reverse">
                  <dt className="text-sm text-muted">Planner bank</dt>
                  <dd className="num text-3xl font-bold">{fmtPrice(saved.bank)}</dd>
                </div>
              )}
            </dl>
          </div>
          <div className={`flex-wrap gap-2 ${compact ? "hidden sm:flex" : "flex"}`}>
            <a href={viewHref("squad")} className={`${link} bg-accent text-accent-ink`}>
              Plan my squad and transfers
            </a>
            <a href={viewHref("fixtures")} className={`${link} border border-line hover:bg-field`}>
              Fixture difficulty
            </a>
          </div>
        </>
      )}
    </Board>
  );
}

export default function FplPage({ route }) {
  const state = useSource("fpl");
  const news = useSource("news");
  const stories = useStories(news.data);
  const fplPlayers = state.data?.players;
  const reports = useMemo(() => {
    /** @type {Map<string, any>} */
    const all = new Map();
    if (!fplPlayers || !stories.length) return all;
    for (const squad of espnSquads(fplPlayers).values())
      for (const [id, r] of injuryReports(stories, squad)) all.set(id, r);
    return all;
  }, [fplPlayers, stories]);
  useTitle(titleFor(route));
  /** Filters live in the address; changing one replaces the entry so Back leaves the page. */
  const go = (patch) => window.location.replace(toHash({ ...route, ...patch }));
  const viewHref = (view) => toHash({ ...route, view });
  const title = VIEWS.find(([k]) => k === route.view)?.[1] ?? "Players";
  const planner = useSquad(state.data);
  const tabs = useRef(/** @type {HTMLElement | null} */ (null));
  useEffect(() => {
    const strip = tabs.current;
    const current = strip?.querySelector("[aria-current]");
    if (!strip || !current) return;
    const box = current.getBoundingClientRect();
    const view = strip.getBoundingClientRect();
    if (box.left < view.left || box.right > view.right)
      strip.scrollLeft += box.left - view.left - (view.width - box.width) / 2;
  }, [route.view]);
  return (
    <div className="space-y-6">
      <Dashboard fpl={state.data} saved={planner.saved} viewHref={viewHref} compact={route.view !== "players"} />
      <nav
        ref={tabs}
        aria-label="Fantasy Premier League views"
        className="-mx-4 flex overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0"
      >
        {VIEWS.map(([key, label]) => (
          <a
            key={key}
            href={toHash({ ...route, view: key, out: null })}
            aria-current={route.view === key ? "page" : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center border-b-3 px-3 font-semibold ${
              route.view === key ? "border-accent" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {label}
          </a>
        ))}
      </nav>
      <Section
        id="fpl-heading"
        title={title}
        hideTitle={route.view !== "players"}
        state={state}
        sourceLine={false}
        empty="Fantasy Premier League data isn’t available yet."
      >
        {(fpl) => (
          <Reports.Provider value={reports}>
            {route.view === "squad" ? (
              <>
                <SquadView
                  fpl={fpl}
                  route={route}
                  go={go}
                  squad={planner.squad}
                  onChange={planner.onChange}
                  onReset={planner.onReset}
                />
                <div className="mt-8">
                  <Snapshots fpl={fpl} squad={planner.squad} onChange={planner.onChange} />
                </div>
              </>
            ) : route.view === "planner" ? (
              <PlannerView fpl={fpl} squad={planner.squad} onChange={planner.onChange} />
            ) : route.view === "captain" ? (
              <CaptainView fpl={fpl} squad={planner.squad} onChange={planner.onChange} />
            ) : route.view === "chips" ? (
              <Chips fpl={fpl} squad={planner.squad} />
            ) : route.view === "fixtures" ? (
              <FixturesView fpl={fpl} />
            ) : route.view === "insights" ? (
              <InsightsView fpl={fpl} route={route} />
            ) : route.view === "assistant" ? (
              <AssistantView fpl={fpl} route={route} go={go} saved={planner.saved} />
            ) : route.view === "compare" ? (
              <CompareView fpl={fpl} route={route} go={go} />
            ) : (
              <PlayersView fpl={fpl} route={route} go={go} />
            )}
            <FreshnessLine
              label="Source: Fantasy Premier League public data, collected by this site’s pipeline every 4 hours"
              at={state.asOf}
            />
            <FreshnessLine
              label="Injury notes: recent headlines from reliable outlets (this site's news feeds), shown where FPL's flags may lag"
              at={news.asOf}
            />
          </Reports.Provider>
        )}
      </Section>
    </div>
  );
}
