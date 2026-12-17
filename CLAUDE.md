# CLAUDE.md

Premier League Hub: unofficial fan site for all 20 Premier League clubs. Successor to Arsenal Hub
(https://github.com/mushahidur-lgtm/arsenal-hub). Hosted on GitLab Pages at
`https://<username>.gitlab.io/premier-league-hub/`.

## Working rules

- **One phase per session.** Start by reading this file and `PLAN.md`; do only the requested phase; tick items in
  `PLAN.md` as you go; stop, commit and summarise (what was done, what the next phase needs).
- Usage-limited plan: read only the files the phase needs; don't re-read the whole repo; don't run expensive things the
  phase doesn't need.
- Small, meaningful commits. Push at the end of each phase to **both** remotes: `git push origin main` (GitLab, the
  main remote and the only one that deploys) and `git push github main` (GitHub mirror, no CI or hosting).
  `glab` is at `%LOCALAPPDATA%\Programs\glab\glab.exe`; `gh` is on PATH.
- **Ask first** before: creating the GitLab project, the first push, creating the pipeline schedule.
- If the plan or prompt is wrong (endpoint without CORS, dead feed, GitLab works differently), don't work around it
  silently: note it under "Prompt corrections" in `PLAN.md`, pick the simplest fix within the rules, and say so in the
  summary.
- Running out of room: stop at the last passing commit and write where you got to in `PLAN.md`.

## Stack

React 18 · Vite 6 · Tailwind v4 (`@tailwindcss/vite`) · lucide-react · Vitest 5 (jsdom) · ESLint 9 flat config
(react-hooks) · Prettier 3 · Playwright (Phase 3, local only, Chromium while building). Node 22.

JavaScript with JSDoc types; every file in `src/lib` and `src/config` starts with `// @ts-check`.

## Commands

```
npm run dev | build | preview
npm test                      # vitest run (tests/unit)
npm run typecheck             # tsc over every `// @ts-check` file (strictNullChecks on)
npm run lint                  # eslint .
npm run format                # prettier --write .  (format:check verifies)
node scripts/build-archive.mjs # builds public/data/archive/ once (never in the 4-hourly run)
node scripts/fetch-data.mjs   # writes public/data/news.json, meta.json, league.json
npm run check                 # lint, typecheck, tests, build and format check
npm run smoke                 # checks the live site's build and data files
```

Before every commit: `npm run check`.

## Conventions

- Hash routing (`#/?home=mine|league`, `#/matches?gw=`, `#/matches?view=date&date=&span=&show=&who=&club=`, `#/table`, `#/clubs`, `#/status`, `#/club/<slug>`, `#/match/<event-id>`, `#/player/<espn-id>`, `#/compare?a=&b=&mode=summary|attack|passing|defending|keeping&season=`, `#/stats?view=&season=&club=&player=&metric=&per=`, `#/archive?season=&view=table|results|clubs|leaders&club=&vs=`, `#/fpl?view=players|squad|planner|captain|chips|assistant|fixtures|insights|compare&pos=&club=&max=&sort=&out=&bank=&paid=&gws=&doubtful=&a=&b=`, `#/calendar?view=month|agenda&month=&date=&span=&from=&to=&club=&side=&who=&show=&gw=&weeks=&gws=`, `#/search?q=&type=`),
  parsed in `src/lib/route.js`.
- Vite `base` comes from `BASE` in `src/config/site.js` (change it if the project is renamed).
- Everything club-specific lives in `src/config/clubs.js` (ESPN id, slug, short name, colours, feeds). Nothing else in
  `src/` may mention a specific club.
- Pure logic in `src/lib` (unit-tested); components in `src/components`; routes lazy-loaded except home.
- Every data section has loading, empty, stale and error states, and shows its source and fetch time.
- Two signature elements only: `.board` (`Board` in `ui.jsx`, scoreboards and page headers) and the pitch
  (`Pitch.jsx`). The Fantasy planner is saved in `localStorage` and checked by `lib/squad.js` against FPL's rules.
- Accessibility: WCAG AA contrast (also for club accent colours), 44 px touch targets, visible focus, skip link, correct
  `lang` and per-route titles. Mobile first at 375 px, no horizontal overflow.
- Reuse Arsenal Hub code: clone it to a temp folder **outside** this repo and copy team-agnostic modules and their
  tests. Never copy its `h.txt` or its dev CORS proxy.
- No Premier League logo or wordmark. ESPN CDN club crests are fine.

- PWA: `src/sw/sw.js` is a template filled in by `scripts/lib/sw-build.mjs` (from `vite.config.js`) and served at
  `<BASE>sw.js`; it caches the app shell only (never `data/`, `version.json`, other origins). Cache names start
  `plh-`, and cleanup deletes only `plh-` caches and `plh-cache-vN` localStorage keys, never other `plh-` keys
  (preferences). Playwright blocks workers except in `pwa.spec.js`.

## Rules from the Arsenal Hub review (apply all)

1. Don't call ESPN's `/teams/:id` endpoint (no CORS; its data is already in schedule + standings).
2. No public CORS relays (allorigins, codetabs) and no rss2json in production. News comes from the data pipeline
   (`scripts/fetch-data.mjs` → `public/data/*.json`, same-origin).
3. Injury consistency: when a recent injury story from a reliable outlet names a player, show a "reported injured ·
   outlet · time" note on that player rather than an "all fit" message that contradicts the headlines.
4. Lazy-load every route except home; keep the main JS chunk under ~150 KB gzipped.
5. ESLint (with React hooks rules) and Prettier from day one, plus a `lint` script.
6. MIT `LICENSE`, README with screenshots and an architecture-decisions section. Never commit scratch files, HTTP dumps
   or anything with IPs or tokens (see `.gitignore`).

## Data

- Browser, live: ESPN `site.api.espn.com` schedule, standings, roster, match summary, scoreboard (one day per
  request, `?dates=YYYYMMDD`) (CORS OK). Keep Arsenal Hub's shared in-flight requests, short memo and last-good-copy
  cache (versioned `plh-cache-vN`; bump `CACHE_VERSION` in `src/lib/data.js` when a parser's output shape changes
  or a pipeline file gains a field the UI reads, or visitors keep the old shape for a fresh window).
- Pipeline: `scripts/fetch-data.mjs`, Node 22, **no npm dependencies**. Fetches feeds, de-duplicates, tags clubs and
  players, writes `public/data/news.json` + `public/data/meta.json` (generated time, per-feed status) +
  `public/data/league.json` (FPL gameweeks and fixtures, league form, ESPN goals/assists leaders, FPL minutes) +
  `public/data/stats.json` (ESPN core API season team statistics this season and last; player figures this season) +
  `public/data/fpl.json` (FPL players, fixture difficulty, squad rules; from the same two FPL responses). Everything is
  validated (`scripts/lib/validate-data.mjs`) before it is written.
- Fantasy Premier League (`fantasy.premierleague.com/api`) sends **no CORS headers**: pipeline only, never from the
  browser. It is the only source of gameweek numbers; label them as FPL's and never infer one.
- A league.json part whose source fails is carried over from the live file (`SITE_URL`) with its own `asOf`, or
  listed in `missing`; never guessed, and never a reason to stop the news deploy. News below the health floor (half
  the feeds, 100 stories) stops the run so the live site keeps its data.
- Checked ESPN endpoints for later phases: athlete bio `site.web.api.espn.com/apis/common/v3/sports/soccer/eng.1/athletes/<id>`
  and `…/gamelog` (CORS OK); `…/stats` returns 404; `site.web.api…/eng.1/statistics` has goals/assists leaders only.
- `public/data/archive/` (index + one file per completed season, from `scripts/build-archive.mjs`) is built once and only
  carried over by the regular run (from `archive-data/`, `public/data/archive/` or the live site); club names and ids in
  it come from ESPN, not `clubs.js`. ESPN team statistics are not archived (missing or wrong for past seasons).
- `archive-data/` (24 season files + index, 488 KB) **is committed** (owner decision B, 2026-12-17): the one exception to
  "generated data is not committed". Rebuild with `node scripts/build-archive.mjs --out=archive-data`; `fetch-data.mjs`
  copies it into the deploy. Never hand-edit.
- `public/data/*.json` and `public/data/archive/` are generated and git-ignored.

## CI (GitLab)

`node:22-alpine`; stages `test` → `deploy` → `verify` (`smoke`: pushes only, warns if the data is degraded); `pages` job = fetch-data → build → `mv dist public`; runs on the default
branch and on schedules. Lint + unit tests on MRs and the default branch. **No Playwright in CI.** Budget: under ~300 of
the 400 free CI minutes a month, including pushes; schedule timezone America/Toronto.
