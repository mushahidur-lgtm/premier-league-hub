import { CircleCheck, CircleHelp, CircleMinus, CircleX, Clock } from "lucide-react";
import { STALE_AFTER_MS, useSource } from "../lib/data.js";
import { fmtFull, timeAgo } from "../lib/format.js";
import { buildStatus, HEALTH_LABEL, overall } from "../lib/status.js";
import OfflineSettings from "./OfflineSettings.jsx";
import { Section } from "./ui.jsx";

/** A word and an icon each, so health is never told by colour alone. */
const LOOK = {
  healthy: { Icon: CircleCheck, cls: "text-win" },
  unknown: { Icon: CircleHelp, cls: "text-muted" },
  degraded: { Icon: CircleMinus, cls: "text-warn" },
  delayed: { Icon: Clock, cls: "text-warn" },
  unavailable: { Icon: CircleX, cls: "text-loss" },
};

const SUMMARY = {
  healthy: "All of the pipeline’s data is up to date.",
  unknown: "Some of the pipeline’s data has no status in the last report.",
  degraded: "The site is working, but part of the data had trouble at the last update.",
  delayed: "Some data has not been refreshed for longer than usual.",
  unavailable: "Some data is unavailable at the moment.",
};

/** What the visitor's own browser asks ESPN for: there is no pipeline date to judge, so no status is claimed. */
const LIVE = [
  "League table",
  "Scores, fixtures and results",
  "Match line-ups, events and statistics",
  "Squads and injury list",
  "Player profiles and match logs",
];

const hours = STALE_AFTER_MS.status / 3600e3;

function Badge({ health }) {
  const { Icon, cls } = LOOK[health];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold ${cls}`}>
      <Icon aria-hidden="true" className="size-4" />
      {HEALTH_LABEL[health]}
    </span>
  );
}

function Dataset({ d }) {
  return (
    <li className="min-w-0 rounded-md border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-xl font-semibold">{d.title}</h3>
        <Badge health={d.health} />
      </div>
      <p className="mt-1 text-sm text-muted">Source: {d.provider}</p>
      {d.parts.length === 0 && (
        <p className="mt-3 text-sm">The last update report says nothing about this data, so no status is given.</p>
      )}
      <ul className="mt-3 divide-y divide-line">
        {d.parts.map((p) => (
          <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2">
            <span className="min-w-0 font-semibold">{p.label}</span>
            <Badge health={p.health} />
            <span className="basis-full text-sm text-muted">
              {p.at ? (
                <>
                  Updated <time dateTime={p.at.toISOString()}>{fmtFull(p.at)}</time> ({timeAgo(p.at)})
                  {p.carried && ". Carried over from an earlier update"}
                </>
              ) : (
                "No data from the last update"
              )}
            </span>
          </li>
        ))}
      </ul>
      {d.facts.length > 0 && (
        <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
          {d.facts.map((f) => (
            <div key={f.label} className="contents">
              <dt className="text-muted">{f.label}</dt>
              <dd className="num text-right text-base">{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="mt-3 text-sm">
        <span className="font-semibold">Used by: </span>
        {d.affects}
      </p>
    </li>
  );
}

/** #/status: how fresh the site's data is, in counts and dates only. */
export default function StatusPage() {
  const state = useSource("status");
  // The loader's own message is technical; the page says what happened in words.
  const shown = state.error ? { ...state, error: "the update report didn’t load" } : state;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Data status</h1>
        <p className="mt-2 max-w-prose text-muted">
          Where this site’s information comes from and how fresh it is. Collected data is refreshed about every 4 hours,
          and counted as delayed once it is more than {hours} hours old.
        </p>
      </div>
      <Section id="pipeline-heading" title="Collected by this site" state={shown}>
        {(data) => {
          const datasets = buildStatus(data, { staleAfter: STALE_AFTER_MS.status });
          const worst = overall(datasets);
          return (
            <>
              <p className="mb-3 flex items-center gap-2 font-semibold">
                <Badge health={worst} />
                <span>{SUMMARY[worst]}</span>
              </p>
              <ul className="grid gap-3 lg:grid-cols-2">
                {datasets.map((d) => (
                  <Dataset key={d.id} d={d} />
                ))}
              </ul>
            </>
          );
        }}
      </Section>
      <section aria-labelledby="live-heading">
        <h2 id="live-heading" className="font-display text-2xl leading-tight font-semibold">
          Fetched by your browser
        </h2>
        <p className="mt-2 max-w-prose text-muted">
          These come straight from ESPN when you open a page, so they are not part of the report above. Each section
          shows when it was last updated and says so if it is showing an older saved copy.
        </p>
        <ul className="mt-2 list-inside list-disc">
          {LIVE.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </section>
      <OfflineSettings />
    </div>
  );
}
