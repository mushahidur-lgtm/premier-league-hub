import { CLUBS } from "../config/clubs.js";
import { useSource } from "../lib/data.js";
import { ordinal } from "../lib/format.js";
import { ClubGrid, LeagueTable } from "./blocks.jsx";
import { FollowClubButton } from "./FollowButtons.jsx";
import { FormMini, FreshnessLine, Section } from "./ui.jsx";

const FORM_SOURCE =
  "Form: last five league results from Fantasy Premier League's fixture list, via this site's pipeline";

/** The full league table on its own page (#/table). */
export function TablePage({ myClub }) {
  const standings = useSource("standings");
  const league = useSource("league");
  return (
    <div className="space-y-6">
      <h1 className="page-title">Premier League table</h1>
      <Section id="table-heading" title="Standings" state={standings} empty="The table isn’t published yet.">
        {(data) => (
          <>
            {data.season && <p className="mb-2 text-sm text-muted">{data.season}</p>}
            <LeagueTable rows={data.rows} highlight={myClub?.espnId ?? null} form={league.data?.form ?? null} goals />
            {league.data?.form && <FreshnessLine label={FORM_SOURCE} at={league.data.formAt} />}
          </>
        )}
      </Section>
      <p>
        <a href="#/archive" className="inline-flex min-h-11 items-center font-semibold text-accent underline">
          Past seasons: tables, results and top scorers since 2002-03
        </a>
      </p>
    </div>
  );
}

/** Every club (#/clubs), with its current position, points and form when those have loaded. */
export function ClubsPage({ myClub }) {
  const standings = useSource("standings");
  const league = useSource("league");
  const rows = new Map((standings.data?.rows ?? []).map((r) => [r.id, r]));
  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Clubs</h1>
        <p className="mt-2 text-muted">All 20 clubs. Open one for its fixtures, squad, injuries and news.</p>
      </div>
      <Section id="clubs-heading" title="Positions and form" state={standings} empty="The table isn’t published yet.">
        {() => (
          <>
            <ClubGrid
              clubs={CLUBS}
              detailed
              action={(c) => <FollowClubButton club={c} compact={myClub?.slug === c.slug} />}
              meta={(c) => {
                const r = rows.get(c.espnId);
                const form = league.data?.form?.[c.slug];
                return (
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-normal text-muted">
                    {r?.rank != null && (
                      <span className="num text-base">
                        {ordinal(r.rank)}
                        {r.pts != null && `, ${r.pts} pts`}
                      </span>
                    )}
                    {form?.length > 0 && <FormMini entries={form} />}
                    {myClub?.slug === c.slug && <span className="font-semibold text-accent">Your club</span>}
                  </span>
                );
              }}
            />
            {league.data?.form && <FreshnessLine label={FORM_SOURCE} at={league.data.formAt} />}
          </>
        )}
      </Section>
    </div>
  );
}
