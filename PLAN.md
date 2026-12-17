# PLAN.md

Living plan for Premier League Hub. Tick items as they're done; record decisions and prompt corrections here.

## Scope (version 1)

- **League home** (`#/`): live table (form, GD, qualification/relegation zones), this gameweek's fixtures/results in the
  viewer's timezone, top stories across the league, "pick your club" entry point.
- **Club pages** (`#/club/<slug>`, all 20): next match + countdown, last result, table position + form, club news with
  source credibility, squad with availability, fixtures and results.
- **Match centre** (`#/match/<event-id>`): lineups, formation pitch, events, team stats.
- **My club**: picker stored in `localStorage`; home leads with that club; UI takes its colours as an accent (AA
  contrast).
- **Search** (`#/search?q=`) across clubs, players and stories.
- Footer disclaimer (unofficial; data from ESPN; news links to original outlets).

Not in v1: club history, women's teams, fan predictions, full transfer tracker (Phase 4 adds a simplified one),
accounts/backend, Premier League logo or wordmark.

## Folder structure (target)

```
.gitlab-ci.yml                Phase 1
scripts/fetch-data.mjs        Phase 1: news pipeline (Node 22, no deps)
public/data/                  generated: news.json, meta.json (git-ignored)
src/
  main.jsx, App.jsx           shell, hash router, lazy routes
  index.css                   Tailwind + theme tokens (club accent via CSS variables)
  config/site.js              BASE path, site name
  config/clubs.js             Phase 1: 20 clubs (ESPN id, slug, names, colours, crest, verified feeds)
  lib/                        pure, @ts-check: route, net, cache, validate, errors, parsers, news, sources,
                              standings, format, pitch, storage, availability (Phase 2 ports)
  components/                 Phase 3: ui primitives, home, club, match, search, pitch
tests/
  unit/                       Vitest
  e2e/                        Phase 3: Playwright + recorded fixtures (local only)
```

## Data flow

```
Browser --fetch (CORS)-------> site.api.espn.com: schedule / standings / roster / summary
   |                           shared in-flight requests -> 30 s memo -> last-good copy in localStorage
   +--fetch (same origin)----> data/news.json, data/meta.json
                                  ^
GitLab CI `pages` job (push + schedule): node scripts/fetch-data.mjs
   -> fetch each club's RSS/Atom feeds -> parse -> de-dupe -> tag clubs/players -> write JSON -> vite build -> Pages
```

## Phases

### Phase 0: plan and scaffold

- [x] Read Arsenal Hub README, `src/lib` list, `package.json`
- [x] Write `PLAN.md` and `CLAUDE.md`
- [x] Scaffold Vite + React 18 + Tailwind v4 + ESLint + Prettier + Vitest; MIT LICENSE; `.gitignore`
- [x] `npm run lint && npm test && npm run build` pass locally
- [x] Local git repo with initial commits
- [x] Install `glab` and sign in (done via `glab auth login --device`)
- [x] `glab repo create premier-league-hub --public`, add remote, push (no deploy). Repo: https://gitlab.com/mushahidur/premier-league-hub; Pages URL will be https://mushahidur.gitlab.io/premier-league-hub/

### Phase 1: data pipeline and deploy

- [x] `src/config/clubs.js` for all 20 clubs (ESPN ids from the `eng.1` teams list; crest URL; colours)
- [x] Check every candidate feed URL (BBC, Guardian, Sky, league-wide); keep working ones, record results in `clubs.js`
- [x] `scripts/fetch-data.mjs` (no deps; RSS/Atom parser; de-dupe; club tagging; `news.json` + `meta.json`) + tests
- [x] `.gitlab-ci.yml` (test → deploy, `pages` job, node_modules cache on lockfile, no Playwright)
- [x] Placeholder page reads `data/meta.json`; first deploy (**ask first**)
- [x] Measure pipeline duration; compute schedule interval for < ~300 min/month; write the arithmetic in README
      (push 53 s, scheduled 27 s; every 4 hours chosen)
- [x] Create pipeline schedule, America/Toronto (**ask first**): id 4568716, `0 */4 * * *`, ref `main`. A manual run
      (pipeline 3090966094) ran only `pages`, 26 s, 57/57 feeds, and the live `meta.json` updated.
- [x] Verify Pages URL loads, routes survive refresh, `data/news.json` is served (57/57 feeds, 419 stories from CI;
      GitLab's runners are not blocked by Sky)

#### Phase 1 feed check (2026-11-19)

| Source                              | Result                                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- |
| BBC Sport team feeds                | 20/20 work. Bournemouth is `afc-bournemouth`, Brighton is `brighton-and-hove-albion`.           |
| Guardian team feeds                 | 20/20 work. Brighton is `brightonfootball`; Villa redirects to `aston-villa`.                   |
| Sky Sports team feeds (`/rss/<id>`) | 14/20 clubs. None for Bournemouth, Brentford, Brighton, Coventry, Hull or Nottingham Forest.    |
| League-wide                         | BBC Premier League (51 items), Guardian Premier League (20), Sky Premier League (`/rss/11660`). |

Sky started returning 403 to this machine (every Sky URL, homepage included) after a bulk scan of feed ids
11600–11719, so the scan tripped a rate limit. The Sky feeds stay in `clubs.js`; `meta.json` shows whether they work
from GitLab's runners. Never scan feed ids in bulk again. (Update, Phase 4: the block lifted; Sky answered 57/57
feeds from this machine on 2026-11-19.) The pipeline fetches 57 feeds, 6 at a time, with a 15 s
timeout and an identifying user agent.

Phase 1 decisions:

- **Pipeline layout:** `scripts/fetch-data.mjs` (IO only), `scripts/lib/feed-parser.mjs` (regex RSS/Atom parser ported
  from Arsenal Hub's `feeds.js`, which needs DOMParser) and `scripts/lib/news.mjs` (club tagging, de-dupe, 14-day
  window, 800-item cap). The pure parts are unit-tested.
- **Failure policy:** a failed feed is recorded in `meta.json` and never fails the build. The job fails only if every
  feed fails, so a network outage can't deploy empty news over good news.
- **Club tagging** uses whole-word, case-sensitive aliases from `clubs.js`. A test bans ambiguous words ("City",
  "United", "Palace", "Forest", "Bees"). A story from a club's own feed is always tagged with that club.
- **Players:** `players: []` on every item until Phase 4 (tagging needs the 20 squads).
- **Colours** are curated, not ESPN's (ESPN has Brighton `0606fa`, Coventry `87cced`). Abbreviations use the usual
  MCI/MUN where ESPN says MNC/MAN, so match ESPN data by `espnId`, never by abbreviation.
- **Scheduled runs skip the `test` job**; they only refresh data and redeploy.

### Phase 2: shared code

- [x] Port team-agnostic `lib/` modules + tests from Arsenal Hub, parameterised by club
- [x] Nothing in `src/` mentions Arsenal except `clubs.js`; ported tests pass (enforced for every club by
      `tests/unit/no-club-names.test.js`; 328 unit tests; main chunk 47 KB gzip, nothing imports `lib/` yet)

#### Phase 2 port map

| Arsenal Hub module                                                        | Here                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| errors, cache, validate, format, pitch, refresh, lazy, hero, availability | As is                                                                                                                                                                                                                          |
| diagnostics                                                               | Proxy/circuit/fallback counters removed; console helper is `plhDiagnostics()`                                                                                                                                                  |
| storage                                                                   | Guarded helpers + `usePersistentState` kept; `plh-` keys; new `useMyClub` (validated slug). Bookmarks, watchlist, predictions, recents, archive dropped                                                                        |
| parsers                                                                   | `parseEvent(e, teamId)` / `parseSchedules(jsons, teamId)`: `ars` → `team`; no team id = league-wide (team/opp/isHome/result null). `parseTeam` removed (rule 1). Friendlies detected generically                               |
| standings                                                                 | `tableGaps(rows, espnId)` for any club, plus `safety`/`inDrop` (relegation line, full 20-club table only)                                                                                                                      |
| net                                                                       | No CORS proxies (rule 2), so no circuit breaker or proxy-first; dedupe, 30 s memo, 502–504 retry, 429 backoff kept. Overall budget 8 s                                                                                         |
| sources                                                                   | `TIERS`, `outletForUrl` over `clubs.js` OUTLETS; league-wide reporters only. No rss2json, TEAM_ID or Arsenal feed list                                                                                                         |
| news                                                                      | Reads pipeline items (`parseNewsFile`); categories, credibility and story grouping kept; `scope` → `clubs`; filters/ranking take a club slug. Club words built from `clubs.js`                                                 |
| data                                                                      | Rewritten: per-club URL builders, keyed loaders (`schedule:<id>`, `roster:<id>`, `standings`, `scoreboard`, `summary:<id>`, `news`), keyed last-good-copy cache, generic `useSource(key)` hook, `refreshAll`, `useAutoRefresh` |
| feeds, history, playerstats, transfers, route                             | Not ported: feeds are parsed by the pipeline; history and player stats are out of v1; transfers is Phase 4; `route.js` here already covers v1                                                                                  |

Phase 2 decisions:

- **`useSource(key)` replaces `useHubData`.** One hook per data section, so each section has its own loading, empty,
  stale and error state plus `source` and `savedAt`. Requests for the same key are shared across components; a
  forced reload (`refreshAll`) wins over an older, slower response; a failed refresh keeps the last good copy, marked
  stale. Cache checks and max ages are looked up by key kind, so every club's schedule is sanitised.
- **Story grouping stays in the browser.** The pipeline only folds near-identical copies (`also`); grouping by event
  across outlets needs the categories. Stories tagged with disjoint clubs never merge.
- **ESPN scoreboard** (`eng.1/scoreboard`, for the home page gameweek) checked 2026-11-19: `Access-Control-Allow-Origin: *`.
- **`// @ts-check`** heads every `src/lib` file, but there is no type-check step; ported modules are only loosely
  typed (JSDoc on new and changed exports).

Tests dropped in the port, and why:

- Proxy fallback, proxy-first, circuit breaker, `skipDirect`/`proxy:false`, the shared 5 s proxy budget and the
  fallback log (`net.test.js`, `fetching.test.js`): the proxies are gone.
- RSS/rss2json/ESPN-news parsing (`news.test.js`, `validation.test.js`): feeds are parsed by the pipeline, whose
  parser has its own tests in `pipeline.test.js`. `fetchFeed`/`arsenalNews` loader tests: replaced by `data.test.js`.
- arsenal.com-as-official and `isArsenalRelevant`: no club site feeds; the pipeline tags clubs.
- `fanTalk`, bookmarks, followed players, transfer watchlist, predictions, recents, news archive: features not in v1.
- `parseTeam`, player statistics, club history, women's team separation, transfer stepper: modules not ported.
- The `useHubData` hook tests: rewritten against `loadSource`/`useSource` in `data.test.js` (same behaviours).

Phase 3 needs (from the Phase 2 review):

- Show `asOf`, not `savedAt`: for news it is the pipeline run (`generatedAt`), and news older than 10 h is `stale`
  even straight after a fetch (`STALE_AFTER_MS` in `data.js`).
- `useMyClub` keeps its own state per component, so a club picked in the picker won't re-theme the shell until reload.
  Back it with a shared store (the `refresh.js` `useSyncExternalStore` pattern) before the picker and theming land.
- `readCache()` parses the whole cache blob (up to 2 MB) on every `useSource` mount, and `writeCache` re-parses it on
  every load. Keep one parsed copy in module scope, updated on write, before a club page mounts 4+ sources.
- `npm audit` (see notes below): upgrade Vitest and Vite together, in a session of its own.

### Phase 3: pages and design

