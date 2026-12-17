# Premier League Hub

An unofficial fan site for all 20 Premier League clubs: a matchday page and match centre, live table, fixtures and
results in your timezone, club pages, squads with injury reports, player profiles and comparison, a Fantasy squad
planner, statistics, news with source credibility, search, followed clubs and players, and a "my club" theme. Successor to
[Arsenal Hub](https://github.com/mushahidur-lgtm/arsenal-hub).

Live: **https://mushahidur.gitlab.io/premier-league-hub/** · Source: [GitLab](https://gitlab.com/mushahidur/premier-league-hub)
(main) and a [GitHub mirror](https://github.com/mushahidur-lgtm/premier-league-hub).

## Screenshots

Taken by Playwright from the production build (`npm run screenshots`) with the recorded e2e fixtures. Club crests are
live from ESPN's CDN. The injury story in the squad shot is the made-up fixture story the e2e tests use for rule 3.

| League home                                                               | League home at 375 px                                                         |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| ![League home](docs/screenshots/home.png)                                 | ![League home at 375 px](docs/screenshots/home-mobile.png)                    |
| **My Football**                                                           | **My Football at 375 px**                                                     |
| ![My Football](docs/screenshots/my-football.png)                          | ![My Football at 375 px](docs/screenshots/my-football-mobile.png)             |
| **Matchday**                                                              | **Match centre**                                                              |
| ![Matchday](docs/screenshots/matchday.png)                                | ![Match centre](docs/screenshots/match.png)                                   |
| **Matches by date**                                                       | **Matches by date on a phone**                                                |
| ![Matches by date](docs/screenshots/matches-date.png)                     | ![Matches by date at 375 px](docs/screenshots/matches-date-mobile.png)        |
| **Fixture calendar**                                                      | **Fixture calendar on a phone**                                               |
| ![Fixture calendar](docs/screenshots/calendar.png)                        | ![Fixture calendar at 375 px](docs/screenshots/calendar-mobile.png)           |
| **Line-ups on the pitch**                                                 | **Club page**                                                                 |
| ![Line-ups on the pitch](docs/screenshots/lineups.png)                    | ![Club page](docs/screenshots/club.png)                                       |
| **Fantasy squad planner**                                                 | **Fixture difficulty**                                                        |
| ![Fantasy squad planner](docs/screenshots/fpl-squad.png)                  | ![Fixture difficulty](docs/screenshots/fpl-fixtures.png)                      |
| **FPL transfer planner**                                                  | **Captaincy figures**                                                         |
| ![FPL transfer planner](docs/screenshots/fpl-planner.png)                 | ![Captaincy figures](docs/screenshots/fpl-captain.png)                        |
| **Chip planner**                                                          | **Transfer planner at 375 px**                                                |
| ![Chip planner](docs/screenshots/fpl-chips.png)                           | ![Transfer planner at 375 px](docs/screenshots/fpl-planner-mobile.png)        |
| **Captaincy at 375 px**                                                   | **Chip planner at 375 px**                                                    |
| ![Captaincy at 375 px](docs/screenshots/fpl-captain-mobile.png)           | ![Chip planner at 375 px](docs/screenshots/fpl-chips-mobile.png)              |
| **Player profile**                                                        | **Compare two players**                                                       |
| ![Player profile](docs/screenshots/player.png)                            | ![Compare two players](docs/screenshots/compare.png)                          |
| **FPL transfer assistant**                                                | **Squad with an injury note from the news**                                   |
| ![FPL transfer assistant](docs/screenshots/fpl-assistant.png)             | ![Squad with an injury note from the news](docs/screenshots/squad-injury.png) |
| **Fixtures by gameweek**                                                  | **Top scorers and assists**                                                   |
| ![Fixtures by gameweek](docs/screenshots/gameweek.png)                    | ![Top scorers and assists](docs/screenshots/leaders.png)                      |
| **Team statistics**                                                       | **Position by gameweek**                                                      |
| ![Team statistics](docs/screenshots/stats-teams.png)                      | ![Position by gameweek](docs/screenshots/stats-progression.png)               |
| **Transfers and contracts**                                               | **Position by gameweek on a phone**                                           |
| ![Transfers and contracts](docs/screenshots/transfers.png)                | ![Position by gameweek on a phone](docs/screenshots/progression-mobile.png)   |
| **Data status**                                                           | **Data status at 375 px**                                                     |
| ![Data status](docs/screenshots/data-status.png)                          | ![Data status at 375 px](docs/screenshots/data-status-mobile.png)             |
| **Archive: a season's table with its notes**                              | **Archive: a club's season**                                                  |
| ![Archive table](docs/screenshots/archive-table.png)                      | ![Archive club](docs/screenshots/archive-club.png)                            |
| **Archive results at 375 px**                                             |                                                                               |
| ![Archive results at 375 px](docs/screenshots/archive-results-mobile.png) |                                                                               |
| **Offline use and saved copies**                                          | **Offline at 375 px**                                                         |
| ![Offline settings](docs/screenshots/offline-settings.png)                | ![Home while offline](docs/screenshots/offline-home-mobile.png)               |

## What's on it

**Navigation:** one strip under the header at every width: Home, Matches, Table, Clubs, Players, Statistics, Fantasy
(it scrolls sideways on a phone). Search, "my club", theme and refresh sit above it.

- **My Football** (`#/?home=mine`; `#/?home=league` for the overview): follow any number of the 20 clubs and up to
  50 players, from the clubs page, a club page, a squad, a player page or search. The view shows this gameweek's
  matches involving your clubs (live ones first), each club's position, points, goal difference, form, next match and
  latest result, a player watchlist with this season's appearances, goals and assists and ESPN's availability (plus any
  "reported injured" note from the news), and your pinned matches. News from the last 7 days about what you follow is
  ranked and says why it is there, with filters (my clubs, my players, transfers marked confirmed or reported,
  injuries, match news, analysis, league-wide); the other headlines sit under "Around the league". The home page
  opens on the league overview until you pick My Football, and then remembers your choice. Everything is stored in
  this browser only (`localStorage`, no account, nothing sent anywhere); clearing site data removes it.
- **Archive** (`#/archive?season=&view=table|results|clubs|leaders&club=&vs=`, linked from Table and Statistics):
  the 24 completed seasons from 2002-03. Per season: ESPN's final table (with its points, never recomputed, and a note
  where wins and draws do not add up to them), every result grouped by month (filter by club, and by club against a
  rival), a club's figures worked out from its results (home and away, clean sheets, runs, biggest win and defeat) with
  its finish in every season, and the top scorers and assisters where they passed a check. Each season shows how many
  results it has and what was filled or flagged, and one panel lists the coverage of all seasons and what is left out
  (matchweek numbers, team statistics, expected goals). Only the chosen season's file is loaded.
- **Matchday** (`#/matches?gw=`): one FPL gameweek, live matches first. The header gives the dates, how many matches
  are completed, live and upcoming, and previous / next. Cards show scorers and red cards (from ESPN's scoreboard, no
  extra requests), kick-off in your timezone with a countdown, and a link to the match centre. Postponed matches, and
  clubs with a blank or double gameweek, are listed. While a match is in play or about to start the scoreboard is
  fetched again every minute.
- **Matches by date** (`#/matches?view=date`): today, tomorrow, this weekend or any date, with a week strip and
  previous / next day, grouped by your own timezone. Filter by All, Live, Upcoming, Awaiting status, Completed or
  Postponed (which includes cancelled and abandoned), by followed clubs or pinned matches, and by club; the choices
  are in the address. Gameweek labels come from FPL's fixture list and a match it cannot be matched to has none.
  Browsing asks ESPN for the month being viewed (two where your day crosses a month end).
- **Latest events**: goals, red and yellow cards, half-time and full-time (from ESPN's status) across matches in play,
  filtered by type, followed or pinned matches, club or match. Substitutions and VAR notes are listed only for up to
  five pinned matches in play, and only while the list is open. Events without a real time are ordered by match minute,
  which across matches is not exact clock order.
- **Alerts** (opt-in, on the Matches page): goals, red cards, yellow cards and full time for followed clubs and pinned
  matches, shown on any page of the site and, if you turn it on, as browser notifications (permission is asked only
  when you press the button). They arrive **only while a tab of the site is open**; there is no push service. Without
  browser notifications they are only checked while the tab is visible. Most phone browsers cannot show notifications
  from a page yet, so phones get the on-page alerts. The first look at a match is silent, and an alert already given in
  one tab is not repeated in another or after a reload (it appears only in the tab that got there first) (two tabs checking at the same instant could still both show it
  on the page).
- **Table** (`#/table`) and **Clubs** (`#/clubs`): the full table with goals and form, and all 20 clubs with their
  position.
- **League home** (`#/`): table with qualification and relegation zones and each club's last five results; fixtures
  and results by gameweek (any of the 38, live / upcoming / completed filters, times in the viewer's timezone, live
  scores from ESPN); top scorers and assists; key fixtures (upcoming top-six and bottom-four meetings by the current
  table); top stories; transfers and contracts; and a "pick your club" grid. Each part says where its data came from
  and how old it is.
- **Club pages** (`#/club/<slug>`): next match with countdown, last result, table position, gaps and form, club news
  with outlet credibility, squad with availability, fixtures and results.
- **Match centre** (`#/match/<event-id>`): a scoreboard with scorers; jump buttons to each section; goals, cards and
  substitutions on each team's side of the minute; team statistics as comparisons (a figure ESPN doesn't publish is
  left out, never zero); line-ups on a pitch with names linked to player profiles (one formation per team, as ESPN
  lists it) and substitutes; ESPN's commentary (key events, or everything); head-to-head; related news. A match in
  play is labelled **LIVE** and fetched again every minute while the tab is visible.
- **My club**: stored in `localStorage`; the home page leads with its position, gaps, form and next or live match,
  and the UI takes its colour as an accent, darkened until it passes WCAG AA.
- **Player profiles** (`#/player/<espn-id>`): ESPN's photo when it has one (initials otherwise), club, position,
  shirt number, nationality, age and height; availability (ESPN plus recent injury reports); season cards by position
  (goalkeepers get saves and shots faced); charts of goals, assists, shots and shots on target over the last ten
  league appearances; the match log, with goal involvements marked; and a Fantasy panel where the player is matched to
  FPL with confidence. ESPN's match log has no minutes, so per-match minutes show "–" and aren't charted.
- **Fixture calendar** (`#/calendar?view=month|agenda&month=&date=&span=today|week|weekend|month|range&from=&to=&club=&side=&who=&show=&gw=&weeks=&gws=`):
  a Monday-first month grid (a match count per day, a selected-day list below) or an agenda (today, next seven days,
  the weekend, the month, or a custom range of up to six weeks), always the same fixtures for the same days and filters.
  Filters: one club (home or away), followed clubs, pinned matches, status (live, upcoming, completed, postponed,
  awaiting status), one FPL gameweek, and double gameweeks or gameweeks with a blank. Every match shows Fantasy Premier
  League's difficulty for both sides as numbers (never colour alone), its gameweek, and a double-gameweek note; a chosen
  club also gets its next 1, 3 or 5 gameweeks with blanks and doubles. Days follow your timezone, daylight saving
  included. A fixture ESPN still lists as postponed at its old date, while FPL has a new kick-off, is shown once, at FPL's
  date, and marked as moved. Fixtures with no date are listed apart. **Calendar file (.ics)**: the fixtures shown, or the
  rest of the season for the chosen or followed clubs, made in the browser: exact UTC times, an estimated two-hour end
  (the real length is not published, and the file says so), a stable ID per fixture
  (`plh-<season>-<home>-<away>@host`, kept when a fixture moves), venue and match-centre link when ESPN gives them.
  Postponed, cancelled and undated fixtures are left out and counted. A calendar app does not update an imported file:
  download it again after a change. Google and Outlook "add" links are deliberately not offered (the file is the
  baseline). No live polling: statuses come from ESPN's monthly list and the Matches page has live scores.
- **Compare players** (`#/compare?a=<id>&b=<id>&mode=&season=`): any two current players (same position suggested
  first), with bars from a common baseline. The default summary shows this season's totals and per-90 figures,
  availability, the last five matches and FPL value. `mode=attack|passing|defending|keeping` and `season=<year>`
  (the current season and every archived one) switch to ESPN's athlete-season statistics for both players, one
  provider per figure. Rules: per-90 rates need 450 minutes and percentages 20 attempts, ESPN's zeros for untracked
  groups show as "–", positions that differ get a warning, goalkeeping is for goalkeepers only, and past seasons are
  cross-checked against the archive's top scorers. Only players in a current squad can be picked.
- **Statistics** (`#/stats`), Premier League only, every filter kept in the address:
  - _Teams_: any of 17 season statistics (goals, possession, shots, xG and xGA per match, pass accuracy, clean sheets,
    cards…) across the clubs as a bar chart with a table view, per match or season total, this season or last;
    a club's detail with its rank on each and its home and away records.
  - _Players_: this season's leaders for goals, assists, FPL expected goals and assists, shots, minutes and more,
    per 90 optional, by club; one player's this season and last side by side.
  - _Points and position_: each club's place or points after every gameweek, up to four clubs at once.
- **Fantasy Premier League** (`#/fpl`), the fantasy game's own figures, kept apart from the ESPN data and labelled
  as FPL's; every filter is kept in the address:
  - _My squad_: a planner on a pitch. 15 players (2 goalkeepers, 5 defenders, 5 midfielders, 3 forwards), a starting XI
    and four substitutes, captain and vice-captain, FPL's formation limits, budget and three-per-club rule, with what
    is still wrong spelled out. Transfers show before and after and use FPL's selling price. Saved in this browser only
    (`localStorage`); it never connects to an FPL account. Below it, _snapshots_: up to 10 named copies of the squad,
    compared side by side (players, price changes, bank, formation, captain and FPL's next-gameweek projection),
    loaded back, or exported and imported as a JSON file (checked field by field, 100 KB limit). A copy from another
    season can't be loaded, because FPL renumbers players.
  - _Transfer planner_: up to five scenarios of several players out and in, checked together against FPL's squad
    rules, each problem with a way to fix it. You type how many free transfers you have (FPL doesn't publish it). The
    cost of each extra one (4 points, editable), the one-a-gameweek roll-over and a Wildcard or Free Hit costing
    nothing are labelled assumptions, because FPL's data doesn't state them. The projected change is FPL's for the
    next gameweek only. Nothing changes your squad until you apply a scenario.
  - _Captain_: your XI (and anyone you add) with FPL's projected points, form, share of minutes, goals, assists, xG,
    xA, next fixture and availability, ordered by whichever you choose. No score is calculated; missing figures and
    small samples (under 270 minutes) are marked. The armband changes only when you press it.
  - _Chips_: FPL's chip windows, your own ticks for the chips you have used and the gameweek you plan each for, and
    the gameweeks of a window side by side: blank and double clubs and how many matches your XI and bench have.
    Fixtures are those currently scheduled, so later blanks and doubles may not show yet.
  - _Fixtures_: every club's next five gameweeks with FPL's difficulty (number, home or away), blanks and doubles.
  - _Insights_: best by position, value, improving form, minutes, favourable fixtures and availability concerns, each
    with how it is worked out. Statistics, not predictions.
  - _Players_: price, ownership, total points, form, share of minutes and the next 1, 3 or 5 gameweeks' fixtures
    with FPL's difficulty (1–5, the number always shown; blank and double gameweeks as FPL has them), by position,
    club and price, sortable.
  - _Transfer assistant_: pick the player to sell; enter the money in the bank and, optionally, what you paid
    (FPL's selling price keeps half of any rise, rounded down to £0.1m). It lists same-position players you can
    afford whom FPL expects to be available and no recent report says are injured (doubtful ones on request;
    regular starters only, 60 %+ of their club's minutes, on request), sorted by the figure you choose. It can't
    see your FPL team, so it reminds you of the three-per-club limit instead of pretending to check it.
  - _Compare_: any two FPL players side by side, including FPL's xG, xA and projected points.
- **Search** (`#/search?q=&type=`) across clubs, players (all 20 squads), the season's fixtures (by club, pairing or
  gameweek number) and stories, with a filter for each kind. Results can be followed, and link to the club,
  statistics, player, comparison or gameweek page. Press **/** anywhere to jump to the box; the up and down arrows
  move through results, and the result count is announced once typing settles.
- **Light and dark themes**: follows the device, or pick one with the header button (device → light → dark,
  remembered in `localStorage`, applied before first paint). Every colour, club accent and chart passes WCAG AA
  in both; crests switch to ESPN's dark-background versions where ESPN has one.
- **New-version notice**: GitLab Pages caches files for 10 minutes and its headers can't be changed, so a visitor
  can be served an older page just after a deploy. Each build writes `version.json`; the site checks it uncached
  and offers a Reload when a newer build is live.

**Data status** (`#/status`, linked from the footer): for each set of data the site collects (news; gameweeks, form and
leaders; Fantasy players; season statistics), its source, when each part was last updated, whether it is healthy,
delayed (over 10 hours old), degraded (carried over, or some feeds, squads or clubs failed) or unavailable, a few
counts, and which pages use it. It reads one file, `meta.json`, and takes only numbers, dates and flags from it, so no
feed address or error message reaches the page. ESPN data the browser fetches itself is listed without a status.
For developers, `plhDiagnostics()` in the console shows request, cache and failure counters, and
`plhDiagnostics.reset()` clears the provider and saved-copy counters.

**Installable and offline** (Phase 5). The site has a web app manifest (own icons: a pitch's centre circle on the
site's green; 192, 512 and maskable 512 px, drawn by `scripts/make-icons.mjs`, no league or club mark) and a small
hand-written service worker, `src/sw/sw.js`, built to `<base>sw.js` with the build id and file list filled in. It
keeps the app shell (page, scripts, styles, latin fonts, manifest, one icon) so the site opens offline, and nothing
else: data files, `version.json`, ESPN requests and crests pass straight through, so a saved answer is never mistaken
for a fresh one. A new build installs in the background and waits; the "new version" bar's Reload button switches to it,
so a match page is never replaced unasked. Offline, a bar says so, every section is labelled "saved copy" with when it
was saved, and a saved score is never drawn as live (an in-play match from a saved copy loses its LIVE state). On
**Data status** you can install the site (a button where the browser offers one, steps where it does not) and clear the
saved copies: that removes only Cache Storage entries named `plh-*` and the saved provider answers, never your club,
follows, pins, alerts, theme or Fantasy data. Mobile notifications use the worker's `showNotification`; a tap opens
the match. On iPhone this needs the site added to the Home Screen first. With no service worker support the site is
an ordinary website.

## Commands

| Command                          | What it does                                                                        |
| -------------------------------- | ----------------------------------------------------------------------------------- |
| `npm run dev`                    | Dev server                                                                          |
| `npm run build`                  | Production build to `dist/`                                                         |
| `npm run preview`                | Serve the build at `/premier-league-hub/`                                           |
| `npm test`                       | Vitest unit tests                                                                   |
| `npm run lint`                   | ESLint (including React hooks rules)                                                |
| `npm run audit:prod`             | Fail on high/critical advisories in shipped dependencies (CI)                       |
| `npm run deps:check`             | Full audit, then `npm outdated` (monthly; exit 1 = something to review)             |
| `npm run typecheck`              | TypeScript check of every `// @ts-check` file (no emit)                             |
| `npm run format:check`           | Prettier check (`npm run format` to fix)                                            |
| `npm run e2e`                    | Playwright (Chromium; 375 to 1440 px; axe), local only                              |
| `npm run e2e:record`             | Re-record the e2e fixtures from the live APIs                                       |
| `npm run screenshots`            | Retake `docs/screenshots/*.png` and the Open Graph image `public/og.png`            |
| `node scripts/fetch-data.mjs`    | Fetch news feeds and squads into `public/data/`                                     |
| `node scripts/build-archive.mjs` | Build the historical archive from ESPN into `public/data/archive/` (once; see Data) |
| `npm run check`                  | Lint, typecheck, unit tests, build and format check                                 |
| `npm run smoke`                  | Check the live site's build and data files (CI runs it after each push)             |

Before every commit: `npm run check`.

## Data

**Live from the browser:** ESPN's `site.api.espn.com` standings, scoreboard, club schedules, rosters and match
summaries, which all send CORS headers. Requests for the same data are shared, answers are memoised for 30 s, and the
last good copy of each source is kept in `localStorage` (versioned, pruned, with a maximum age per kind from one day
for the scoreboard to 14 days for a match summary). A failed refresh, or an empty table, squad or news answer, shows
the saved copy marked as stale rather than an empty page. Slow-moving data is stale-while-revalidate: a saved table
under 5 minutes old, news under 15 minutes or a squad under 30 minutes is shown as current with no request; scores,
schedules and match pages are always refetched. Refresh and the 10-minute auto-refresh always fetch. Months of the
scoreboard, used by the date view, are never saved in the browser. Alert choices (`plh-notify-v1`) and the keys of
alerts already given (`plh-notified-v1`, 48 hours, no text) are kept in this browser only.

**From the pipeline:** `scripts/fetch-data.mjs` (Node 22, no dependencies) fetches each club's BBC Sport, Guardian and
Sky Sports feeds plus three league-wide feeds (57 in all) and the 20 ESPN squads. It parses RSS and Atom,
de-duplicates, tags each story with clubs and players, and writes three same-origin files:

- `data/news.json`: `{ generatedAt, outlets, items[] }`, each item with `id`, `title`, `link`, `date`, `image`,
  `excerpt`, `author`, `outlet`, `clubs` (slugs), `players` (ESPN ids) and `also` (near-identical copies from other
  feeds). Last 14 days, at most 800 items.
- `data/meta.json`: `generatedAt`, `durationMs`, `counts` (`feeds`, `feedsOk`, `rawItems`, `items`, `rostersOk`,
  `players`, `itemsWithPlayers`), and per-source status lists `feeds[]` (`club`, `outlet`, `ok`, `status`,
  `items`, `ms`) and `rosters[]` (`club`, `ok`, `players`), plus `league`, `stats` and `fpl` summaries (`asOf`, `missing`, `carriedOver`, and `stats.gaps`, the club seasons
  ESPN gave no figures for), which the data status page shows.
- `data/fpl.json` (read only by the FPL page): FPL's pickable players (price in tenths of £1m, ownership, points,
  points per match, form, minutes, starts, status, chance of playing, news, xG, xA, projected points, and the ESPN
  id and name where the player is matched: a profile link, and the injury cross-check against headlines, goals and
  assists), the season, FPL's chip windows, each club's matches played and next six gameweeks' fixtures
  with FPL's difficulty, the current and next gameweek with its deadline, and the squad rules from FPL's settings (size, budget, club limit, formation limits and how many free transfers can be saved). The chip planner's blank and double gameweeks
  come from `league.json`, which has every fixture. `season` is not an FPL field: it is worked out from the earliest
  gameweek deadline (July onwards counts as the new season), so saved squads can tell one season's player ids from
  another's.
  Built from the two FPL responses league.json already fetches (no extra requests). If they can't be used, the live
  file is carried over unchanged (`carriedOver: true`, its own `asOf`); it never stops the news deploy.
- `data/stats.json` (read only by the Statistics page): ESPN's season team statistics for this season and last, from
  ESPN's core API (one small request per club and season, trimmed to the 22 figures shown), and this season's
  player figures from the squads with FPL minutes, expected goals and expected assists. A club that wasn't in the
  league that season is `absent`; a figure ESPN doesn't record, or reports as 0 where 0 is impossible over a season
  (possession, passes, shots…), is `null`. Parts carry over from the live file or are listed as missing, like
  league.json.
- `data/league.json`: gameweeks 1–38 and all 380 fixtures from the official **Fantasy Premier League** data (the only
  source of gameweek numbers; it has no CORS, so only the pipeline can read it), each club's last five league results
  derived from FPL's finished fixtures, and the goals and assists leaders from ESPN (top ten plus ties). Each part has
  its own date in `asOf`. If a source fails, that part is carried over from the live file with its older date
  (`carriedOver`) or listed in `missing`; it is never guessed, and it never stops the news deploy. The browser asks
  ESPN's scoreboard for the selected gameweek's days and shows ESPN's live score and match centre for each fixture
  ESPN lists; the rest are shown from FPL, unlinked. It also holds `minutes`: FPL minutes and starts per ESPN player
  id, matched inside each club by strict name rules only (full name, surname, last word of FPL's surname, or FPL's
  short name, each unique in both squads). A player without a match has no entry, so the site shows his minutes as
  unavailable rather than 0 (547 of 603 matched on 2026-11-20).

- `data/archive/index.json` and `data/archive/<year>.json` (the Archive page; **built once, never in the 4-hourly run**,
  see below): one file per completed season (15 to 18 KB, about 4.4 KB gzipped), holding ESPN's table, the 380 results, top
  scorers and assisters where they passed a check, and the season's own `coverage` and `flags`; the index lists the
  seasons with each club's finish in each (so a club's history needs no season files).

**The archive.** `scripts/build-archive.mjs` builds it from ESPN: per season the final table
(`standings?season=`), twelve months of the scoreboard (with `limit=200`; a month that fills the limit is refused),
the club schedules only when the scoreboard lacks matches (each must agree with the scoreboard wherever both have a
match), and ESPN's goals and assists leaders. A full build is 336 requests in about 4 s (plus 20 per season that needs
a schedule fill). The rules come from the coverage audit in `PLAN.md` (Version 4, Phase 6): full-time events only,
one per home and away pair (ESPN sometimes lists a match twice under two season slugs, and keeps stale postponed
copies of replayed fixtures), and ESPN's table shown as given with a flag wherever the results or the points do not add
up to it. **Not archived:** team statistics (possession is 0 in 23 of 24 seasons and the rest disagrees with a second
source), matchweek numbers (ESPN has none for past seasons), expected goals, and seasons before 2002-03. A leaders list
is kept only if no player has more goals than a season has games and the top scorer agrees with the Golden Boot list
(wrong in 2006-07 and 2011-12, empty for 2020-21). The regular run only _carries over_: it takes the season files already
in `archive-data/` or `public/data/archive/`, else the ones the live site serves, and lists any it cannot get as
`missing`; it never rebuilds them. `ARCHIVE_BUILD=missing` (a manual pipeline) builds the absent seasons.
Validated by `validateArchiveSeason` and `validateArchiveIndex` before anything is written.

`meta.json` also carries `status` (`ok` or `degraded`) and `problems`. A failed feed or squad is recorded there
as `ok: false` (the public file carries no feed addresses and no error text; those are only in the run log, and the
validator rejects a `url` or `error` field) and the run still deploys. Below a floor (fewer than half the feeds, or
fewer than 100 stories) the pipeline writes nothing and exits non-zero, so the `pages` job fails and GitLab keeps the
site that is live. Both files are checked by `scripts/lib/validate-data.mjs` (structure, known clubs and outlets,
no addresses or credential-like text) before they are written. Both are generated in CI and git-ignored.

`npm run smoke` checks the deployed files with the same validators. **Broken** (exit 1): the wrong build, a file that
should be there and isn't, a failed schema check, fewer than 100 stories, or data not refreshed for 24 hours.
**Degraded** (exit 2, a CI warning): carried-over or missing parts, a degraded pipeline run, data over 10 hours old, or
a file the run never wrote because its source failed. It runs after pushes and after scheduled refreshes (about 18 s each).

## Compression

GitLab Pages doesn't compress responses itself; it sends a precompressed copy when one sits beside the file. The
`pages` job runs `scripts/precompress.mjs` after the build, writing a gzip (`.gz`) and a Brotli (`.br`) copy of
every text file over 1 KB (HTML, JS, CSS, JSON, SVG); fonts and images are already compressed. On 2026-11-20 that
took the site's text from 907 KB to 178 KB with Brotli (main script 258 KB → about 75 KB).

## CI minutes budget

GitLab Free gives 400 compute minutes a month. The target is under 300, leaving headroom. Playwright never runs in CI.

Measured on 2026-11-19 and 20 (push: Phase 7, with typecheck, the dependency audit and the league data; scheduled:
Phase 5, before the league data, which adds about 3 s of fetching):

| Pipeline                       | Jobs           | Measured                          | Budgeted as |
| ------------------------------ | -------------- | --------------------------------- | ----------- |
| Push to `main`                 | `test`+`pages` | 66 s + 31 s (pipeline 3092042523) | 2 min       |
| Scheduled refresh (pages only) | `pages`        | 31 s (pipeline 3091321718)        | 1 min       |

The budget rounds up generously for cache misses, slow runners and feeds that hit the 15 s timeout. Pushes also run
the `smoke` job after the deploy (no install, a few requests): budget 1 more minute, so **3 minutes a push**.

| Schedule          | Runs a month (× 30.4 days) | Scheduled minutes | Left for pushes (of 300) | Pushes that allows |
| ----------------- | -------------------------- | ----------------- | ------------------------ | ------------------ |
| Every 2 hours     | 12 × 30.4 = 365            | 365               | none                     | over budget        |
| Every 3 hours     | 8 × 30.4 = 243             | 243               | 57                       | ~28                |
| **Every 4 hours** | **6 × 30.4 = 183**         | **183**           | **117**                  | **~58**            |
| Every 6 hours     | 4 × 30.4 = 122             | 122               | 178                      | ~89                |

**Choice: every 4 hours** (cron `0 */4 * * *`, America/Toronto: 00:00, 04:00, 08:00, 12:00, 16:00, 20:00). It keeps
news under four hours old and left room for about 58 pushes a month (about 39 with `smoke`). Every job is budgeted at a full minute or more, so
the real use is lower: 183 budgeted scheduled minutes plus, say, 30 pushes × 3 = 90 is about 273 a month.

## Dependencies

- `package-lock.json` is committed and CI installs with `npm ci`, so every build uses the locked versions.
  `.npmrc` records new dependencies at their exact version and refuses Node versions outside `engines`.
- CI's `test` job runs `npm run audit:prod`: a high or critical advisory in a dependency that ships to the site
  stops the push pipeline before `pages`. Scheduled refreshes skip `test`, so they keep deploying news meanwhile.
- Once a month, or when an advisory appears: `npm run deps:check` (full audit plus `npm outdated`). Upgrade one major
  at a time, in its own commit, after lint, typecheck, unit tests, build and `npm run e2e` pass. There is no update
  bot: GitLab is the primary repository and the GitHub mirror only receives pushes.

## Architecture decisions

- **The worker saves the shell only.** A cached `league.json` or scoreboard handed back by a worker would look like a
  fresh network answer to the app, which then drops its "saved copy" labels. So data, `version.json` and every other
  origin go straight to the network, and the app's own last-good copies (labelled, with their time) are what show
  offline. `data/meta.json` and `version.json` can never be cached, or the status page and the new-version bar
  would lie. A shared origin (every `mushahidur.gitlab.io` project) means every cache is named `plh-*` and cleanup
  only deletes those. Verified in a real browser: first install, update, offline boot, cleared copies, no support
  (`tests/e2e/pwa.spec.js`), plus the worker file itself against a fake scope (`tests/unit/sw.test.js`).

- **Two loud elements.** A charcoal scoreboard slab (`.board` in `index.css`, the same in both themes, re-pointing the
  colour tokens so anything inside stays AA) and the turf pitch (`components/Pitch.jsx`, used by line-ups and the
  squad planner). Everything else stays flat.
- **Fantasy rules come from FPL.** `lib/squad.js` checks a squad, or several transfers made together, against the
  settings in `fpl.json`; if any rule is missing, nothing is ever called valid. What FPL's data doesn't say (the
  points cost of a transfer, what a chip does, which chips a manager has used) is typed in by the visitor or labelled
  as an assumption, and no captaincy or transfer score is invented.
- **Hash routing** (`#/`, `#/club/<slug>`, `#/match/<id>`, `#/search?q=`), parsed in `src/lib/route.js`, so any route
  survives a refresh on GitLab Pages without a 404 fallback. Every route but home is lazy-loaded; the main chunk is
  about 96 KB gzipped (budget 150 KB).
- **One club config.** Everything club-specific (ESPN id, slug, names, curated colours, aliases, verified feeds) is in
  `src/config/clubs.js`; a unit test fails if any other file in `src/` names a club. ESPN data is matched by
  `espnId`, never by abbreviation.
- **No CORS relays and no `/teams/:id`.** The browser calls only ESPN endpoints that send CORS headers; news comes
  from the pipeline as same-origin JSON. This removes the rate-limit and outage risk of public relays and rss2json
  that Arsenal Hub had.
- **JavaScript with JSDoc and `// @ts-check`** in `src/lib` and `src/config`, not TypeScript, so Arsenal Hub's modules
  and tests ported straight across. Dependency majors match Arsenal Hub (React 18, Vite 6, Tailwind 4), except Vitest, which is on 5 for its
  security fixes.
- **One `useSource(key)` hook per data section**, backed by keyed loaders and a keyed last-good-copy cache. Each
  section renders the same `Section` component, which has loading, empty, stale and error (with Try again) states and
  a "Source · updated …" line. For news, "updated" is the pipeline run, not the browser fetch.
- **Player tagging in the pipeline**, against all 20 squads: a full name tags anywhere; a surname needs the story to
  be tagged with that player's club and must be unique there. Never a bare surname across clubs.
- **Injury consistency (rule 3).** A recent headline from a reliable outlet that names a squad player with injury
  wording shows "Reported injured · outlet · time" on that player, and the squad never says "all fit". ESPN's empty
  list is described as "ESPN lists no injuries or suspensions. Its list can lag club news."
- **Transfers** are a simplified feed: "Confirmed" only for completion wording from a reliable outlet with no hedge,
  otherwise "Reported". Manager news, finances, fan pieces, live blogs and newsletters are left out.
- **Statistics are checked against each other and labelled by source.** Points and position after each gameweek
  are derived from FPL's results (points, goal difference, goals scored; clubs level on all three share a place,
  no tie-break is guessed); the derived table and the derived clean sheets are unit-tested to equal ESPN's for all
  20 clubs. Team xG is ESPN's average per match; player xG and xA are FPL's. Progression, home/away records and the
  player tables cover this season only; team statistics also cover last season. Charts are plain SVG drawn at
  their container's real width, with a validated four-colour order, marker shapes, direct labels and a table view.
- **Player figures never show a gap as 0.** Season totals come from ESPN's squad statistics (one source and season
  for every player, so comparisons are like for like), the match log from ESPN's game log, minutes from FPL. A
  figure the source doesn't give is "–" with "not available" for screen readers; per-90 figures are derived and
  marked, and only shown from 90 minutes. No photo URL is guessed: ESPN has headshots for few players.
- **Gameweeks are FPL's, labelled as such.** ESPN has no gameweek numbers, so the selector uses Fantasy Premier
  League's rounds. A postponed match sits in the round FPL moves it to, or under "Awaiting a new date"; no number is
  ever inferred. "Key fixtures" is a stated rule (top-six or bottom-four meetings by the current table), not an opinion.
- **Fantasy Premier League is its own integration.** FPL sends no CORS headers, so only the pipeline reads it, and
  it writes its own file (`fpl.json`), parsed by its own module (`src/lib/fpl.js`) for its own page. The assistant
  ranks by figures you can see and choose (form, points, points per match, fixture difficulty, share of minutes,
  price, ownership), never an invented score. Per-player history (`element-summary`, one request per player) is not
  fetched: 672 requests per run for data the assistant doesn't need.
- **Follows are local and bounded.** `plh-follows-v1` holds club slugs, ESPN player ids with the last-seen name and
  club, and the chosen home view; it is checked field by field and shared across tabs. The "my club" key is unchanged
  and that club counts as followed. A slug no longer in `clubs.js` is kept and shown as unavailable.
- **News ranking is a formula, not a model** (`src/lib/personal.js`): the story's relevance (freshness, outlet tier,
  category, coverage), doubled for a followed player, raised by half for a followed club, and cut to a quarter for a
  round-up naming more than four clubs; ties go to the newer story. The dashboard reuses the league's data files and
  asks ESPN for one squad per club that has a followed player.
- **Accent colours** are computed (`src/lib/accent.js`): a club's primary colour is darkened until it reaches 4.5:1
  on the page and on its own tint; raw club colours are decoration only. Tested for all 20 clubs.
- **Crests** come from ESPN's CDN resized by its image combiner (`src/lib/crest.js`): about 4 KB per crest instead of
  a 36 KB, 500 px original. No Premier League logo or wordmark anywhere.
- **E2E tests are local only**, against the production build, with every request answered from recorded fixtures
  and the clock pinned to the recording time; axe (WCAG 2.1 AA) on every main route at 1440, 1280, 1024, 768, 390 and
  375 px.
- **Generated data is never committed**, and neither are scratch files, HTTP dumps or anything with IPs or tokens.

The full decision log, including corrections to the original brief, is in [PLAN.md](PLAN.md).

## Disclaimer

Unofficial fan site, not affiliated with the Premier League or any club. Data from ESPN; Fantasy prices, gameweek numbers and
fixture difficulty from Fantasy Premier League; news links to the original outlets. MIT licensed (see [LICENSE](LICENSE)).