- [x] Visual direction with `frontend-design`; checks with `web-design-guidelines` and `vercel-react-best-practices`
- [x] League home, club pages, match centre, club picker + theming, search, lazy routes
- [x] Playwright (Chromium) with recorded fixtures; axe clean; 375 px + desktop; main chunk < ~150 KB gzip; deploy
      (16 e2e tests, desktop + 375 px, axe WCAG 2.1 AA clean, no horizontal overflow; main chunk 72 KB gzip;
      deployed by pipeline 3091150004, `test` 45 s + `pages` 29 s; live check: lazy chunks, fonts and data/*.json
      return 200, news not stale, a club route survives a refresh)

Phase 3 decisions:

- **Visual direction:** matchday programme meets stadium signage. Chalk surface (`#FAFBF8`), turf ink (`#14201B`),
  self-hosted Barlow for text and Barlow Condensed for scores, times and table numbers (tabular figures). The one loud
  element is the scoreboard strip with a kit stripe in the club's raw colours; the rest stays quiet and left-aligned.
  Sentence case throughout (the guidelines' "Title Case" rule was not applied, on purpose). Light theme only in v1.
- **Accent colours:** `lib/accent.js` darkens a club's primary colour towards the ink colour until it reaches 4.5:1 on
  the page _and_ on its own pale tint; tested for all 20 clubs. Raw club colours are decoration only (kit stripe,
  crest-grid bar). Club pages take their own club's colours; elsewhere the viewer's club (or the site default).
- **One `Section` component** renders every data section's loading, empty, stale and error (with Try again) states
  and the "Source · updated …" line, which shows `asOf` (the pipeline run for news).
- **Form** comes from each club's schedule (`lib/form.js`), so it is on club pages only; the home table has no form
  column (see Prompt corrections). The home fixtures list is ESPN's default scoreboard, labelled by date, never with
  an invented gameweek number.
- **Player search** loads all 20 rosters, but only on the search route (saved copies first); matching is by word start
  (`rice` finds Rice, not Price).
- **Match centre** reads teams and score from the summary header (`parseSummary` now returns `match`). Stat values
  are formatted in the component, because cached copies lose the parser's `fmt` functions.
- **Squad** shows ESPN's injured/doubtful/suspended entries and says "ESPN lists no injuries or suspensions. Its list
  can lag club news." when there are none; never "all fit". The news cross-check (rule 3) is Phase 4.
- **E2E** (`npm run e2e`, local only): `tests/e2e/mock.js` answers every request from `tests/e2e/fixtures` (bodies
  only, checked for IPs and tokens) and pins the clock to the recording time. Re-record with `npm run e2e:record`.
  Fixtures are in `.prettierignore` so they stay minified (1.2 MB).

Phase 4 needs:

- Player tagging can reuse `useAllPlayers` in `SearchPage.jsx` (20 rosters) or, better, do it in the pipeline.
- The squad list is where the rule 3 "reported injured · outlet · time" note goes.

### Phase 4: news intelligence

- [x] Player tagging across 20 squads with collision handling (full name, then surname + club context; never bare
      surname across clubs). First local run: 603 players from 20/20 rosters, 169 of 413 stories name a player
- [x] Injury cross-check (rule 3); simplified league-wide transfer feed (confirmed vs reported, outlet tier)
- [x] Tricky-headline tests; no false "all fit" in fixtures; deploy (425 unit tests, 16 e2e; main chunk 73 KB gzip;
      pipeline 3091213238, `test` 62 s + `pages` 34 s (was 29 s; the rosters add ~5 s, well inside the CI budget);
      live `meta.json`: 20/20 rosters, 603 players, 169 of 413 stories tagged)

Phase 4 decisions:

- **Player tagging runs in the pipeline** (`scripts/lib/players.mjs`), after de-duplication so the unioned club tags
  give surnames their context. `fetch-data.mjs` fetches the 20 `/eng.1/teams/<id>/roster` responses (never bare
  `/teams/<id>`); a failed roster leaves that club untagged and is listed under `rosters` in `meta.json`. Items carry
  ESPN player ids in `players`; the browser seeds `article.players` from them.
- **Collision rules:** a full name tags anywhere (unless two squads share it); a surname or one-word name needs the
  story to be tagged with that player's club, must be unique in that squad and not shared by another tagged club. Case
  is kept and accents folded. Full names are matched first and blanked out. A surname next to another capitalised
  word ("Lewis Jones", "Old Trafford", "James Savundra") is skipped unless that word is a possessive, a club word, all
  capitals or a sentence-start capital. Known misses: brothers in one story ("Pierce" and "Shea" Charles); a
  two-word name opening a sentence still tags its second word ("Roy Keane hails Everton" would tag an Everton
  Keane). Low impact: an injury note also needs injury wording next to the name.
- **Injury cross-check** (`src/lib/injuries.js`): a report needs the pipeline's tag, the player named in the headline,
  a reliable-or-better outlet and a date within 7 days. Wording is stricter than the news "injury" concept
  (injury-time, "no doubt", "absence" and past-injury stories don't count). With several players named, the wording
  goes to the nearest name within four words, plus names listed with it ("X and Y miss training"), so "Burn replaces
  injured Guehi" flags only Guehi. Returns ("returns to training", "fully fit", "on return from") are their own kind,
  but a fresh injury event in the same headline ("limps off on return from injury", "setback") wins over a return;
  the latest report per player wins. The squad shows "Reported injured · outlet · time" with the linked headline,
  and the summary line names players the news reports but ESPN doesn't list.
- **Transfer feed** (`src/lib/transfers.js`) is a home-page section, not a route. It includes contract renewals
  (labelled "Contract"), and leaves out manager appointments/sackings, finances, fan pieces and newsletters. With no
  official outlets, "Confirmed" means completion wording from a reliable outlet with no hedge; any hedge (set to,
  talks, verbally agrees, a question mark) makes it "Reported", and so does an agreement before an announcement.
- **E2E fixture:** `record-fixtures.mjs` adds one made-up BBC injury story about a squad player ESPN lists as fine, so
  the rule-3 note is always tested.

Phase 5 needs:

- README CI arithmetic is stale: the push `pages` job went from 29 s to 34 s with the 20 roster fetches; a scheduled
  run will grow by about the same. Re-measure one scheduled run and update the minutes sum (still well under 300).
- Screenshots should include the home "Transfers and contracts" section and a squad "Reported injured" note.
- `meta.json` now has `counts.rostersOk / players / itemsWithPlayers` and a `rosters` list; document it.
- Sky answered 57/57 feeds from this machine on 2026-11-19 (Phase 4 runs), so the Phase 1 "Sky 403s locally" note is
  out of date.
- Optional: a club-page transfer list (`transferFeed(stories, { club })` already supports it).

### Phase 5: polish

- [x] README with Playwright screenshots + architecture decisions; Open Graph image and tags; performance pass
- [x] Final review against the prompt checklist; open-issues list for later versions
      (deployed by pipeline 3091327199, `test` 62 s + `pages` 43 s; live check: `og.png` 200 `image/png`, OG and
      Twitter tags in the served `index.html`, every home crest served through the combiner with none broken, no
      error sections, news not stale; live `meta.json` 57/57 feeds, 20/20 rosters, 170 of 416 stories tagged)

Phase 5 decisions:

- **Screenshots and the OG image** come from `npm run screenshots` (`scripts/screenshots.mjs` runs
  `tests/e2e/screenshots.spec.js` with `SHOTS=1`; otherwise the spec skips, so `npm run e2e` is unchanged). Recorded
  fixtures, clock pinned, crests fetched live. Output: `docs/screenshots/*.png` and `public/og.png` (1200×630, the
  site name in Barlow Condensed and a strip of the 20 clubs' colours; no league logo or wordmark).
- **OG tags** in `index.html` use absolute URLs, which must follow `BASE`. Hash routes are invisible to crawlers, so
  every shared link shows the home card; per-route cards would need prerendered pages.
- **Performance pass:** crests were ESPN's 500 px PNGs (~36 KB each) drawn at 16–64 px. `src/lib/crest.js` asks
  ESPN's image combiner for the drawn size (1x `src`, 2x `srcset`): about 4 KB for a 48 px crest, so the home page's
  ~20 unique crests go from ~700 KB to under 100 KB. Main chunk 73 KB gzip (unchanged); fonts already load only the
  Latin subsets (unicode-range); routes already lazy. Inline SVG favicon added (no extra request).
- **Fixes found by the screenshots:** the global unlayered `:focus-visible` rule beat Tailwind's layered
  `outline-none`, so `<main>` (focused by the router on load) showed an accent frame round the whole page; now
  `main[tabindex="-1"]:focus { outline: none }`. The transfer feed listed Sky's "Transfer Centre LIVE! … Vote here!";
  live blogs and votes are now left out (test added).
- **CI re-measured** (Phase 4 need): push `test` 57 s + `pages` 39 s (pipeline 3091233441); the first natural
  scheduled run, 16:00 Toronto, `pages` 31 s (pipeline 3091321718, started ~5 min late). Still within the 1 min per
  scheduled run budgeted in the README; every 4 hours stays.

#### Final review against the build prompt (2026-11-19)

| Prompt item                                                                 | Status                                                                                               |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Home: table with zones and GD, fixtures in viewer's timezone, stories, pick | Done. **Form is on club pages only** (ESPN standings carry none; see Prompt corrections)             |
| Club pages for all 20: next match + countdown, last result, position, form  | Done                                                                                                 |
| Club news with credibility; squad with availability; fixtures and results   | Done                                                                                                 |
| Match centre: line-ups, formation pitch, events, team stats                 | Done                                                                                                 |
| My club in `localStorage`, home leads with it, AA accent                    | Done (accent contrast tested for all 20 clubs)                                                       |
| Search across clubs, players and stories                                    | Done                                                                                                 |
| Footer disclaimer; no league logo or wordmark                               | Done                                                                                                 |
| React 18, Vite, Tailwind v4, lucide; JSDoc + `@ts-check`; hash routing      | Done (no type-check step runs, see open issues)                                                      |
| Reuse Arsenal Hub modules and tests; one club config                        | Done; enforced by `no-club-names.test.js`                                                            |
| Rules 1–6                                                                   | Done: no `/teams/:id`, no relays, rule-3 notes, lazy routes (73 KB), ESLint + Prettier, MIT + README |
| Pipeline: Node 22, no deps, `news.json` + `meta.json`                       | Done                                                                                                 |
| GitLab Pages, `BASE` constant, CI stages, `pages` job, no Playwright in CI  | Done                                                                                                 |
| CI budget < 300 min with arithmetic in README; schedule in America/Toronto  | Done (every 4 h)                                                                                     |
| Unit tests: club config, parsers, pipeline parsing and tagging, routing     | Done (431 tests)                                                                                     |
| Playwright with recorded fixtures, Chromium; axe; 44 px; focus; skip link   | Done at 1280, 768 (added in Phase 5) and 375 px                                                      |
| Loading, empty, stale, error states with source and time                    | Done (one `Section` component)                                                                       |

#### Open issues for later versions

1. ~~**Home table form column.**~~ Done in Phase 7 (from FPL fixtures via the pipeline). Was: needs 20 club schedules in the browser (40 requests). Better: have the pipeline write
   `data/form.json` from the schedules it could fetch alongside the rosters.
2. ~~**Gameweek labels.**~~ Done in Phase 7 (FPL gameweeks). Was: the default scoreboard has no `week`; fixtures are grouped by date.
3. **Dark theme** (light only in v1).
4. **Per-route link previews** (club and match OG cards) need prerendered HTML per route, which hash routing can't
   give; would mean moving to path routing with a Pages 404 fallback.
5. **Player-tagging misses:** brothers in one story (Pierce/Shea Charles); a two-word name opening a sentence tags its
   second word.
6. **Transfer feed** still lets some round-ups through as "Reported" (for example "Ipswich latest: What are the club
   targeting in January?"). A club-page transfer list (`transferFeed(stories, { club })`) was not added.
7. **Type checking:** ~~nothing runs `tsc`~~ done in Phase 6 (`npm run typecheck`, strictNullChecks); `noImplicitAny`
   is the next increment.
8. **Dependencies:** ~~`npm audit` advisories in Vitest 3's dev-only deps~~ fixed in Phase 6 (Vitest 5).
9. **Sky feeds** rate-limit bulk requests; if they start failing from GitLab's runners, `meta.json` will show it and
   BBC + Guardian still cover all 20 clubs.
10. **Out of v1 scope:** club history, women's teams, fan predictions, a full transfer tracker, accounts.

## Version 2 (Phases 6–13)

A second brief (2026-11-19) adds Phases 6–13: technical quality, league dashboard, player profiles, statistics, FPL,
match centre, personalisation, design. One phase per session, in order; Phase 7 does not start until Phase 6 is done,
tested and documented.

### Implementation assessment (2026-11-19, before Phase 6)

**Already built (extend, don't duplicate):**

| Area             | What exists                                                                                                                                                                                                          |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home             | Table with zones and GD (no form), scoreboard for ESPN's current dates (grouped by date), top stories, transfers and contracts, club grid, my-club block                                                             |
| Club page        | Next match + countdown, last result, position + gaps + form (from the club's schedule), news, squad with availability and rule-3 injury notes, fixtures and results                                                  |
| Match centre     | Score header, key events, team stats table, line-ups on a formation pitch                                                                                                                                            |
| Search           | Clubs, players (20 rosters, loaded on the search route only) and stories                                                                                                                                             |
| Data layer       | `net.js` (shared in-flight requests, LRU memo with per-category TTL, 502–504 retry, 429 back-off, 8 s budget); `data.js` (keyed loaders, last-good copy in `localStorage`, one parsed copy of the blob, `useSource`) |
| Freshness        | Every section: loading, empty, stale, error + Try again, "Source · updated …"; news staleness from the pipeline's `generatedAt`; 10-minute auto-refresh while visible                                                |
| Pipeline         | 57 feeds + 20 rosters → `news.json` + `meta.json`; refuses to write if every feed fails                                                                                                                              |
| Tests            | 431 unit (Vitest 3), 24 e2e (Chromium at 1280, 768 and 375 px, axe WCAG 2.1 AA, overflow, skip link, failing-source test)                                                                                            |
| Personalisation  | One "my club" (`useMyClub`, shared store) that re-themes the UI                                                                                                                                                      |
| Route validation | `route.js` accepts only digit event ids and known club slugs before anything reaches ESPN                                                                                                                            |

**Technical debt and limits (feeds Phase 6):**

- **Typecheck:** `// @ts-check` heads every `src/lib` and `src/config` file, but no TypeScript is installed and nothing
  runs `tsc`, so the headers check nothing outside an editor.
- **Cache:** the "repeated parsing" item is mostly done (Phase 3 keeps one parsed copy). What remains: every
  `useSource` mount calls `readCache()`, which sanitises _every_ saved source to read one; the storage key is a fixed
  `plh-cache-v1` with no versioning of its contents; one 3-day max age for everything; expired entries stay stored
  until size eviction; no freshness window (a saved copy seconds old is still refetched and labelled stale); an empty
  but successful response (for example a bad standings payload) overwrites a good saved copy.
- **Pipeline:** a run where most feeds fail still deploys (only "all failed" stops it); `news.json` and `meta.json` are
  never validated before the build; raw error strings go into `meta.json` (Node's fetch errors can carry addresses).
- **Dependencies:** `npm audit`: 3 advisories (2 critical, 1 moderate), all in Vitest 3's dev-only `tinypool` and
  `@vitest/mocker`; fixed by Vitest 5.1.1, which supports Vite `^6.4` (we have 6.4.6). Nothing shipped to the site is
  affected. No dependency-update policy.
- **QA gaps:** no e2e assertion that the console is free of errors; route refresh is tested for search and one club
  page only.
- Product limits carried from v1: no gameweek numbers, no form on the home table (open issues 1 and 2).

**Data providers (checked 2026-11-19 with `Origin: https://mushahidur.gitlab.io`):**

| Endpoint                                                                                                            | CORS | What it gives                                                                                                                                                                        | Use                                      |
| ------------------------------------------------------------------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| ESPN `site.api…/eng.1/scoreboard` (+ `?dates=YYYYMMDD`)                                                             | Yes  | One day's matches; `leagues[0].calendar` lists match dates. **No week numbers**; `?week=5` returned 0 events                                                                         | Live scores (in use)                     |
| ESPN `site.web.api…/eng.1/statistics`                                                                               | Yes  | Goals leaders and assists leaders, 50 each (670 KB)                                                                                                                                  | Phase 7 top scorers/assists              |
| ESPN `site.web.api…/common/v3/…/eng.1/athletes/<id>`                                                                | Yes  | Bio: name, age, citizenship, position, shirt number (no headshot for the player checked)                                                                                             | Phase 8 profiles                         |
| ESPN `…/athletes/<id>/gamelog`                                                                                      | Yes  | Per-match log (labels, events, season types)                                                                                                                                         | Phase 8 recent performances              |
| ESPN `…/athletes/<id>/stats`                                                                                        | —    | **HTTP 404**                                                                                                                                                                         | Not usable                               |
| FPL `fantasy.premierleague.com/api/bootstrap-static/`                                                               | No   | 38 gameweeks (current/next, deadlines), 20 teams (short names), 672 players with `form`, `minutes`, `expected_goals`, `expected_assists`, `now_cost`, `selected_by_percent` (1.8 MB) | Pipeline only: Phases 7, 9, 10           |
| FPL `…/api/fixtures/` (`?event=N`)                                                                                  | No   | All 380 fixtures, each with `event` (gameweek), kickoff, team ids, scores when finished (100 finished today, none with a null gameweek), difficulty ratings                          | Pipeline only: gameweeks and league form |
| ESPN standings, schedule, roster, summary                                                                           | Yes  | As in v1                                                                                                                                                                             | In use                                   |
| Not checked: ESPN team statistics per season, head-to-head, play-by-play detail; FPL `element-summary`, rate limits |      |                                                                                                                                                                                      | Check in the phase that needs them       |

**Consequences for later phases:**

- **Gameweeks (Phase 7):** ESPN can't number gameweeks; FPL is the only source and has no CORS, so the pipeline must
  write a `data/gameweeks.json` (gameweek → fixtures with kickoff and ESPN team ids via a `fplShort` per club in
  `clubs.js`), and the browser fetches ESPN's scoreboard for that gameweek's dates for live scores. FPL's gameweek is
  the fantasy round: a postponed match moves to the round it is replayed in (and can have no round until rescheduled;
  none today). Label it "Gameweek N (FPL)" and show unscheduled matches separately; never infer a number.
- **League form (Phase 7):** the same FPL `fixtures/` response has every finished score, so the pipeline can derive
  each club's last five league results in one request, instead of 40 browser requests.
- **xG/xA (Phase 9) and FPL (Phase 10):** FPL carries expected goals/assists per player, but they are FPL's numbers;
  label them as such. ESPN has none in the endpoints above.
- **FPL reliability:** fetched only by the pipeline every 4 hours (12 requests a day), so rate limits are not a
  concern; a failed fetch must keep the previous file rather than deploy nothing.

### Phase 6: technical quality and performance

- [x] Assessment above
- [x] 6.4a Vitest 5 upgrade (fixes all audit findings; Vite stays 6.4): 431/431 tests in 24 files, `npm audit` 0
- [x] 6.1 `npm run typecheck` (TypeScript over the `// @ts-check` files), errors fixed, in CI: TypeScript 5.9 over 32
      files with `strictNullChecks` (13 errors fixed, no `@ts-expect-error`); `noImplicitAny` would add 196 (next
      increment); `ts-check-scope.test.js` keeps every `src/lib`, `src/config` and `scripts` file in scope; CI `test` job
- [x] 6.2 Cache: versioning, per-kind max age and freshness, pruning, cheaper mount reads, empty-overwrite guard
      (`plh-cache-v2`, older versions removed on write; max age scoreboard 1 d, standings and news 2 d, schedule 3 d,
      roster 7 d, match summary 14 d; fresh windows standings 5 min, news 15 min, roster 30 min, live kinds 0; expired
      copies pruned on write; a mount reads and checks only its own key; an empty table, squad or news answer keeps
      the last good copy and shows it stale; a league-only schedule fallback is never saved over a complete copy;
      20 new unit tests)
- [x] 6.3 Pipeline: validate output before writing, degraded-run floor, clearer and address-free failure reporting;
      form/gameweek generation investigated (above). `scripts/lib/validate-data.mjs` (pure, 20 tests): schema checks
      for both files, no IP addresses or credential-like text anywhere in `meta.json` or in story links; errors carry
      the cause code ("fetch failed (ECONNREFUSED)") with addresses removed; `meta.json` gains `status`
      (ok/degraded) and `problems`. Floor: under half the feeds or under 100 stories → exit 1, nothing written.
      Checked locally: normal run "status: ok; output valid"; total outage and a Guardian-only outage (21/57 feeds, 76
      stories) both exit 1 without touching the files. GitLab publishes Pages only when the `pages` job succeeds, so
      the live site keeps its data (GitLab's documented behaviour; not forced live). Consequence: a push during a
      feed outage doesn't deploy code either; re-run the job once feeds recover.
- [x] 6.4b Production-dependency audit gate in CI; dependency update policy; upgrades evaluated (`audit:prod` in the
      CI `test` job, `deps:check`, `.npmrc` with `engine-strict` and `save-exact`; policy in README; deferred
      majors under Decisions). External data review: route ids already digits-only; parsers validate ESPN shapes;
      news links, images and "also" links and the ESPN recap link now reach an `href`/`src` only if they are http(s)
      (the pipeline already dropped other links); crests are `img` sources only.
- [x] 6.5 QA: unit, e2e at 375/768/1280, axe, console errors, every route survives a refresh; deploy and live check.
      Local: lint 0, format clean, typecheck 0, `audit:prod` 0, 499 unit tests in 26 files, build (main chunk 74 KB
      gzip), 27 e2e (9 tests × 3 widths; axe WCAG 2.1 AA, no overflow; every test now fails on a console error or
      uncaught exception; new test reloads `#/`, a club, a match, a search and a not-found route and checks content
      and title). Deployed by pipeline 3091928771, `test` 53 s (typecheck and audit included) + `pages` 45 s; the
      `pages` log shows "status: ok; output valid"; live `meta.json` `status: ok`, 57/57 feeds, 20/20 squads. Live
      browser check: a planted `plh-cache-v1` was removed on load (`plh-cache-v2` only), home/club/search/match render
      with no error sections, a match page survives a reload with its title, no console errors.

Phase 6 outcome: done. Next recommended: **Phase 7 (league dashboard)**, starting with the pipeline's
`data/gameweeks.json` and league form from FPL `fixtures/` (see the assessment), then the gameweek selector, top
scorers and assists from ESPN `statistics`, and the table's form column. Carried forward: `noImplicitAny` (196 errors),
the deferred majors (Vite 8, React 19, ESLint 10, lucide 1.x), and v1 open issues 1–2 and 4–7.

### Phase 7: league dashboard

- [x] Pipeline `data/league.json` (named for what it holds, not `gameweeks.json` as the assessment guessed): FPL
      gameweeks and fixtures, league form, ESPN goals and assists leaders; per-part `asOf`, carry-over, validation
- [x] Functional gameweek selector (all 38, previous/next, opens on the current gameweek until it is finished, then
      the next) that loads the selected gameweek's fixtures, with ESPN live scores for its days
- [x] Matchday scoreboard with live / upcoming / completed filters and counts
- [x] League table with form indicators (all widths, including 375 px)
- [x] Top scorers and assists
- [x] Upcoming important fixtures ("Key fixtures", by a stated rule)
- [x] Improved My Club block (position, points, gaps, form, then next/live and last match)
- [x] Data freshness: every dashboard part names its source and age; live scores are labelled live
- [x] Deploy and live check: pipelines 3092042523 and 3092057358 (`test` 66 s + `pages` 46 s, inside the 2-minute
      budget); the `pages` log shows "league.json: missing [], carried over []" and "status: ok; output valid" (GitLab's
      runners reach FPL); live `league.json` 79 KB, 38 gameweeks, 380 fixtures. Browser, desktop and 375 px: Gameweek
      11 opens with 10 ESPN-linked matches, picking Gameweek 3 loads its 10 results (ESPN matched past days too), form
      for 20 clubs, leaders, key fixtures, no overflow, no error sections, no console errors. Local: 522 unit tests in
      27 files, 33 e2e (11 tests × 3 widths), lint/typecheck/audit clean, main chunk 79 KB gzip.
- [x] Review fixes: "live" scores label only while matches remain (postponed-safe); a failed league section still
      names its source; e2e for the ESPN-scoreboard fallback when league.json fails; carry-over checked for real
      against the live file (FPL stubbed to fail: gameweeks and form kept their 01:22Z date, leaders fresh, errors
      without addresses); CLAUDE.md data notes updated

Phase 7 decisions:

- **Gameweeks come from FPL** (`scripts/lib/league.mjs`). FPL teams are matched to clubs by FPL short name = our
  `abbr`, and all 20 must match or no gameweek data is published. A fixture is shown in the round FPL gives it; FPL
  moves a postponed match to its replay round, and one with no round yet is listed under "Awaiting a new date".
  Labels say "Fantasy Premier League"; no number is inferred.
- **Scores:** for the selected gameweek the browser fetches ESPN's scoreboard for each of its days (UTC dates of
  FPL's kick-offs; one request per day, new `scoreboards:<days>` source) and pairs matches by home and away club.
  A paired fixture shows ESPN's live score, clock and match-centre link; an unpaired one shows FPL's score or
  kick-off, without a link, and the section says how many. If ESPN fails, the section says so and shows FPL's data.
  Filters use the provider's state: a kick-off that has passed without a result is "upcoming", never "completed".
- **Fallback:** if league.json has no gameweeks (or can't load at all), the home page shows ESPN's default
  scoreboard as before.
- **Form** is derived from FPL's finished fixtures (provisional or confirmed full time), last five, oldest first. The
  club page keeps its ESPN-schedule form (it includes links to the match centre); the two can differ for up to a
  pipeline interval after a match, and each says where it comes from.
- **Leaders** are ESPN's (goals and assists, top ten plus everyone tied at the cut, capped at 20). "Apps" shows "–"
  when ESPN gives no match count; never 0.
- **Key fixtures:** upcoming in the next 14 days, both clubs in the top six or both in the bottom four of the current
  ESPN table (needs all 20 rows). The rule is printed above the list.
- **Freshness:** the dashboard sections drop the generic "Source" line (`Section sourceLine={false}`) for one line
  per source (`FreshnessLine`): FPL fixture list with its `asOf`, ESPN scores marked live, ESPN leaders, FPL form
  under the table.
- **Bug found by the e2e test:** FPL-only rows have no ESPN id, so they shared a React key; when ESPN's scores arrived
  React kept stale rows (10 matches rendered as 19). Rows are keyed by ESPN id, else FPL id; day groups by day.
- **Pipeline cost:** two FPL requests (1.8 MB + 0.1 MB) and one ESPN statistics request (0.7 MB) per run; league.json
  is ~80 KB (about 10 KB gzipped). Main chunk 79 KB gzipped (was 74 KB).

Phase 7 outcome: done. Next recommended: **Phase 8 (player profiles)**: `#/player/<id>` from ESPN's athlete bio and
gamelog endpoints (both CORS OK; `/stats` is 404, so season totals must come from the gamelog or be shown as
unavailable), plus FPL player data via the pipeline if minutes/cards are needed. Link leaders and squad rows to it.
Outstanding: `noImplicitAny` (196); deferred majors; v1 open issues 3–10; FPL rate limits not measured (12 requests
a day so far).

### Phase 8: player profiles

- [x] `#/player/<espn-id>`: name and photo (labelled placeholder when ESPN has none), club, position, shirt number,
      nationality, age; appearances, goals, assists, minutes, cards and more; recent performances; availability
- [x] Comparison tool `#/compare?a=&b=`: two players, same season and competition, unavailable distinct from zero
- [x] Linked from squad lists, leaders and player search; e2e and unit tests
- [x] Deploy and live check: pipelines 3092100701 and 3092106942 (`test` 59–67 s + `pages` 31 s); `pages` log
      "56 of 603 squad players have no FPL match (minutes unknown)", "status: ok; output valid"; live league.json has
      547 minutes entries. Browser: Haaland's profile (bio, 10 appearances, 889 FPL minutes, 0.91 goals per 90, ten
      matches), a goalkeeper (David Raya) reached from the Arsenal squad list (saves and conceded instead of attacking figures;
      900 FPL minutes, checked again after the cache fix: the first pass showed "–" for every player because of the
      stale saved copy below), Haaland v Isak comparison with 13 rows; no error sections, no
      console errors. Local: 541 unit tests in 28 files, 39 e2e (13 tests × 3 widths), lint/typecheck/audit clean.
- [x] Review fixes: the profile's injury note now reads headlines with the whole squad as candidates
      (`reportFor` in `injuries.js`; with a one-player list "Saka replaces injured Martinelli" was read as Saka
      injured; unit test added); date of birth from the roster's date, written out in UTC (`fmtBirthDate`), not
      ESPN's ambiguous day/month string; e2e asserts that a search result links to the profile.
      Deployed by pipeline 3092118306 (`test` 67 s + `pages` 38 s). Live: Emiliano Martínez's profile shows the same
      "Reported back from injury · Sky Sports" note as the Chelsea squad list; date of birth "September 2, 1992"; no
      console errors. Local: 543 unit tests, 39 e2e.
- [x] Found in the live check: a browser that had saved league.json 11 minutes before the deploy kept showing
      minutes as "–" (its copy was inside the 15-minute fresh window, so no request). `CACHE_VERSION` 2 → 3; CLAUDE.md
      now says to bump it whenever a pipeline file gains a field the UI reads.

Phase 8 decisions:

- **Sources.** Bio from ESPN's athlete endpoint (`site.web.api…/common/v3/sports/soccer/eng.1/athletes/<id>`, CORS OK),
  needed to find the player's club from a link. Season totals from the club's ESPN roster, which `parseRoster` already
  reads (appearances, sub appearances, goals, assists, shots, on target, fouls, offsides, cards, own goals; saves and
  conceded for goalkeepers), so every player, and both sides of a comparison, come from one source and season. The
  match log from ESPN's game log (league matches this season, per-match goals, assists, shots, cards; no minutes).
  ESPN's `/stats` is 404 and no ESPN endpoint checked has minutes.
- **Minutes from FPL** (`league.json` `minutes`, pipeline only): strict name matching inside each club, never fuzzy;
  547 of 603 matched; 56 without a match show "–". A spot check of 78 matched players found no wrong pairing. FPL
  minutes include all league minutes this season (also at a previous Premier League club).
- **Unavailable v zero.** Every figure is `null` when the source doesn't give it, shown as "–" (with "not available"
  for screen readers) and explained under the figures; 0 only when the source says 0. Per-90 is derived (ESPN goals or
  assists ÷ FPL minutes × 90), marked "*", and only from 90 minutes.
- **Comparison.** Pick from the 20 squads (the search route's `useAllPlayers`, now shared); the URL keeps both ids so
  a comparison can be shared and survives a reload. Better figure in bold, lower-is-better for fouls committed,
  offsides, cards and goals conceded; a warning if ESPN labels the two squads' seasons differently. An id not in any
  squad says so.
- **Photos.** ESPN has headshots for few players (2 of 31 in one squad); a guessed CDN URL returns 404, so none is
  built. The placeholder shows initials and "No photo from ESPN".
- **Caching.** `athlete:<id>` (7-day max age, 30-minute fresh window) and `gamelog:<id>` (3 days, 10 minutes).
  Profiles and comparison are lazy chunks (3.2 KB and 2.3 KB gzip); main chunk 82 KB gzip (was 79 KB).
- **E2E fixtures:** `athlete.json` and `gamelog.json` for one recorded squad player (only the fields the parsers
  read, no links); `recorded.json` gains `playerId` and `otherPlayerId`.

Phase 8 outcome: done. Next recommended: **Phase 9 (football analytics)**: a Statistics section. Checked so far: ESPN
squad statistics (per player, this season), ESPN game logs (per match), FPL fixtures (all results, so home/away,
goals for and against, clean sheets and points/position progression can be derived from scores), FPL
`expected_goals`/`expected_assists` per player (FPL's numbers; label them). Not yet checked: ESPN team statistics
per season (possession, shots per team) — verify an endpoint before promising possession. Outstanding: the 56
unmatched players' minutes; `noImplicitAny` (196); deferred majors; v1 open issues 3–10.

## Decisions

- **JavaScript + JSDoc + `// @ts-check`** in `src/lib` and `src/config`, not TypeScript. Arsenal Hub is JS, so Phase 2
  ports straight across with its tests, with no type-stripping step.
- **Dependency majors match Arsenal Hub** (React 18, Vite 6, plugin-react 4, Vitest 3, Tailwind 4) so ported code and
  tests behave the same. Scaffolded by hand because `npm create vite` now installs React 19.
  Phase 6 moved Vitest to 5 (security fixes; it supports Vite 6.4). Evaluated and deferred: Vite 8 and
  plugin-react 6 (new bundler, no advisory against Vite 6.4), React 19 (breaking, no need), ESLint 10 / react-hooks 7
  (new rules to adopt deliberately), lucide 1.x (icon renames), jsdom 31 (no need). Revisit one at a time.
- **Hash routing** (`src/lib/route.js`) so any route survives a refresh on GitLab Pages without a 404 fallback.
- **`BASE` constant** in `src/config/site.js`, imported by `vite.config.js`.
- **No dev CORS proxy.** Arsenal Hub's `devCorsProxy` allow-listed rss2json and feed hosts; dropped per rules 1 and 2.
- **`public/data/*.json` is generated in CI and git-ignored**, never committed.
- **Playwright deferred to Phase 3** (not installed yet) to keep Phase 0 small.
- **The build prompt file stays local**: `premier-league-hub-prompt.md` is git-ignored.

## Prompt corrections and notes

- `glab` was not installed at Phase 0. Installed with `winget install GLab.GLab`. The browser sign-in did not persist;
  `glab auth login --hostname gitlab.com --device` worked. glab lives at
  `%LOCALAPPDATA%\Programs\glab\glab.exe`, which is not on PATH in shells opened before the install.
- Arsenal Hub's file names differ slightly from the prompt: ESPN parsing is in `parsers.js` (feed parsing in
  `feeds.js`), and the fetch layer is split across `data.js` and `net.js`. It also has `route.js`, `storage.js`,
  `availability.js`, `refresh.js` and `lazy.js`, worth reviewing in Phase 2.
- Arsenal Hub's repo contains `h.txt`, which looks like an HTTP dump. Never copy it (it's git-ignored here).
- The UI skills (frontend-design, web-design-guidelines, vercel-react-best-practices) were installed at user level
  before Phase 0, not in Phase 3.
- A public GitHub mirror exists at https://github.com/mushahidur-lgtm/premier-league-hub (remote `github`, added after
  Phase 0 at the user's request). GitLab (`origin`) stays the main remote and the only host; push to both.
- (Fixed in Phase 6: Vitest 5.1.1 runs on Vite 6.4, so Vite did not need upgrading.) `npm audit` reported advisories in Vitest 3's dev-only dependencies (`@vitest/mocker`, `tinypool`); the fix is Vitest
  5 (breaking). They don't ship to the site. Revisit after the Phase 2 port by upgrading Vitest and Vite together.
- GitLab Pages on gitlab.com needed three fixes before the first deploy worked:
  1. New accounts must complete identity verification before any CI job runs.
  2. `pages_access_level` defaulted to `private` (visitors were redirected to a login); set to `enabled`.
  3. "Unique domain" was on, which serves the site at the root and breaks `BASE = "/premier-league-hub/"`; turned off, so
     the site is at https://mushahidur.gitlab.io/premier-league-hub/.
     First deploy: pipeline 3090889659, `test` 34 s + `pages` 36 s (about 1.2 CI minutes). Use this to size the Phase 1 schedule.
- A minimal `.gitlab-ci.yml` (test + pages, no data fetch, no schedule) was added ahead of Phase 1 at the user's request.
- Phase 2: the Phase 1 pipeline parser (`scripts/lib/feed-parser.mjs`) had dropped Arsenal Hub's rule that a zone-less
  `YYYY-MM-DD HH:mm:ss` date is UTC, so such dates depended on the runner's timezone. Restored; the ported timezone
  test now covers the pipeline parser.
- Phase 3: ESPN's standings carry no form, and the scoreboard rejects date ranges (`?dates=YYYYMMDD-YYYYMMDD` returned
  HTTP 400 on 2026-11-19), so league-wide form would need 20 club schedules (40 requests) on the home page. Dropped
  the form column from the home table; form is shown on club pages from that club's schedule.
- Phase 3: the default scoreboard has no `week` field, so home fixtures are grouped by date, not by gameweek.
- Phase 2: Testing Library can't register its automatic cleanup because Vitest runs without `globals`, so mounted
  hooks leaked between tests. `tests/unit/setup.js` now calls `cleanup()` after each test.

### Phase 9: football analytics

- [x] Sources checked and chosen (below); `data/stats.json` in the pipeline with validation and carry-over
- [x] Statistics section `#/stats`: team statistics, player statistics, home v away, goals scored and conceded, clean
      sheets, possession, shots and shots on target, xG (team: ESPN per match; player: FPL), xA (player: FPL; no
      source has team xA, so none is shown), league position and points progression
- [x] Filters: season (team statistics, and one player's two seasons), club, player, metric, per match / per 90; all
      in the query string and surviving a reload; competition stated as Premier League only (not a fake control)
- [x] Charts: bar chart (one metric across clubs) and line chart (up to four clubs), each with a text summary and
      a table view; unit and e2e tests
- [x] Deploy, CI timing and live check: pipeline 3092376652, `test` 64 s + `pages` 35 s (the 40 team-statistics
      requests add a few seconds; still inside the 2-minute push budget); `pages` log "stats.json: missing [], carried
      over []". Live: 20 clubs this season, 17 last season ("Not in the Premier League in 2025-26: Coventry, Hull,
      Ipswich"), Haaland's two seasons, progression ends 1st Arsenal 27 pts, 2nd Brighton, 3rd Man City, 4th Liverpool
      (matches ESPN's table); no error sections, no console errors. Local: 563 unit tests in 29 files, 48 e2e (16 tests
      × 3 widths), lint/typecheck/audit clean; main chunk 85 KB gzip, Statistics chunk 7 KB gzip.

Phase 9 decisions:

- **Team statistics from ESPN's core API**
  (`sports.core.api.espn.com/v2/sports/soccer/leagues/eng.1/seasons/<year>/types/1/teams/<id>/statistics`, CORS OK)
  via the pipeline, not the browser: 20 × ~24 KB per season would load on every visit; trimmed to 22 figures per club
  in `stats.json` (~160 KB with the players, loaded only on `#/stats`). Season years come from
  ESPN (`season.year`), not hard-coded. A 404 for a season = the club wasn't in the league ("absent"). A 0 where 0
  is impossible over a season (possession, passes, shots, corners, fouls, saves, tackles, interceptions, xG) is
  stored as null: ESPN reports 2024-25 possession as 0. xG/xGA are ESPN's averages per match, this season only.
- **One value per figure across the site:** this season's player figures use the same sources as the profile
  (ESPN squad statistics, FPL minutes); last season's player figures come from ESPN's core API on demand
  (`athleteSeason:<id>:<year>`, ESPN minutes), labelled so. A 404 there means no Premier League record that season.
- **Derived from FPL results (this season only):** home/away records and points/position after each gameweek.
  Order: points, goal difference, goals scored; clubs level on all three share a place (no further tie-break is
  guessed). A gameweek with some results missing is shown and marked in progress. Unit tests on the recorded
  fixtures: the derived table after the last gameweek equals ESPN's table, and FPL-derived clean sheets equal
  ESPN's, for all 20 clubs (also checked live on 2026-11-20).
- **Charts** (`src/components/charts.jsx`, plain SVG, no library): bars in one hue with the selected club in ink and
  bold (two cues); lines in the validated order blue, orange, aqua, yellow (`validate_palette.js` on #fafbf8: all
  checks pass; aqua and yellow are under 3:1, so every line has a direct end label, its own marker shape, a legend
  and a table view). Each chart has a text summary as its accessible name. Charts take their container's real width
  (ResizeObserver), so 12–13 px text stays that size on a phone.
- **Labels** are `<label for>` the control (not wrapping it), so each control's accessible name is exactly its label.
- **Not built:** previous-season player tables (600 requests) and previous-season progression (needs results per
  match for clubs no longer in the league); team xA (no source); other competitions (not in this data).

Phase 9 outcome: done. **Found in the live check (not fixed; affects the whole site):** GitLab Pages serves nothing
compressed: `index-*.js` arrives as 258 KB (85 KB gzipped), `news.json` 300 KB, `stats.json` 161 KB. Pages serves a
precompressed copy only when a `.gz` file exists beside the original. Fix: in the `pages` job, after `mv dist
public`, write `<file>.gz` for every .html/.js/.css/.json/.svg (`gzip -9 -c f > f.gz`; busybox gzip is in
node:22-alpine). That changes the deploy job, so it waits for the owner's go-ahead. **Done after the go-ahead:**
`scripts/precompress.mjs` (Node zlib, gzip and Brotli, text files over 1 KB) runs in the `pages` job; unit test checks
each copy decompresses to the original. Locally: 907 KB of text → 214 KB gzip, 178 KB Brotli.
Deployed by pipeline 3092390359 (`test` 70 s + `pages` 45 s). Live, by Accept-Encoding: main script 258 KB → 74 KB
Brotli / 85 KB gzip; news.json 300 KB → 58 KB / 73 KB; stats.json 161 KB → 15 KB / 20 KB; a client without
compression still gets the plain file. In the browser news.json transferred 57 KB; page and console clean.

Next recommended: **Phase 10 (Fantasy Premier League)**: FPL is already fetched by the pipeline (bootstrap-static
has prices, ownership, form, points, xG/xA; fixtures have difficulty). Check `element-summary` (per-player
fixtures and history) and rate limits before building the transfer assistant. Outstanding: compression (above),
`noImplicitAny` (196), deferred majors, the 56 players without FPL minutes, v1 open issues 3–10.

### Phase 10: Fantasy Premier League

- [x] Endpoints, reliability, rate limits and freshness checked (below), before building
- [x] `data/fpl.json` from the pipeline (separate from the ESPN files), validated, carried over on failure
- [x] FPL section `#/fpl`: players (price, ownership, points, form, upcoming fixtures and difficulty), filters
- [x] Transfer assistant: player out, budget calculator (bank + selling price by FPL's sell-on rule), alternatives
      by budget, form, fixtures and playing time; FPL player comparison
- [x] Rule 3 on the FPL page: `fpl.json` carries the ESPN name of each matched player, so the page runs the
      club pages' injury cross-check (`injuryReports`) over the news; a player FPL hasn't flagged but a recent
      reliable headline reports injured or a doubt shows "Reported injured · outlet · time", counts as doubtful (left
      out of the assistant unless doubtful players are included), and the comparison says "No flag", never "Available"
- [x] Assistant filter "Regular starters only" (60 %+ of the club's league minutes): on live data, players with
      10–40 % of the minutes reached the top 20 on form
- [x] Fixed site-wide: changing a filter or typing an amount moved focus to the main region and scrolled to the top
      (the "new page" effect ran on every address change). It now runs on `pageKey(route)`: page and view, not
      filters. Also fixes the Statistics filters and the compare pickers.
- [x] Unit and e2e tests; README (with a screenshot); CLAUDE.md route and data lists. Local: 589 unit tests in 31
      files (20 in `fpl.test.js`), 63 e2e (21 tests × 3 widths; 5 new FPL tests with axe and overflow checks, a
      key-by-key typing test that focus stays put, the rule-3 note, plus an FPL route in the reload test);
      lint/typecheck/format clean; main chunk 87 KB gzip (was 85: `parseFpl` sits with the data layer), FPL chunk
      7 KB gzip
- [x] Deploy and live check: pipeline 3092575834, `test` 71 s + `pages` 45 s (same as Phase 9: no new requests);
      `pages` log "fpl.json: 566 players"; meta.json `fpl` entry with no problems. Live fpl.json 178 KB → 23 KB
      Brotli / 30 KB gzip; 566 players, 546 with an ESPN name; next gameweek 11 (FPL). Live `#/fpl` and the
      assistant (out, bank, regular starters) load with no console errors.

Phase 10 outcome: done. Not built: a full 15-player squad builder (the site can't read anyone's FPL team, and a
hand-entered squad is Phase 12 territory, personalisation in `localStorage`); per-gameweek points history
(`element-summary`, one request per player). Outstanding: 20 of 566 FPL players have no ESPN match (no profile
link or injury cross-check for them); the FPL page's injury notes depend on news.json loading (without it the page
shows FPL's flags only); `noImplicitAny`, deferred majors and v1 open issues 3–10 as before.

Next recommended: **Phase 11 (match centre improvements)**: timeline, substitutions, cards, possession and shots
are in ESPN's summary already parsed for the match page; check what the summary gives for formation changes and
head-to-head before building.

FPL investigation (2026-11-20, from the pipeline's user agent):

| Endpoint                | Cache headers                               | Size   | Gives                                                                                                                                                                                                                                                                                           |
| ----------------------- | ------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bootstrap-static/`     | `max-age=300, stale-if-error=3600`, CDN hit | 1.8 MB | 672 players: `now_cost`, `selected_by_percent`, `total_points`, `points_per_game`, `form`, `minutes`, `starts`, `status`, `chance_of_playing_next_round`, `news`, xG/xA, `ep_next`; gameweeks with deadlines; squad rules in `game_settings` (15 players, 3 per club, £100.0m, sell-on fee 0.5) |
| `fixtures/`             | `no-cache`, CDN hit                         | 346 KB | All 380 fixtures with gameweek and `team_h_difficulty` / `team_a_difficulty` (FPL's fixture difficulty, 1–5)                                                                                                                                                                                    |
| `element-summary/<id>/` | `no-cache`                                  | ~17 KB | One player's remaining fixtures and per-gameweek history                                                                                                                                                                                                                                        |
| `event-status/`         | `no-cache`                                  | 227 B  | Whether bonus points and the gameweek's points are final                                                                                                                                                                                                                                        |

- No CORS on any of them (as in v2's check): pipeline only. No rate-limit headers (`x-ratelimit`, `retry-after`)
  on any response; the API is unofficial and documents no limits. Responses come from a CDN cache (bootstrap up to
  5 minutes old), so FPL's own numbers lag by minutes, ours by up to the 4-hour pipeline interval: every FPL figure
  says when the pipeline collected it.
- **No new requests in Phase 10.** Upcoming fixtures and difficulty come from `fixtures/` and recent form from
  FPL's own `form` field (points per match over the last 30 days), both already fetched for `league.json`.
  `element-summary` for every player would be 672 requests per run (~4,000 a day) for per-gameweek history the
  assistant doesn't need: not used. CI minutes stay as they are.
- 106 of 672 players have `can_select: false` (all `status: "u"`, left the league or unavailable for the season):
  left out. `chance_of_playing_next_round: null` means no flag (fit), not 0 %.
- The site can't see anyone's FPL team (`entry/` needs sign-in and has no CORS), so the assistant asks for the
  money in the bank and, optionally, the price paid; it can't check the 3-per-club limit against a squad it can't
  see, and says so.

### Phase 11: match centre improvements

- [x] ESPN's match summary checked for what each item needs (below), before building
- [x] Timeline: ESPN's commentary (every shot, corner, foul, card, substitution, VAR decision), key events by default
- [x] Goals and assists, cards and substitutions by team
- [x] Possession, shots and shots on target compared visually (with the full stats table kept)
- [x] Formations: as ESPN publishes them, with the limit stated
- [x] Head-to-head: last meetings from ESPN, all competitions, competition named
- [x] Related news from this site's pipeline (stories tagged with both clubs, else either club around kick-off)
- [x] Live data told apart from periodically refreshed data: a match in play shows a "Live" badge and is fetched
      again every 60 s while the tab is visible (not 30 s: a forced reload reuses ESPN responses for 30 s, so 60 s is
      what really reaches the network); finished matches say "Final", unstarted ones say when updates begin;
      head-to-head says "past results, not live", related news shows its pipeline time
- [x] Unit and e2e tests; README; match screenshot. `CACHE_VERSION` 4 (summary shape changed). Local: 603 unit tests
      in 32 files (12 new in `match-centre.test.js`), 69 e2e (23 tests × 3 widths; 2 new: sections and toggles on a
      finished match, and a live match labelled and re-fetched after a minute); lint/typecheck/format clean; main
      chunk 88 KB gzip, match chunk 6 KB. One unreproduced e2e failure during development (page stuck on "Loading
      page…" under load); 54 repeated runs and the full suite passed afterwards
- [x] Deploy and live check: pipeline 3092631187, `test` 71 s + `pages` 46 s (no pipeline change). Live
      `#/match/401879240` (Man Utd 4–4 Aston Villa): Timeline with the key-events and full-commentary toggle, goals
      with assists by side, "Final" label, head-to-head "Man Utd 3 wins, 1 draw, Aston Villa 1 win" (equals ESPN's
      five listed meetings), related news, no console errors. The browser first showed the previous build until
      reloaded: the old index.html was still in its HTTP cache (see outstanding).

Phase 11 outcome: done. Not built: formation changes (ESPN publishes none; stated on the page); ESPN's
`lastFiveGames` (form is on club pages). Outstanding: after a deploy a returning visitor can be served the previous
index.html from the browser cache for a while (GitLab Pages' default caching; worth checking its headers in Phase 13);
the live poll was tested with a mocked in-play match only (no Premier League match was live during this session);
`noImplicitAny`, deferred majors and v1 open issues 3–10 as before.

Next recommended: **Phase 12 (personalisation)**: multiple followed clubs, favourite players, bookmarked news,
favourite matches, recently viewed, customisable home, theme, optional notifications; `localStorage` only.

ESPN summary check (2026-11-20, 6 finished matches, `site.api…/all/summary?event=<id>`, CORS OK, already used):

- `keyEvents`: goals (with `participants[1]` = the assister when ESPN names one, "Assisted by …" in the text),
  penalties, own goals, yellow and red cards, substitutions, period markers. Already parsed for "Key events".
- `commentary`: 80–120 entries per match with minute, text and a play type (`shot-on-target`, `shot-off-target`,
  `shot-blocked`, `shot-hit-woodwork`, `corner-awarded`, `offside`, `foul`, `handball`, `var---…`, cards,
  substitutions, goals, periods). The full timeline.
- `boxscore`: possession, shots, shots on target and 25 more team figures. Already in "Team stats".
- `rosters[].formation`: **one formation per team**, and no formation-change event in `keyEvents` or
  `commentary` in any match checked. Formation changes can't be shown without inventing them; the page shows the
  formation ESPN lists and says ESPN doesn't publish changes.
- `seasonseries` (type `head-to-head`): the clubs' last five meetings, any competition (`competitionName`), with
  scores and ESPN event ids (the match centre's `/all/summary` loads any of them).
- `news`: ESPN's general football headlines, not about the match: not used. Related news comes from this site's
  own tagged stories instead.
- `lastFiveGames`: each club's last five results (any competition). Not needed: form is already on club pages.

### Phase 13: design and user experience

Phase 12 (personalisation) is skipped for now at the owner's request (2026-11-20); its brief stays above.

Survey (2026-11-20):

- Colours are Tailwind tokens in `src/index.css` (`chalk`, `ink`, `muted`, `line`, `field`, `turf`, `win`, `loss`,
  `draw`, `warn`) plus 24 `bg-white` surfaces, 3 `bg-ink text-white` pills, a hard-coded yellow-card colour and the
  chart colours in `charts.jsx`. The club accent is computed against the light page only (`lib/accent.js`).
- `win`, `loss`, `warn` and `draw` are used both as text on the page and as fills under white text. No single
  colour can do both on a dark page (white text needs a dark fill; text on a dark page needs a light colour), so dark
  mode gives those fills their own value.
- GitLab Pages sends `Cache-Control: max-age=600` for every file and can't be configured (no custom headers), so
  for up to 10 minutes after a deploy a returning visitor can get the previous `index.html`. Fixed in the app: the
  build writes `version.json`; the app checks it uncached and offers a reload when a newer build is live.

- [x] Dark mode: tokens for both themes, a System / Light / Dark control (stored in `localStorage`, applied before
      first paint), club accents and chart colours that pass AA on both, `color-scheme` for native controls. Accent
      test covers all 20 clubs on every dark surface; series colours 3.9:1+ and text 6.7:1+ on the dark page; ESPN
      dark crests (one club, ESPN id 388, has none: falls back to the usual crest)
- [x] Responsive navigation: current page marked (`aria-current`) and visible at 375 px with the theme control
- [x] Skeleton loading in place of "Loading…" text, for sections and lazy pages
- [x] Empty and error states: consistent, with an icon (errors already had one and Try again)
- [x] Search: "/" shortcut from anywhere (never while typing in a field), result count announced once typing
      settles, clear button
- [x] Mobile standings, match cards, player cards: checked at 375 px in both themes; no overflow or clipping
      found, nothing redesigned (the brief: avoid unnecessary redesigns)
- [x] New-version notice (the Pages caching above)
- [x] Tests and README. Local: 613 unit tests in 34 files, 76 e2e (new: dark mode axe and overflow on 12 routes,
      theme button, new-version notice, "/" shortcut and clear button); lint/typecheck/format clean
- [x] Deploy and live check: pipelines 3094136647 and 3094153947 (`test` 73 s + `pages` 40 s). Live
      `version.json` = the deployed commit (`e94628c1`); dark theme applied before first paint with dark crests and
      no broken images; no notice on the current build. The first live check found console 404s for the one club with
      no ESPN dark crest (fallback worked, but noisy): now marked in `clubs.js` and never requested; a fresh tab on
      the home and match pages shows no console errors.

Phase 13 outcome: done. Not built: a redesign of the table, cards or navigation (checked at 375 px in both themes;
nothing fell short, and the brief says avoid unnecessary redesigns); Phase 12 (personalisation), skipped at the
owner's request. Outstanding: README screenshots are light-theme only; the new-version notice was verified by e2e
with a mocked newer `version.json` (on the live site the reload revalidated straight to the new build);
`noImplicitAny`, deferred majors and v1 open issues 3–10 as before.

Next recommended: **Phase 12 (personalisation)**, the one phase of the v2 brief not yet built.

## Version 3: matchday, Fantasy, player analytics and design (from 2026-11-28)

One request covering the whole redesign, so its phases run in one session (overrides "one phase per session").
**Nothing is pushed or deployed and no CI schedule changes without the owner's approval** (overrides the
push-at-end-of-phase rule).

### Survey

- Works and stays: every v1/v2 route, the caching and last-good copy, FPL players / assistant / compare, match
  timeline, pitch layout (`lib/pitch.js`), injury cross-check (rule 3).
- Weak: no page for matchday (fixtures are a column on the home page); match centre is one long column with the
  line-ups as small SVG pictures; no Fantasy squad; player profile is a form-like list with no charts; the header
  wraps on phones and has no route to Table, Matches, Clubs or Players.
- Data limits: ESPN's game log has **no per-match minutes**; ESPN has few player photos; gameweek numbers are FPL's
  only. ESPN's scoreboard does carry scorers and cards (`competitions[0].details`), so no extra requests are needed.
- Baseline screenshots (1440, 768, 375): `review/baseline/` (git-ignored; `REVIEW=<name> npx playwright test review`).

### Design

- Colour: chalk `#f6f7f4` and white in light; deep charcoal `#101214` / `#191d20` in dark; turf `#14532d` primary;
  bright green `#35e08a` for live (a fill or dot with dark text; darker/lighter variant as text); slate secondary;
  unchanged win / draw / loss / warning meanings.
- Type: Barlow Condensed for scores, numbers, countdowns, standings and page titles; Barlow for everything read.
- One loud element: the **scoreboard**, a charcoal slab in both themes (match hero, live cards, gameweek header,
  player hero). The second is the **pitch** (line-ups and squad builder). Everything else stays flat and quiet:
  rules and spacing before boxes, 4–8 px radii, no gradients except turf mowing bands.
- Navigation: one strip under the brand (Home, Matches, Table, Clubs, Players, Statistics, Fantasy), scrolling
  sideways on phones. Hash routes `#/matches?gw=`, `#/table`, `#/clubs`; Players is `#/stats?view=players`.

### Phases

- [x] A. Inspect, baseline screenshots, this plan
- [x] B. Design system and global UI (tokens, header, nav, Table and Clubs pages, cards)
- [x] C. Matchday (`#/matches`) and match centre
- [x] D. Fantasy: dashboard, squad builder, transfer planner, fixture difficulty, insights
- [x] E. Player profile, charts and comparison
- [x] F. Responsive pass at 1440, 1280, 768, 375
- [x] G. Playwright and accessibility
- [x] H. README, screenshots, final QA

### v3 outcome

Done: matchday page and rebuilt match centre; Fantasy planner, transfers, fixture difficulty and insights; player
profiles with charts and a Fantasy panel; richer comparison; new navigation, Table and Clubs pages; responsive and
accessibility spec.

Deployed 2026-11-28 with the owner's approval (pushed to both remotes at 60c35ab; pipeline 3126958771, `test` 77 s +
`pages` 48 s). Live check: `version.json` is 60c35abb; `fpl.json` carries the formation limits; no overflow or
error panels on the main routes at 1440 and 375 px. During Gameweek 12, with Leeds v Coventry in play, the matchday
cards showed LIVE, clock and scorers, and the match centre refetched 60 s after loading (clock 72' to 73'), with no
console errors in a normal browser. ESPN answers a headless Chrome with 403 and no CORS header, so an unmocked headless
check of the live site logs CORS errors that visitors don't get.

Outstanding:

- Per-match minutes (and so a minutes trend) aren't available from the sources used.
- The automated live-state tests use altered recordings; one real match was checked by hand after the deploy.
- The planner doesn't model FPL's free-transfer count, points hits, chips or bench order.
- The squad is per browser: no sync, export or import.
- A carried-over older `fpl.json` lacks the formation limits; the planner then says it is unavailable.
- Phase 12 (personalisation), `noImplicitAny`, deferred majors and v1 open issues as before.

### Prompt corrections (v3)

- "Seven substitutes" contradicts a 15-player squad with 11 starting. FPL's settings (checked 2026-11-28:
  `squad_squadsize` 15, `squad_squadplay` 11) give **four** substitutes; the builder follows FPL.
- Formation limits come from FPL's `element_types` (`squad_min_play` / `squad_max_play`), added to `fpl.json`.
- A minutes-per-match trend can't be drawn: ESPN's game log gives no minutes and FPL's per-match history needs one
  request per player. Shown as unavailable, never derived.

## Goal and full-time celebrations (2026-12-05)

- [x] `src/lib/celebrate.js`: tracker (`observe`) detects new goals and finished matches; unit-tested
- [x] `components/Celebration.jsx`: queue hook + overlay (CSS only, reduced-motion aware), wired into `MatchdayPage` and `MatchPage`
- Limits: the scoreboard's goal details carry no ESPN play id, so goals are deduplicated by per-side goal count
  (`matchId:side:n`); the summary's key events have ids, but both sources share one tracker. A match not seen for
  4 minutes is re-baselined silently; the tracker is in memory, so a browser refresh re-baselines too. Home does not
  celebrate (Match Day and Match Centre only). Abandoned/suspended are recognised from ESPN's status text only.

### Celebrations: hardening round (2026-12-05)

- [x] Full time also fires for a match last seen not finished (`pre` or `in`), including after a long gap such as a
      hidden tab (up to 6 hours); a match first seen finished still never celebrates
- [x] Penalty shootouts: a level score with valid, unequal shootout data names the winner and shows "win on
      penalties (n–n)"; the match score is never combined with it; missing or level shootout data stays a draw
- [x] Goals matched by ESPN event id when every listed goal has one (match centre), else by content (scoreboard);
      the scorer is the first listed goal not yet celebrated, so a goal ESPN keeps listing after VAR is never
      the next scorer; each celebration has its own sequence id (`matchId:goal:n`)
- [x] Goal minute shows without a scorer's name; queue count never negative; dismissal by id; Escape dismisses
- [x] Tests: unit (`celebrate`, `celebration-ui`) and Playwright `tests/e2e/celebration.spec.js` (mocked ESPN
      summaries; 375, 768 and 1280 px; reduced motion; announcements; accessibility scan)
- Updated limits: the 4-minute re-baseline now applies to goals only. Not handled: ESPN dropping an overturned
  goal and listing a replacement before the score ever falls (the replacement is missed); a scorer or minute ESPN
  edits mid-match can look like a new goal on the scoreboard (no ids). Shootouts were tested with synthetic data
  only (the recorded fixtures have none). The e2e spec freezes the page clock so a card cannot expire mid-assertion
  and resumes it for the accessibility scan.
- Not yet seen on the live site: no match was in play when deployed, so a real celebration is unchecked.

## Match Day centre (2026-12-05)

Built in the order summary, pins, live wall, events list; no new polling, provider or dependency (shared ESPN scoreboard poll only). Commit `e2e3a80`; deployed (GitLab pipeline 3158366671).

- [x] **Gameweek summary** (`GameweekSummary.jsx`, `classifyMatch`/`summariseGameweek` in `lib/matchday.js`): played, live, remaining, goals, draws, home/away wins. Played needs a reliable completed status; live goals are counted apart; postponed, cancelled, abandoned and unknown count in none of the three.
- [x] **Pinned matches** (`lib/pins.js`, `Pins.jsx`): `localStorage` key `plh-pinned-matches-v1`, `{version:1, pins:[{id, fplId, home, away, gw, kickoff, pinnedAt, ended}]}`, max 50. Upcoming and live pins never expire; completed/postponed/cancelled pins expire 7 days after first observed (stamp never reset by visits); a match missing from the data is kept; invalid storage reads as empty. Pins appear on Match Day and Match Centre only.
- [x] **Live wall** (`LiveWall.jsx`, `orderMatches`): pinned live, other live, pinned upcoming, other upcoming, completed.
- [x] **Latest events list** (`lib/events.js`, `EventsList.jsx`): stateless, rebuilt from scoreboard `details` each poll; collapsed by default (`aria-expanded`); Match Day and Match Centre ("Key events").
- [x] **Celebrations**: `goalKeys`/`minuteValue` exported; tests for three simultaneous live matches and Match Day to Match Centre hand-over (no repeat). No tracker change needed.
- Tests: 43 unit files / 800 tests; `tests/e2e/matchday-live.spec.js` (1440/1280/768/375, light and dark, axe, reduced motion, pin persistence and expiry). Full Playwright 170 passed, 1 load flake (statistics test, passes alone).

Limits: scoreboard goal details carry no ids (content keys used); own-goal/penalty/red/VAR-overturn samples absent from recorded fixtures; events are ordered by match minute across matches; only the selected gameweek is observed; ESPN gives no completion time, so first-observed time is used.

Remaining: verify against a real live gameweek; push/deploy only on the owner's go-ahead.

### Match Day centre: final QA round (2026-12-05)

Corrective only. Commit `cd570d6` (pushed to GitLab and GitHub).

- [x] **Remaining fixed.** `classifyMatch` has a new status `awaiting`: kick-off reached (`now >= kickoff`) but ESPN still says "scheduled". The old 3.5 h grace that kept such matches in Remaining is gone. Remaining = kick-off still in the future; awaiting matches are in no summary figure and get their own count and note. Live and Completed still need ESPN's status (never time or a score alone). Missing or invalid kick-off = unknown. `groupOfMatch` has a fifth group `awaiting`, shown as its own "Awaiting status" section with an "Awaiting status" / "Result not confirmed" label, never in two sections. The home slab's line (`CountsLine`) now comes from the same `summariseGameweek` as Match Day: "N played, N to play, N awaiting status"; awaiting fixtures are never counted as to play (this corrected a first version that added them to "to play").
- [x] **Event order.** ESPN's scoreboard goal/card `details` carry no timestamp; the match centre summary's `keyEvents` carry an ISO `wallclock`. The summary parser now exposes it as `at` (ms; `CACHE_VERSION` bumped to 6). When every event has `at` the list sorts by it (ties: minute, then key); otherwise by match minute, and the footnote says so ("across matches this is not exact clock order"). Nothing is invented.
- [x] **Match centre events verified end to end** (`tests/e2e/matchcentre-events.spec.js`): goal and red card, expand/collapse, new event after a poll, identical polls add nothing, VAR-removed goal leaves the list and the next goal keeps its own team, empty and missing-field rows, Match Day and match centre agree and navigating back and forth never doubles the goal.
- [x] **Layout decision:** keep Live now / Coming up / Awaiting status / Results / Postponed. Pinned matches lead every section; a card appears once. A single grid would lose the status distinction.
- [x] **Pins:** a visible note at the 50-pin cap ("Pinning another removes the oldest pin"); awaiting counts as active for expiry. Other pin rules were already covered.
- [x] **Celebrations:** unchanged. Tests added for three simultaneous live matches in one look and for the match centre hand-over; no repeat.
- Tests: `npm run check` (lint, typecheck, 43 files / 814 unit tests, build, format) passes; Playwright at `--workers=3`: 192 passed. At the default 6 workers the machine is overloaded and unrelated visibility waits can time out; the old statistics flake (site.spec.js:209, tablet) did not reproduce in 12 stress runs.

### Deployment record (2026-12-05)

Git state and deployment are separate facts.

| Revision                                     | Commit (created 2026-12-05, local time) | On GitHub `main` | On GitLab `main` | GitLab pipeline                                  | Served `version.json`                           |
| -------------------------------------------- | --------------------------------------- | ---------------- | ---------------- | ------------------------------------------------ | ----------------------------------------------- |
| Original Match Day centre                    | `e2e3a80` (11:51)                       | yes              | yes              | 3158366671, success                              | superseded                                      |
| Corrective QA round                          | `cd570d6` (14:43)                       | yes              | yes              | 3158497946, success                              | superseded (was `cd570d66`)                     |
| Plan record and task prompts                 | `d51cf52` (14:57)                       | yes              | yes              | no pipeline of its own; shipped in 3158593387    | included in the build below                     |
| Home "to play" correction and stats test fix | `21b98a4` (15:34)                       | yes              | yes              | 3158593387, success (test, pages and smoke jobs) | `21b98a4b`, checked after the pipeline finished |

Check before relying on this table: `git log origin/main github/main`, `glab ci list`, and `curl <site>/version.json`. A commit is deployed only when the pipeline for it succeeded and the served `version.json` build is its short SHA.

Production smoke test of `cd570d6` (headless Chromium at 1440, 768 and 375 px, real ESPN data fetched by Node, scoreboard altered in the browser for one awaiting and one live fixture): Match Day, summary, Pinned matches, awaiting section, live wall, Remaining equal to the Coming up cards, no duplicate cards, events list, pin persistence after reload, no horizontal overflow and no console errors; the match centre loads with its pin button at all three widths. Not verified in production: real live matches, goal and full-time celebrations and live polling (no match was in play); those are covered by the mocked Playwright tests only. ESPN's CDN refuses headless Chrome's user agent (403, no CORS headers), so the headless run needed ESPN calls made by Node.

Release blockers: none known.

### Review corrections (2026-12-05, after `cd570d6`)

- Home slab: "to play" counted awaiting fixtures; it now uses `summariseGameweek` ("N played, N to play, N awaiting status"). Tests: `matchday-ui.test.jsx` (CountsLine) and a home e2e that compares it with Match Day's Remaining.
- Flaky statistics test (`site.spec.js:209`) had a real cause: Per 90 is driven by the address, so Playwright's `check()` saw the box not yet changed. Now `click()` + `toBeChecked()`; 45/45 under load, previously 3 failures in 45.
- My own summary test read figures before live scores arrived; now uses retrying assertions.
- Checks: `npm run check` (43 files / 816 unit tests, lint, typecheck, build, format) and `npx playwright test --workers=3` (195 passed, 48 skipped by design: the width-specific layout tests run on one project only). Committed as `21b98a4`, on GitHub and GitLab, deployed by pipeline 3158593387.

- Browser QA of `99df69bc` found one cosmetic defect: an event row's score such as "(2–0)" could break across two lines at 375 px. Fixed in `EventsList.jsx` (score in a no-wrap span; row text unchanged) with a unit test and a long-name e2e assertion. Committed as `85454b6`; deployed with `9ca500b` by
  GitLab pipeline 3204967827 (live `version.json` read `9ca500b3` on 2026-12-15).

## Version 4: product expansion, eight goals (roadmap, 2026-12-15)

Spec: `CLAUDE_CODE_MASTER_REQUIREMENTS_PREMIER_LEAGUE_HUB.md` (at the repo root, untracked). One phase per session, in
the spec's order. **No commit, push, deploy or schedule change without the owner's approval** (spec §8; overrides the
push-at-end-of-phase rule). Each phase session writes its own task detail; this section fixes scope, order, contracts
and the facts checked so far.

### Baseline (checked 2026-12-15)

- `main` at `99df69bc`, equal on `origin` (GitLab, deploys) and `github`. Live `version.json` is `99df69bc`; live
  `meta.json` `ok`, 57/57 feeds, 20/20 rosters.
- Uncommitted, not part of this roadmap: the event-score wrapping fix (`EventsList.jsx`, its two tests, and the note
  above). Untracked: `.claude/settings.json`, the spec file.
- `npm run check` passes with those changes in the tree: 43 files / 817 unit tests. Main chunk 94.85 KB gzip (budget
  about 150). Playwright was not run in this session.

### What exists, per goal

| Goal | Already there (extend)                                                                                                    | Missing                                                                                            |
| ---- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1    | `useMyClub`, news tagged by club and ESPN player id, categories, credibility, clustering, `pickBriefing`, `lib/search.js` | Following several clubs or any player, dashboard, personal ranking and filters, fixtures in search |
| 2    | `lib/matchday.js` status model, `useGameweekMatches`, `useSharedPoll`, pins, live wall, events list, celebration tracker  | Date view, event filters, yellow cards from the scoreboard (parsed out today), notifications       |
| 3    | `lib/fpl.js`, `lib/squad.js`, planner, one-player assistant, FDR, blank/double                                            | Multi-transfer scenarios, hits, captaincy view, chips, snapshots, export/import                    |
| 4    | `meta.json`, `asOf`/`carriedOver`/`missing`, `validate-data.mjs`, `smoke.mjs`, `plhDiagnostics()`, health floor           | Public status page, per-part age on it, check after scheduled refreshes                            |
| 5    | `version.json` new-version notice, last-good copy in `localStorage`, precompression                                       | Manifest, icons, service worker, offline states, cache controls                                    |
| 6    | `parseEvent`/standings parsers, `stats.json` (two seasons of team figures)                                                | Archive pipeline, season files, UI                                                                 |
| 7    | `ComparePage.jsx`, per-90 rules, position suggestion, `athleteSeason` loader                                              | Metric groups, sample thresholds, season choice, passing and defending                             |
| 8    | `league.json` (all 380 FPL fixtures), FDR in `fpl.json`, blank/double logic, timezone formatting                          | Month and agenda views, filters, `.ics`                                                            |

### Data feasibility (probed 2026-12-15)

| Need                              | Result                                                                                                                                                                                                                                                                                                         | Verdict                                              |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Date browsing (goals 2, 8)        | ESPN scoreboard `?dates=YYYYMM&limit=100` returns a whole month (December: 60 events, same count as FPL; 645 KB raw, about 48 KB gzipped). Single day works. Day ranges still return 400. CORS OK                                                                                                              | Feasible: one request per month viewed               |
| Historical tables                 | ESPN standings `?season=` 2002-03 to 2025-26: every season has 20 clubs, 38 games each, goals for = against, wins = losses, champions as remembered, not yet compared with a named source. 2001 and earlier are empty                                                                                          | Feasible from 2002-03                                |
| Historical fixtures and results   | Scoreboard answers for 2004, 2010, 2025 dates; club schedules back to 2001. No matchweek numbers                                                                                                                                                                                                               | Feasible by date; no rounds. Full coverage unchecked |
| Historical team statistics        | ESPN core API. Possession is 0 for 2003, 2008, 2015; passes and tackles 0 for 2003                                                                                                                                                                                                                             | Partial: per-season coverage list, 0 means missing   |
| Historical player leaders/figures | Leaders for 2002, 2003, 2015, 2025 (names need one request each). Season figures for players (minutes, passes, tackles) at 2008, 2015, 2025. No xG in any                                                                                                                                                      | Feasible, metrics limited                            |
| Multi-gameweek expected points    | FPL gives `ep_next` for the next gameweek only                                                                                                                                                                                                                                                                 | Not available beyond one gameweek                    |
| Free transfers                    | Rules in `game_settings`: `max_extra_free_transfers` 4, `transfers_cap` 20. A visitor's current count is not public                                                                                                                                                                                            | Visitor types it in                                  |
| Points hit per extra transfer     | **Not in FPL's data**                                                                                                                                                                                                                                                                                          | Assumption (4), labelled and editable                |
| Chips                             | `chips`: wildcard, free hit, bench boost, triple captain, one each for GW 1/2–19 and 20–38. A visitor's used chips are not public                                                                                                                                                                              | Windows from FPL; use is typed in                    |
| Event stream                      | Scoreboard: goals, penalties, own goals, red and yellow cards. Substitutions, VAR and half-time need one match summary per match                                                                                                                                                                               | League-wide: scoreboard only; more for open/pinned   |
| Notifications                     | MDN, read 2026-12-15: `new Notification()` throws on nearly all mobile browsers; use a service worker's `showNotification`. WebKit's 16.4 post (2023): iOS only for a Home Screen web app, asked after a tap. Not tested on a device. No alerts while the site is closed without a push service (out of scope) | In-page and desktop in phase 2; mobile after phase 5 |
| PWA on Pages                      | A worker at `/premier-league-hub/sw.js` can control that path. Pages sends `max-age=600` and takes no custom headers. No `sw.js` today                                                                                                                                                                         | Feasible                                             |
| Provider terms                    | ESPN and FPL endpoints are unofficial and undocumented; no reuse licence was found or checked                                                                                                                                                                                                                  | Open risk, see register                              |

### Prompt corrections (v4)

- "Date ranges need several scoreboard days": a month is one request (always pass `limit`). The notes in Prompt
  corrections (Phase 3) and `data.js` are right that day ranges fail; months were not tried then.
- Goal 3 cannot work out hit costs "from official settings": FPL publishes no hit cost.
- Goal 6 cannot show gameweek or round filters for past seasons: ESPN has no matchweek numbers.
- Some standings point adjustments are not in `deductions` (2009-10 Portsmouth: 9 points short, `deductions` 0).
  Show ESPN's points and flag the difference; never recompute a table from W and D.
- Notifications cannot be complete in phase 2 (see the matrix).
- Phase 5 task text listed eight preference keys that must survive clearing: also `plh-theme`,
  `plh-pinned-matches-v1` and the older ones exist, so clearing is an allowlist of what it deletes (`plh-*` caches and
  `plh-cache-v<N>` keys), never "everything except these". (`plh-alerts-on` is only a notification tag, not a key.)
- Playwright's `context.route` cannot intercept a service worker's own script fetch (checked, with and without the
  experimental env var), and headless Chromium always denies notification permission: both limit what e2e can show.
- One origin for all of a user's GitLab Pages projects: every `mushahidur.gitlab.io` project shares
  `localStorage` and Cache Storage. Keys and cache names must start `plh-`, and cleanup must only delete those.

### Order and dependencies

```
1 Personalisation ──> 2 Match Day 2.0 ──> 8 Calendar (reuses 2's month loader and date grouping)
        │                    └─> 5 PWA ──> mobile notifications (finishes 2)
        └─> followed-club filters in 2 and 8
3 FPL (independent)         4 Monitoring (independent; 5 and 6 extend its validators and smoke list)
6 Archive ──> 7 season-over-season comparison (7's same-season part needs nothing)
```

Order stays 1–9 as in the spec, which already puts monitoring before the archive, so its new pipeline output lands on
hardened validation. If mobile alerts matter early, one swap is reasonable: **5 moves up to third**.

### Navigation, routes, contracts

No new top-level items (there are seven already): My Football is a Home mode; Calendar is a view under Matches; Archive
is reached from Table and Statistics; Data status is linked from the footer.

| Route (all validated in `route.js`)                                        | Phase |
| -------------------------------------------------------------------------- | ----- |
| `#/?home=mine\|league`, `#/search?q=&type=`                                | 1     |
| `#/matches?gw=` (unchanged), `?view=date&date=YYYY-MM-DD&show=&who=&club=` | 2     |
| `#/fpl?view=planner\|captain\|chips` (existing views unchanged)            | 3     |
| `#/status`                                                                 | 4     |
| `#/archive?season=&view=table\|results\|clubs\|leaders&club=&vs=`          | 6     |
| `#/compare?a=&b=&mode=&season=`                                            | 7     |
| `#/matches?view=calendar\|agenda&month=YYYY-MM&date=&show=&club=&venue=`   | 8     |

Storage (all versioned, checked field by field, bounded):

- `plh-my-club-v1` unchanged: the primary club, counted as followed without being stored twice, so nothing migrates.
- `plh-follows-v1` `{version:1, clubs:[slug], players:[{id,name,club}], homeMode}`; up to 20 clubs, 50 players. A slug
  no longer in `clubs.js` is kept and shown as unavailable. `name` and `club` are last-seen labels only.
- `plh-notify-v1` (choices) and `plh-notified-v1` (seen event keys, 48 h), phase 2.
- `plh-fpl-squad-v1` unchanged; `plh-fpl-snapshots-v1`, phase 3.

### Phases

#### Phase 0: baseline audit and design (this session)

- [x] Git, remotes and deployment checked; existing code mapped; data probed; order, routes, contracts and risks set

#### Phase 1: personalisation and My Football (goal 1)

- [x] `lib/follows.js` + shared store (cross-tab), tests for corrupt, old and unavailable values
- [x] Follow buttons: club pages, club grid, squads, player pages; watchlist
- [x] Home "My Football" / "League overview"; default stays League overview for existing visitors; first-run prompt
- [x] Dashboard from `standings` + `league.json` (next, last, form) and `stats.json` (player figures); roster only for
      followed players' clubs, for availability and injury notes
- [x] Deterministic personal ranking with a "why you see this" label; filters; league-wide headlines kept apart
- [x] Search: fixtures from `league.json`, type filters, keyboard movement
- [x] Unit, component, e2e, axe at 375–1440; README; screenshots

**Deployed 2026-12-15:** `b19f287`, pushed to GitLab and GitHub with the owner's approval; GitLab pipeline 3205157631
succeeded; live `version.json` read `b19f2874`, `npm run smoke` passed and My Football loaded without console errors.

- Evidence: `npm run check` (50 files / 882 unit tests, main chunk 96.26 KB gzip, was 94.85);
  `npx playwright test --workers=3` 216 passed, 57 skipped by design. An earlier full run had 6 failures: a search
  assertion made ambiguous by the new Compare link (fixed), and three tablet timeouts that did not recur in two later
  runs (cause not established; most likely machine load).
- Decisions: the "League-wide" filter shows the headlines that are not about anything followed; a full follow list
  refuses the new follow (50 players) rather than dropping an old one; the primary club has no Follow toggle; export
  and import (spec 3.3, "if it improves portability") left out.
- Requests: My Football adds nothing for clubs; one ESPN roster per club with a followed player (20 at worst), plus
  `stats.json` and `fpl.json` when a player is followed. Search now also reads `league.json`.
- Not checked: a real phone or a screen reader; live matches (tests use altered or fixture states); the dashboard
  against today's live providers.

#### Phase 2: Match Day 2.0 (goal 2)

- [x] `lib/fixtures.js`: viewer-local day grouping, DST and year-end tests; both months where a day straddles a
      boundary (the loader itself is `LOADERS.months` in `data.js`)
- [x] Date view beside Gameweek; filters in the address; gameweek numbers only from FPL
- [x] Event stream: yellow cards kept, filters; `CACHE_VERSION` 7
- [x] Yellow cards are in a separate `bookings` list, so goal keys and scorers cannot change; the existing celebration,
      events and matchday tests pass unchanged
- [x] Opt-in alerts (in-page; browser where the constructor works), deduped across tabs and reloads
- [x] Today's matches keep one shared one-minute poll; summaries only for pinned live matches with the list open

**Deployed 2026-12-16:** `1e28583`, pushed to GitLab and GitHub with the owner's approval; GitLab pipeline 3210182167
succeeded; live `version.json` read `1e28583e`, `npm run smoke` passed and the date view loaded from the live site.
Full Playwright on that commit: 243 passed, 86 skipped by design, 1 failed (a 30 s timeout in test setup; passed
when re-run alone).

- Evidence: `npm run check` passes (54 files / 941 unit tests, main chunk 98.18 KB gzip, was 96.26); full `npx playwright test --workers=3` 242 passed, 84
  skipped by design, 1 failed (a 30 s timeout inside axe on the mobile My Football test; it passed when re-run). That
  run predates the last two small fixes (alert settings heading, when alerts stay silent for screen readers); the
  match, celebration and My Football specs were re-run after them: 130 passed, 44 skipped. In earlier `npm test` runs,
  while other test runs loaded the machine, `search-ui` and `myfootball-ui` tests hit the 5 s timeout; on an idle
  machine two runs and `npm run check` passed 941/941. Cause not established beyond load. The date view was also
  opened against ESPN's live month feed (60 matches for December, no console errors).
- Decisions: `&span=weekend` added to the date route for "This weekend"; a month of matches is never saved in
  `localStorage`; event-stream filters are not in the address; the Gameweek view's own filters are unchanged; live
  cards get no extra "latest event" line (scorers and red cards with minutes are already there); a goal alert's key
  includes the scorer, so a goal after one ruled out by VAR is told when a different player scores it (not when the
  same player does).
- Changed for the Gameweek view too: its "Latest events" list now has filters, yellow cards and half-time / full-time
  rows. Full-time rows of matches finished in the last 4 hours sort above goals of matches still in play.
- Requests: one ESPN request for the month being viewed (two across a month end), again on each revisit more than 30 s
  later and on each 10-minute refresh, since months are not saved; today's scores from the per-day scoreboard once
  a minute only while a match is on. Alerts add nothing unless a followed or pinned match is on, then that day's
  scoreboard once a minute; with browser notifications on, also while the tab is hidden. `league.json` is read on any
  page when alerts are on. Measured on the Gameweek page with a pinned live match: alerts added no scoreboard request
  in three minutes; if the two timers were more than 30 s apart, today's scoreboard could be asked for twice a minute.
  No pipeline or CI change.
- Limits: alerts need an open tab; most phones cannot show browser notifications until phase 5; two tabs checking in
  the same instant could both show an on-page alert; an alert shows on the page only in the tab that claimed it; without browser notifications a hidden tab is not checked.
- Not checked: a real phone or screen reader; a live match (half-time depends on ESPN's "HT" status text, and the
  postponed shape is assumed from the parser's existing handling); real browser notifications (stubbed in tests).

#### Phase 3: FPL (goal 3)

- [x] Scenarios (several out and in), validation through `squad.js`; free transfers typed in; hit value labelled
- [x] Captain view (components shown, no score); chip planner from `chips` (add to `fpl.json`, validated)
- [x] Snapshots, compare, JSON export/import with size and field checks

**Deployed 2026-12-16:** `da9e8a8`, pushed to GitLab and GitHub with the owner's approval; GitLab pipeline 3210416513
succeeded; live `version.json` read `da9e8a8d`, `npm run smoke` passed and the live `fpl.json` carries `season`, `chips`
and the saved-transfer rule.

- Evidence: `npm run check` passes (58 files / 1009 unit tests, was 941; main chunk 98.50 KB gzip, was 98.18; Fantasy
  chunk 26.3 KB). Full `npx playwright test --workers=3` on the finished code: 263 passed, 91 skipped by design, 0
  failed. `node scripts/fetch-data.mjs` wrote a valid `fpl.json` from live FPL data (season 2026-27, 8 chip windows,
  577 players), and the chip, captain and planner views showed it without console errors.
- Partial against the spec: chip "scenarios" are one plan per chip window plus the gameweeks of a window side by side;
  two whole chip plans can't be compared with each other. No printable squad summary (optional).
- The recorded e2e `fpl.json` (20 November) now also carries goals, assists, chips, season and the transfer rule taken
  from FPL on 16 December.
- Added to `fpl.json`: `season`, `chips`, `rules.extraFreeTransfers`, players' `goals` and `assists`; all optional on
  read, so a carried-over older file still validates and the chip view says the list is missing. `CACHE_VERSION` 8.
- Storage: `plh-fpl-scenarios-v1`, `plh-fpl-chips-v1`, `plh-fpl-snapshots-v1`, each stamped with the season.
  `plh-fpl-squad-v1` unchanged.
- Routes: `#/fpl?view=planner|captain|chips`; snapshots sit under My squad.
- Assumptions, labelled in the UI because FPL's data does not state them: 4 points per extra transfer (editable), one
  more free transfer each gameweek, no hit with a Wildcard or Free Hit, one chip a gameweek.
- Decisions: the club-limit message now names the club (it showed the slug); blank and double gameweeks come from
  `league.json` (all fixtures), FPL's difficulty from `fpl.json` (next six gameweeks only); `transfers_cap` is not
  used (meaning not confirmed); no multi-gameweek projection (FPL gives
  the next one only).
- Requests: none added except `league.json` on the chip view (already used elsewhere, same cache). Pipeline: the same
  two FPL responses. No CI change.
- Not checked: a real phone or screen reader; a double or blank gameweek in live data (tested with altered data);
  a season rollover; keyboard focus on the existing Reset squad confirmation (from before this phase, it drops focus).

#### Phase 4: monitoring (goal 4)

- [x] `#/status` from `meta.json` and each file's `asOf`/`carriedOver`/`missing`; no error strings or URLs
- [x] Schema checks for new fields; degraded versus broken in `smoke.mjs`
- [x] Scheduled-run check: owner approved 2026-12-16; the two `when: never` lines are removed from the `smoke` job (committed as `d071f0c`; schedule itself unchanged)

**Deployed 2026-12-16:** `5d44d76`, `67080a6` and `d071f0c` pushed to GitLab and GitHub with the owner's approval; GitLab
pipeline 3210702357 succeeded (its smoke job included); live `version.json` read `d071f0ca` and `npm run smoke` passed.

- Evidence: `npm run check` passes (60 files / 1038 unit tests, was 58 / 1009); full `npx playwright test --workers=3` 278 passed, 94 skipped by design, 0 failed; `#/status` is in the 375 to 1440 px sweep with axe (light at 1440, dark at 375). `node scripts/fetch-data.mjs` passed the new checks on live data (57/57 feeds, `gaps` 0), and `npm run smoke` passed against the live site.
- Decisions: the page reads `meta.json` only, which the same run fills with every file's `asOf`, `missing` and
  `carriedOver`, so no other file is downloaded (`smoke.mjs` is what checks the files themselves are served and
  valid). The parser keeps numbers, dates, flags and known part names; no text from the file can reach the page. The
  report is never saved in the browser. A part older than 10 hours is "delayed" even if also carried over. ESPN data
  fetched by the browser is listed without a status. An older report without a summary reads "Not reported".
- The recorded e2e `meta.json` (19 November) gained `status`, `problems`, `rosters` and the three summaries: rosters and
  player counts are from the pipeline run of 16 December, summary dates are set to the recording's run. The status
  screenshots show these.
- Added: `stats.gaps` in `meta.json`; checks for `meta.json`'s status, problems and summaries (only when present),
  `fpl.rules.perPosition`, `league.season` and the names in `carriedOver`; `plhDiagnostics.reset()`.
- Smoke: broken = wrong build, a written file not served, a failed schema check, under 100 stories, or data 24 hours
  old; degraded = carried over, missing parts, degraded run, data over 10 hours old, a file never written because its
  source failed (this was "broken" before), or data older than the pipeline. In a pipeline it now waits for data newer
  than the pipeline (`CI_PIPELINE_CREATED_AT`), not only for the build id, which a scheduled run does not change.
- Requests: one same-origin `meta.json` per status page visit. CI: no change; main chunk 100.12 KB gzip (was 98.50).
- Not checked: a real phone or screen reader; the smoke job inside a GitLab pipeline with these changes; a real
  degraded run (tested with altered data).
- Left as before: `meta.json` itself is public and holds feed addresses and redacted error codes (the page does not
  show them).

**Scheduled-run check, for the owner to decide.** The change is to delete two lines from the `smoke` job's `rules` in
`.gitlab-ci.yml` (no change to the schedule itself):

```diff
   rules:
-    - if: $CI_PIPELINE_SOURCE == "schedule"
-      when: never
     - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
```

Cost at 6 runs a day (183 a month), from the measured 18 s job: about **55 minutes a month**, so about 225 of the 300
budget (170 today, 1 to 15 December rate). Counted the README's way (every job a full minute) it is 183 minutes, which
with 183 for the scheduled `pages` runs and about 90 for 30 pushes is over the 400 free. A run that has to wait for
Pages can take up to 3 minutes. A cheaper alternative is one check a day from a second schedule (about 9 minutes a
month measured, 30 rounded), which needs a new schedule and a variable in the rules. Until then a stopped or broken
refresh shows on `#/status` as "Delayed", and the next push's smoke job checks the files.

#### Phase 5: PWA (goal 5)

- [x] Manifest and own icons (192, 512, maskable); small hand-written worker; `version.json` never cached
- [x] Offline and saved-copy labels; a saved score never shows as LIVE; clear caches without clearing preferences
- [x] Finish mobile notifications

**Deployed 2026-12-17:** `29c3752` and `9d43d61` pushed to GitLab and GitHub with the owner's approval; GitLab pipeline
3210893004 succeeded; live `version.json` read `9d43d612` and `npm run smoke` passed. On the live site in Playwright's
Chromium the worker registered at the site path and activated, and an offline reload opened the app (cache
`plh-shell-9d43d612`). The Claude app's embedded browser refused to register it ("unknown error fetching the script"),
which is a limit of that browser, not seen in Chromium. Real phones are still untested.

- Evidence: `npm run check` passes (63 files / 1102 unit tests, was 60 / 1038); full `npx playwright test --workers=3`
  (399 tests): 293 passed, 107 skipped by design, 2 failed. One was this phase's own assertion (a regex that missed
  "LIVE" glued to the clock; fixed, the whole `pwa.spec.js` then passed: 17 passed on three widths). The other was
  `#/stats` at 390 px reporting horizontal overflow once under load; it passed alone and in the three earlier full
  runs, and its cause is **not established** (not touched by this phase). Before that an earlier full run had caught a
  real bug (a browser that blocks workers resolves `register()` with nothing; fixed, unit-tested). Also: `tests/e2e/pwa.spec.js` runs the worker's lifecycle in Chromium (first
  install, update, offline boot, cleared copies, no worker support) with axe at 375, 768 and 1280 px (offline bar in
  light and dark). Main chunk 102.27 KB gzip (was 100.12); `sw.js` is its own file, 8 KB (3 KB gzipped).
- Decisions: the worker keeps the **shell only** (page, every script and stylesheet of the build, latin fonts, manifest,
  192 px icon, about 34 files). Data files, `version.json`, `sw.js`, ESPN requests and crests pass through untouched:
  a worker-cached `league.json` or scoreboard would look fresh to `loadSource` (`savedAt` = now, `fresh` true) and
  remove the "saved copy" label; the app's own last-good copies in `plh-cache-v8` already do that job, with their
  real time. Crests are not cached (unbounded and opaque cross-origin), so offline they show as empty boxes.
  Navigations are network first (`no-cache`, 5 s), then the saved page. Install fetches with `cache: "reload"` and
  fails if the page names another entry script than this build's (a deploy mid-install). A new build waits; Reload in
  the "new version" bar posts SKIP_WAITING (no automatic skipWaiting, so no refresh mid-match). `register` uses
  `updateViaCache: "none"`. `caches.match` uses `ignoreVary`: files are saved by address, the browser's request
  carries Accept-Encoding, and without it every lookup missed (found in the first offline test).
- A false "new version" bar was possible: pages load network first, so the first visit after a deploy already runs the
  new build while the old worker still controls it and the new one waits. `pwa.js` now asks a waiting worker which
  build it is (message channel, 1.5 s) and, when it is this page's own, lets it take over silently; only a different
  build shows the bar (an unanswered worker also shows it). Same path covers Reload after a version.json notice.
- One failed poll must not stop live polling: `useSource` now also returns `rawData`, and the match page polls from
  that (the shown copy is not live after a failure, the match still is). A unit test fails without the change.
- Saved scores: `useSource` returns live-kind data (scoreboard, scoreboards, schedule, summary, months) from a saved
  copy, or after a failed refresh, with ESPN's "in" changed to "pre" (`unliveData`). So the LIVE pill, "Live now",
  the live count, polling and alerts all stop treating it as in play without touching each component. The match then
  reads as awaiting a result and the section says "saved copy from <time>". Live data returns the moment a fetch works.
- Offline state: `navigator.onLine` plus the network layer's own results (`lib/online.js`: two network failures in a
  row with no success means "unreachable"). A bar under the header, "· saved copy" on every source line, an offline
  wording on the error box (and its "Try again" disabled), `online` triggers one `refreshAll()`. Alerts keep their
  persisted keys, so reconnecting announces nothing twice.
- Clear saved copies (on `#/status`, "Offline use and saved copies"): deletes Cache Storage names starting `plh-` and
  `plh-cache-v<N>` keys only, then asks the running worker to save the shell again (registering the same file again
  does nothing: found in the first e2e run). Unit test seeds the eight preference keys plus theme and pins and
  asserts every one survives. Disabled offline, so the site cannot strand itself without a shell.
- Notifications: `showBrowserNotification` is now async and prefers `registration.showNotification` (data carries the
  match id; the worker's `notificationclick` focuses an open tab or opens `#/match/<id>`, digits only), falling back
  to `new Notification`. Still foreground-only: no push service, so nothing arrives with the site closed. iOS needs
  the site added to the Home Screen first (the text says so).
- Install: a button only after `beforeinstallprompt`; otherwise browser-specific steps (iOS gets the Share steps);
  nothing when already standalone.
- Smoke: `judgeShell` checks `sw.js` is served with the live build id and the manifest has a name, `start_url` and
  192 and 512 px icons (an error otherwise).
- Playwright: `serviceWorkers: "block"` in the config for every other spec (a worker would answer requests
  `page.route` mocks); only `pwa.spec.js` allows them. Playwright's routes cannot intercept a worker's own script
  fetch (tried `context.route`, with and without `PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS`), so the "new
  release" test serves the site through a second local server that changes `sw.js`'s build id.
- Requests: one `sw.js` check per page load (browser, uncached) and per hourly return to the tab; install fetches the
  shell once per build (about 34 files; 300 KB gzipped). No new request from the pages. CI: no change.
- Not checked: the offline bar at exactly 1024 and 1440 px (the e2e projects are 1280, 768 and 375), keyboard-only use of the install and clear buttons (both are plain buttons), a real phone (install, Home Screen, iOS notifications, a notification tap); `showNotification` in
  headless Chromium (permission is always denied there, so only unit tests cover it); a Pages deploy (`max-age=600`
  on `sw.js` is bypassed by `updateViaCache: "none"` and the 24 hour browser rule, not measured); the CDN's
  response to `Vary`; the smoke job against a deployed worker.
- Left: the hourly `reg.update()` is the only update trigger besides navigation; no "last updated" indicator for the
  shell itself.

#### Phase 6: archive (goal 6)

- [x] First: full coverage audit per season (results counts, statistics fields), compared with a named reference
- [x] One compact file per season, built once and carried over; club names and ids come from ESPN's data, not
      `clubs.js` (the `no-club-names` test)
- [x] Archive UI (`#/archive`), validators, smoke, status entry, unit/component/e2e tests with axe, README, screenshots
- [x] **Decided 2026-12-17: option B, committed to `archive-data/`.** (was: completed seasons carried over from the live site, or committed to the repo (options
      and numbers under "Owner decision" below; the carry-over mechanism is built, season files now committed) )

**Coverage audit (2026-12-16, before building).** Every number below was measured by a script that fetched all 24
completed seasons (2002-03 to 2025-26): 24 standings, 288 scoreboard months, 480 club statistics, 24 leader lists, 40
club schedules. Scripts: `audit.mjs`, `audit2.mjs`, `statcmp.mjs`, `sched.mjs` in the shared notes folder (not in the
repo). **Reference sources:** football-data.co.uk `mmz4281/<yy><yy>/E0.csv` (every fixture, score, shots, corners,
fouls and cards; used for checking only, nothing from it is stored or shown) and Wikipedia "Premier League Golden
Boot" (top scorer per season). Neither is an official source; where ESPN and a reference agree, two unrelated
datasets agree, which is evidence but not proof.

| What                        | Result                                                                                                                                                                                                                                                                                                                                                                                                         | Verdict                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Final tables                | ESPN standings `?season=` for 2002-03 to 2025-26: 20 clubs, 38 played each. Games played, goals for and against agree with the reference in all 24 seasons; points agree except where ESPN deducted them (below)                                                                                                                                                                                               | Use ESPN's table and points as given                                                   |
| Results, 2008-09 to 2025-26 | Scoreboard months give exactly 380 full-time matches with the reference's score in every one (except 2009-10, below); a table built from the results equals ESPN's in every club                                                                                                                                                                                                                               | Verified, complete                                                                     |
| Results, 2002-03            | 380 of 380, but **2 scores differ** from the reference (Fulham 2-1 listed 1-1, Birmingham 2-0 listed 1-0). ESPN's own table agrees with the reference, so 4 clubs' results do not add up to the table. 51 postponed entries are duplicates                                                                                                                                                                     | Flag the 4 clubs and the 2 fixtures                                                    |
| Results, 2003-04            | At the first fetch (2026-12-16) the scoreboard returned **16 empty event shells** (`{}`, per-day requests too): 364 of 380. **A few hours later the same requests were complete**, so this is intermittent. The club schedule endpoint always had all 380; merged in, all 380 equal the reference and the table agrees                                                                                         | The builder fills from club schedules whenever fewer than 380 are found                |
| Results, 2004-05            | 1 empty shell at the first fetch (Portsmouth 0-1 Bolton, 2004-11-27), complete later; filled from the schedule it equals the reference                                                                                                                                                                                                                                                                         | Same                                                                                   |
| Results, 2005-06 to 2007-08 | 380 full-time; 114, 10 and 9 postponed/abandoned entries are stale copies of fixtures that were replayed                                                                                                                                                                                                                                                                                                       | Keep full-time only, one per home/away pair                                            |
| Results, 2009-10            | 737 events: ESPN labels 357 of the 380 matches twice (once under a 2013-14 season slug, with a different event id)                                                                                                                                                                                                                                                                                             | De-duplicate by home/away pair, prefer the right season                                |
| Point deductions            | Everton 2023-24 (-8) and Nottingham Forest (-4) are in ESPN's `deductions`. **Portsmouth 2009-10: ESPN 19 points, 28 from W/D, `deductions` 0** (a 9-point deduction ESPN does not record)                                                                                                                                                                                                                     | Show ESPN's points, flag the gap, never recompute                                      |
| Matchweek numbers           | None in ESPN for any past season                                                                                                                                                                                                                                                                                                                                                                               | No gameweek filter in the archive; browse by month                                     |
| Team statistics (core API)  | Possession is 0 in 23 of 24 seasons, expected goals in all 24; passes, tackles, interceptions 0 in 2002-07 and partly 2021-23; corners 0 in 2002, 2003, 2007, 2012-19, 2025. Where non-zero they **disagree with the reference** (shots exact in 0 of 20 clubs for 2006-12, cards off in 2006, 2007, 2011), and `totalGoals` disagrees with ESPN's own table in 2002, 2003 and 2007 (Man Utd 2007-08: 49 v 80) | **Not archived.** The club view uses figures derived from the verified results instead |
| Player leaders              | `/statistics?season=` returns 50 scorers and 50 assisters with names and clubs. Top scorer agrees with the Golden Boot list in 21 seasons. **Wrong in 2006-07** (Drogba 60 goals) and **2011-12** (van Persie 13, real 30); **empty for 2020-21** (retried). The rest of each list, and every assist list, has no reference                                                                                    | Archive 21 seasons, top scorer cross-checked, rest labelled                            |
| xG, per-90, ratings         | Not in any past season                                                                                                                                                                                                                                                                                                                                                                                         | Not offered                                                                            |

**Decisions from the audit.** Archive range 2002-03 to 2025-26 (24 seasons; earlier seasons have no standings). Per
season: ESPN's table, the results (full-time only), club summaries derived from the results, and leaders where the
check passes. Each file carries its own `coverage` (counts, what was filled, what was flagged). Requests for a full
backfill: 24 x (1 table + 12 months + 1 leaders) + 40 schedules = about 380, not the roughly 1,000 first estimated,
because club statistics are dropped.

**Built and checked (2026-12-16).** Files built from the live ESPN responses for all 24 seasons: 9,118 of 9,120 results
equal the reference (the 2 are the 2002-03 scores above, flagged in that season's file). The 2003-04 and 2004-05 fill
was checked by replaying the audit-time responses with the shells (16 and 1 matches filled from live club schedules):
380 of 380 equal the reference and the table agrees (0 flags). 22 seasons have 0 flags; 2002-03 has 4 (clubs whose
results do not add up to ESPN's table) and 2009-10 has 1 (Portsmouth's 9 points). Leaders pass for 21 seasons, rejected
for 2006-07 and 2011-12, none for 2020-21. A full build: 336 requests in 3.9 s, 433 KB raw / about 80 KB gzipped in all
(a season file 15-18 KB, about 4.4 KB gzipped; index 11.8 KB, 2.8 KB gzipped).

- **Rules, as code** (`scripts/lib/archive.mjs`): skip empty shells; full-time only; both clubs in that season's
  table; one event per home and away pair, preferring the right season slug; short season filled from the 20 club
  schedules with identical scores required on the overlap; reconcile results and points with ESPN's table into
  `flags`; a leaders list needs goals <= 38 and, where a Golden Boot winner is known (`SCORER_REFERENCE`, Wikipedia
  read 2026-12-16), the same top scorer. Months are requested with `limit=200` and refused if one fills it (the app's
  own `URLS.scoreboardMonth` uses 100; December 2009 alone has 108 events, harmless for the current season only).
- **Pipeline:** `scripts/build-archive.mjs` (the builder; also `ARCHIVE_BUILD=missing` in `fetch-data.mjs`) and a
  carry-over in `fetch-data.mjs` (local `archive-data/` or `public/data/archive/`, else the live site; a season it
  cannot get is `missing`, never rebuilt; never stops the news deploy). `meta.json` has an `archive` summary; the
  status page lists it once there is something to report (no fault is shown before the first build); smoke checks
  `archive/index.json` (a warning, not an error, while it was never built). `public/data/archive/` is git-ignored.
- **UI:** `ArchivePage.jsx` (lazy, 4.7 KB gzipped; main chunk 104.4 KB, budget 150), reached from Table and
  Statistics. Table (ESPN's points, deductions marked, flags listed), Results (by month; club; club against a rival,
  loaded from the season's file only), Clubs (figures worked out from the results, finish in every season from the
  index), Top scorers (status in words; club is the player's latest that season). Coverage line per season and a
  panel for all seasons with what is left out. Season files and the index are in `NEVER_SAVED` (not in localStorage).
- **Not done / not checked:** results do not link to the match centre (not checked whether ESPN's match summary works
  for 2002-era event ids; the 2009-10 duplicates have two ids); the carry-over from the live site was exercised only
  with fakes (there is no archive live yet) and its timing was measured with 25 fetches of `stats.json` (161 KB each,
  4 at a time: 0.7 s); crests of clubs that left the league may be missing from ESPN's CDN (hidden, empty alt);
  kick-off times are not shown; assists and all but the top scorer were not cross-checked; no real-phone check.

**Owner decision: where do completed seasons live?** Built once, then either:

- **A. Carried over from the live site.** Needs one manual pipeline run with `ARCHIVE_BUILD=missing` set (about 5 to
  10 s more than a normal 45 s run, one run, no `.gitlab-ci.yml` change). After that every scheduled run fetches 25
  small files from its own Pages site: about 1 to 2 s, so about 6 CI minutes a month at 183 scheduled runs (about 2 % of the 300 budget), 25
  extra requests per run. Nothing in the repo. **Weakness:** a ratchet. If a run cannot fetch a season (after two
  tries) the deploy leaves it out, the live copy is replaced, and it is gone until someone runs the manual build again
  (about a minute); the status page then shows "Seasons not carried over".
- **B. Committed to the repo** (`archive-data/`, built with `node scripts/build-archive.mjs --out=archive-data`;
  `public/data/` stays git-ignored). 433 KB in git (about 80 KB compressed), about 25 files. No runtime fetch, no CI
  cost, no ratchet, every change reviewable, works offline for the build. **Costs:** a CLAUDE.md rule changes (generated
  data is not otherwise committed), corrections mean a rebuild and a commit, and ESPN-derived data (unofficial, no reuse
  licence checked) is then also in the public repo and its GitHub mirror, though the site publishes the same data either way.
- Both are implemented (the carry-over reads `archive-data/` first). **Recommendation: B**, for reliability and zero CI
  cost; choose A only to keep ESPN-derived files out of the repo. Nothing is committed until the owner decides.

**Deployed 2026-12-17:** `6e411c1` and `664f016` pushed to GitLab and GitHub with the owner's approval; GitLab pipeline
3211009174 succeeded; live `version.json` read `664f016e`, `npm run smoke` passed, `archive/index.json` is served and
the archive page opened on the live site (2015-16 table) with no console errors.

**Phase 6 outcome:** archive built, tested and documented; owner chose B (2026-12-17) and the 24 season files plus index are committed in `archive-data/`. Next recommended:
**Phase 7 (advanced player comparison)**, whose season-over-season part can use the archive's `leaders` for 21 seasons
(top scorer only is cross-checked) but not team statistics.

#### Phase 7: comparison (goal 7)

- [x] Metric groups from one provider per metric, minimum-minutes rule, cross-position warning, season choice

Phase 7 decisions and limits:

- Route `#/compare?a=&b=&mode=summary|attack|passing|defending|keeping&season=<ESPN year>`, parsed in `lib/route.js`
  (unknown mode becomes summary, a non-four-digit season is dropped, defaults are left out of the address). Logic in
  `lib/compare.js` (pure, unit-tested); the route stays lazy (ComparePage chunk 7.1 KB gzip, main chunk 104.6 KB).
- One provider per view. The default (summary, current season) is unchanged: ESPN squad statistics with FPL minutes.
  Every other view uses ESPN's `athleteSeason` statistics for both players, minutes included, never mixed with FPL.
  `parseAthleteSeason` now also returns passing, defending, goalkeeping and foul figures (cache v9, so every
  visitor's saved copies are dropped once).
- Sample rules, shown on the page: per-90 rates need 450 minutes (five full matches; the default view now follows the
  same rule, profiles keep their 90) and percentages need 20 attempts. Below that the figure is "–".
- ESPN reports 0 for statistics it did not track. A group whose core figures are all zero for a player with 450+
  minutes is shown as unavailable ("every one is zero over N minutes"), and a group with no fields at all says ESPN
  doesn't provide it. Zero `shotsFaced` is treated as not recorded (so no save percentage). This is a heuristic: a
  real all-zero group over 450 minutes is not expected for tackles, interceptions, clearances and blocks together.
- Different position groups get a warning on every view; goalkeeping figures are shown for goalkeepers only.
- Season choice: the current season plus every archived one (2002-03 onward). Only players in a current squad can be
  picked, and ESPN answers 404 for most older seasons for most current players, which shows as "ESPN has no figures".
  A past season's top scorer comes from the archive's leaders (only when its own cross-check did not reject them) and
  is compared with the player's goals when listed. Goals only: the archive has no other player figures.
- Requests: a non-default view makes two athleteSeason requests (one per player), plus the archive index and, for a
  past season, one archive season file. No pipeline or CI change.
- Tests: `tests/unit/compare.test.js`, route and parser cases, `tests/e2e/compare.spec.js` (3 viewports, axe, overflow;
  synthetic figures built in `tests/e2e/season-fixture.js`). Screenshot `docs/screenshots/compare.png` retaken.
- Not tested: real ESPN responses beyond a hand probe on 2026-12-17 (Saka 2025 and 2026, Rice 2019, Raya 2025 had the
  fields used; Raya's `shotsFaced` was 0, hence the rule), a real phone, assistive technology beyond axe.

**Deployed 2026-12-17:** `16f8f7f`, `83fb021` and `2f7ff7a` pushed to GitLab and GitHub (owner pre-approved once tests
passed). GitLab pipeline 3214509583 succeeded (`test` 100 s, `pages` 49 s, `smoke` 15 s); live `version.json` read
`2f7ff7a9`; `npm run smoke` passed. On the live site, Saka v Rice (defending, 2026-27) showed ESPN's real figures with
the position warning, the minutes note, per-90 rates and "–" for a percentage under 20 attempts; the season list had 25
seasons. The browser console showed one "unknown error fetching the script" from the Browser pane, not traced to the app.

**Phase 7 outcome:** done. Next recommended: **Phase 8 (fixture calendar)**.

#### Phase 8: calendar (goal 8)

- [x] Month and agenda views on `lib/fixtures.js`; FDR and blank/double from FPL
- [x] `.ics`: UID `plh-<season>-<home>-<away>@mushahidur.gitlab.io` (stable through reschedules and providers); estimated length labelled

Phase 8 evidence and decisions (2026-12-17):

- Route `#/calendar?view=month|agenda&month=&date=&span=today|week|weekend|month|range&from=&to=&club=&side=&who=&show=&gw=&weeks=&gws=`
  (parsed in `route.js`, lazy `CalendarPage.jsx`, a "Calendar" main-nav item and a link from the Matches page). Logic in
  `src/lib/calendar.js` (month grid, agenda days, the one filter both views use, FPL difficulty join, blank/double shape,
  reschedule handling) and `src/lib/ics.js`; both `// @ts-check`, both unit-tested.
- Month and agenda draw from one `calendarMatches` + `filterCalendar`, so they show the same fixtures by construction (also
  asserted in an e2e test). The month view fetches only the month's own days (one ESPN month request in London; at most
  two elsewhere); a custom agenda range is capped at 42 days. No polling: the calendar is for planning, live scores stay
  on Matches, and the page says statuses can lag.
- FDR comes from `fpl.json` club fixture lists (FPL's own numbers, both sides shown as numbers, colour repeats them);
  blank and double come from `blankAndDouble` over FPL's fixture list; next 1/3/5 gameweeks reuse `fixtureRun`. Nothing is
  calculated or guessed; with `fpl.json` missing the page shows no difficulty and says so.
- Rescheduled fixtures. Case (a): ESPN lists the fixture at a new date and FPL still has the old one: shown once, at ESPN's
  date (the existing join). Case (b): ESPN still lists it as postponed at the old date while FPL has a kick-off more than
  12 hours different: shown once, at FPL's date, labelled "moved" and sourced to FPL, and not at the old date (done in a
  calendar-layer post-pass, so the date view's behaviour is unchanged). A postponed fixture FPL has no date for stays at
  its old date as postponed; FPL fixtures with no kick-off are listed under "Awaiting a date", never on a day or in a file.
- Blank filter: "Gameweeks with a blank" shows every match of the gameweeks in which the chosen club (any club, if none) has
  none; the club filter is not applied to it (a blank has no match to filter). "Double gameweeks" keeps fixtures of
  clubs that play twice in that gameweek.
- `.ics`: UTC times (`…Z`, so no VTIMEZONE block is needed and daylight saving cannot shift them), end = kick-off + 2 h,
  labelled as an estimate in the file and on the page; text escaped (`\\`, `;`, `,`, line breaks), lines folded at 75
  octets without splitting a UTF-8 character, CRLF endings, one UID per fixture (a duplicate in the input is emitted
  once and counted), DTSTAMP from the clock at download (passed in, so output is repeatable). Postponed, cancelled,
  abandoned and undated fixtures are left out and the page says how many. Two downloads: the fixtures shown, and the rest
  of the season for the chosen or followed clubs (from FPL's list, so no venue or match-centre link; UIDs are the same as
  in the first, so mixing them does not duplicate). The UI states that an imported file does not update itself and that
  ID-matching is not verified in every calendar app.
- Google Calendar and Outlook "add event" links are deliberately **not** offered: the spec allows leaving them out unless
  the URL format is robust, and one link per event cannot add a season; the `.ics` is the baseline.
- Tests: `tests/unit/calendar.test.js` (grid: leap February, 4- and 6-row months, December to January; agenda spans and the
  cap; days at the year end and DST changes in London and Auckland; both reschedule cases; every filter; blank/double;
  difficulty join; route round trip) and `tests/unit/ics.test.js` (escaping, folding with multi-byte text, UID stability and
  duplicate, left-out counts, DST instants, year-end season); `tests/e2e/calendar.spec.js` (3 viewports; month/agenda parity,
  filters through reload and Back, range, download parsed for CRLF, unique UIDs, 75 octets and the estimate label,
  Auckland, keyboard, axe and overflow at 375, 390, 768, 1024, 1280 and 1440 px in both themes). Screenshots
  `docs/screenshots/calendar.png` and `calendar-mobile.png`.
- Not tested: the `.ics` in real calendar apps (Apple, Google, Outlook: only checked against RFC 5545's rules by our own
  assertions), a real phone, assistive technology beyond axe, reduced motion and offline for this route.
- Requests: `league` and `fpl` (shared with other pages), one or two ESPN month requests per view. No pipeline or CI
  change; `CACHE_VERSION` unchanged (no parser output changed).

**Deployed 2026-12-17:** `c5887f8` and `05f4e20` pushed to GitLab and GitHub (owner pre-approved once tests passed).
GitLab pipeline 3214675957 succeeded (`test` 119 s, `pages` 48 s, `smoke` 21 s); live `version.json` read `05f4e20d`;
`npm run smoke` passed. The live `#/calendar` page loaded with the new nav item, view, range and filter controls (the
Browser pane again logged one "unknown error fetching the script", not traced to the app). Gate before the push: `npm run
check` (69 files, 1,217 unit tests), full Playwright suite 363 passed and 137 skipped by design; one run of the PWA
"offline bar" test timed out under three workers and passed alone on all three viewports. Main chunk 105 KB gzip
(`CalendarPage` is its own 9 KB lazy chunk).

**Phase 8 outcome:** done. Next recommended: **Phase 9 (integration and release)**.

#### Phase 9: integration and release

- [x] Spec §5 Phase 9 list and §9 definition of done (evidence below; real-device and real-calendar-app checks stay open)

Phase 9 evidence and decisions (2026-12-17):

- **meta.json hardening (the known open item).** The public `meta.json` no longer carries feed `url` or `error`, nor
  roster `error`: the Status page and `npm run smoke` read only `ok`, `status`, `items`, counts and the summaries, so no
  UI shape changed and `CACHE_VERSION` is unchanged. `validateMeta` now rejects a `url`/`error` field (so it cannot
  creep back; smoke runs the same validator on the live file) and the pipeline's run log still prints errors. The e2e
  fixture `tests/e2e/fixtures/meta.json` was rewritten without them; unit cases added.
- **Integration.** New `tests/e2e/integration.spec.js`: the date view and the calendar agenda list the same fixtures for
  a day (same title, match-centre id, kick-off and FPL gameweek label), and `who=followed` filters both identically and
  narrows the list. Already covered by earlier phases: calendar month/agenda parity, search and news follow filters
  (`myfootball.spec.js`), Match Day date/gameweek classification, FPL squad rules.
- **Review findings.** Navigation: eight main-nav items plus the footer Data status link, no duplicate controls found;
  terms agree ("Match centre", "Gameweek" for FPL numbers only, "followed"). Storage: only `plh-cache-vN` keys are ever
  deleted by cache cleanup (`data.js`, `pwa.js`); preference keys (`plh-follows-v1`, `plh-notify-v1`, `plh-notified-v1`,
  `plh-fpl-*-v1`, `plh-pinned-matches-v1`, `plh-theme`, `plh-alerts-on`) and service-worker caches (`plh-shell-*`,
  `plh-assets-v1`) are separate namespaces and never touch `data/` or `version.json`. Attribution: the footer and README
  disclaimer named only ESPN and the news outlets although Fantasy figures, gameweek numbers and fixture difficulty come
  from Fantasy Premier League; both now say so.
- **Gate.** `npm run check` exit 0 (lint, typecheck, unit tests, build, Prettier); `npm run audit:prod` found 0
  vulnerabilities. Full Playwright suite with `--workers=3`: **364 passed, 137 skipped by design, 0 failed, 0 flaky**
  (8.1 min), then the new integration spec 6 passed. The one flake seen in Phase 8 (the PWA "offline bar" test timing
  out when three workers load the machine) did not recur; it was not root-caused beyond load, so treat it as open if it
  returns. Responsive and axe coverage: `responsive.spec.js` (1440, 1280, 1024, 768, 390, 375 px, both themes) plus
  per-route axe checks.
- **Bundle.** Main chunk 105 KB gzip (budget ~150 KB); the largest lazy chunk is `FplPage` at 26 KB gzip.
- **Screenshots.** Not retaken: nothing visual changed except one sentence of footer text, which no screenshot frames.
  Every README screenshot comes from the recorded e2e fixtures, not live data.

**Release summary (Version 4).** All eight goals are implemented to the extent the verified data allows: personalisation
without an account (follows, My Football), date-based Match Day with a deduplicated live event stream and optional
alerts, FPL planning (squad, planner, captain, chips, assistant, fixtures, insights) with FPL's own rules and numbers,
Data Status, PWA with offline shell and cache controls, an archive from 2002-03, advanced player comparison with safe
per-90 rules, and the fixture calendar with `.ics` export.

Incomplete or unsupported, stated plainly:

- Not checked on a real phone or tablet: install, offline, browser notifications, touch. Not checked with a screen
  reader (axe only). The `.ics` file is checked against RFC 5545 by our own assertions, not imported into Apple, Google
  or Outlook calendars.
- No push notifications while the site is closed; alerts are in-page and browser notifications for pinned matches while
  the page runs, and the page says so.
- Archive: no team statistics and no player figures other than goals/assists leaders; seasons that failed the
  cross-checks are listed as missing, not guessed. Past-season comparison works only for current-squad players ESPN has
  figures for.
- FPL: free transfers and chips are entered by the visitor (no account import; FPL sends no CORS headers). Gameweek
  numbers exist only where FPL supplies them.
- Playwright stays local only (CI minutes); the GitLab pipeline runs lint, unit tests, build and the smoke check.
- Unofficial sources (ESPN, FPL) can change or be withdrawn without notice; the site keeps last-good copies and says
  when data is old. The owner still carries the terms-of-use risk.

**Deployed 2026-12-17 (Phase 9):** `ba6bb7b`, `efd4f58` and `76547f0` pushed to GitLab and GitHub (owner pre-approved once
tests passed). GitLab pipeline 3214751841 succeeded (`test` 134 s, `pages` 50 s, `smoke` 23 s); live `version.json` read
`76547f07`; the live `meta.json` has no `url` or `error` fields; `npm run smoke` passed.

### Requests and CI minutes

- Dashboard: standings, scoreboard, three same-origin files, plus at most one roster per club with a followed player
  (20 at worst). Option for phase 1: start with none, taking status and news per ESPN id from `fpl.json` and the current
  club (after a transfer) and season figures from `stats.json`; fetch ESPN's injury list only when a player is opened. Date and calendar views: one scoreboard request per month.
- Archive backfill, estimated: about 1,000 requests once (per season: 1 table, ~10 months of results, 20 club
  statistics, leaders and names). Never in the 4-hourly run.
- CI, 1–15 December (job durations from GitLab): 85 minutes, of which 90 scheduled `pages` runs took 67 (45 s each).
  About 170 a month against a budget of 300. A smoke job after each scheduled run (18 s) adds about 55, so about 225.

### Risks

| Risk                                                          | Mitigation                                                                    |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| ESPN or FPL changes, blocks or forbids use (unofficial)       | Last-good copy, carry-over, status page; owner to decide on the terms risk    |
| Archive data wrong in places (older seasons)                  | Cross-checks, per-season coverage shown, narrow range over broad claims       |
| Service worker serves an old app or an old score              | Network first for data and `version.json`, saved-copy labels, lifecycle tests |
| Repeated alerts (no event ids on the scoreboard)              | Shared keys with the celebration tracker, persisted seen list                 |
| `localStorage` crowded (2 MB cache, shared origin)            | Small bounded preference keys; month and season data kept out of it           |
| Main chunk growth from follows and dashboard                  | Lazy dashboard; measure each phase                                            |
| Alerts, install and offline behaviour untested on real phones | Say so in each report until the owner checks on a device                      |
