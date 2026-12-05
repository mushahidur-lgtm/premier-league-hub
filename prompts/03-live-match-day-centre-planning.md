Claude Code – Phase 1: Live Match Day Centre (Planning and Architecture Review)
Project
Premier League Hub

- GitHub: https://github.com/mushahidur-lgtm/premier-league-hub
- GitLab (deployment source): https://gitlab.com/mushahidur/premier-league-hub
- Production: https://mushahidur.gitlab.io/premier-league-hub/
- Technology: React 18, Vite 6, Tailwind CSS 4, JavaScript, ESPN data, Fantasy Premier League data.
- Testing: Vitest, Testing Library and Playwright.

This is a planning-only task. Do not implement features yet.

1. Read the project instructions first
   Before inspecting the code:

1. Read `CLAUDE.md`.
1. Read `PLAN.md`.
1. Read the relevant README sections.
1. Inspect the latest Git history and identify the current implementation.
1. Pay particular attention to the recently implemented goal and full-time celebrations.

The project has an established architecture. Extend it rather than proposing a rewrite.
Important existing components and modules include:

- `src/components/MatchdayPage.jsx`
- `src/components/MatchCard.jsx`
- `src/components/MatchPage.jsx`
- `src/components/Celebration.jsx`
- `src/components/league.jsx`
- `src/components/blocks.jsx`
- `src/lib/celebrate.js`
- `src/lib/matchday.js`
- `src/lib/match.js`
- `src/lib/league.js`
- `src/lib/data.js`
- `src/lib/parsers.js`
- `src/lib/route.js`
- `src/lib/storage.js`

Find and inspect additional files where necessary. 2. Objective
Plan an improved Live Match Day Centre that makes the website more engaging and useful during Premier League matchdays.
The Match Day page should become a central place where visitors can follow multiple simultaneous matches, notice important events and quickly navigate to individual match centres.
The existing football data, polling, caching, club configuration, styling and celebration functionality should be reused wherever possible. 3. Proposed feature scope
Evaluate the following four features.
Feature A – Live Match Wall
Create a more prominent presentation for currently live matches.
Expected experience:

- Show all currently live matches in a dedicated section.
- Give live matches priority over upcoming and completed matches.
- Use a prominent scoreboard layout.
- Show both team badges and names.
- Display the current score.
- Display the match clock and live status.
- Show available scorers and goal minutes.
- Show available red cards.
- Provide a direct link to the existing Match Centre.
- Handle multiple simultaneous matches.
- Work well at desktop, tablet and mobile widths.

The presentation should fit the existing Premier League Hub design system.
Do not create a separate standalone football application or redesign unrelated pages.
Feature B – Live Events Ticker
Evaluate adding a ticker that displays important events across all live matches.
Example:

- 12' Arsenal – GOAL – Bukayo Saka
- 28' Liverpool – GOAL – Mohamed Salah
- 41' Chelsea – RED CARD
- 53' Manchester City – GOAL

Requirements:

- Display events from multiple live matches.
- Include the club, event type, player name and minute where available.
- Include a link to the relevant Match Centre.
- Keep the event order logical and consistent.
- Avoid duplicate events across polling cycles.
- Avoid displaying misleading information when ESPN data is incomplete.
- Handle own goals and penalties correctly.
- Handle VAR score reversals.
- Handle missing player names or event minutes gracefully.
- Clearly distinguish real match events from score changes where event details are unavailable.

Evaluate a compact horizontal ticker for desktop and a mobile-friendly alternative.
The ticker must not become visually intrusive or interfere with normal page navigation.
Do not introduce unnecessary animation or sound effects.
Feature C – Pinned Matches
Allow visitors to temporarily pin matches they want to follow.
Expected experience:

- A pin/favourite control on each match card.
- A dedicated pinned matches section.
- Pinned matches should appear ahead of other matches.
- Visitors can unpin a match.
- Pinned matches should remain available when navigating between pages.
- Store preferences locally in the browser using the existing storage conventions.
- No account system, server or database.
- Handle matches that have finished or are no longer in the current gameweek.

Investigate the existing `localStorage` utilities and My Club functionality before proposing a solution.
Keep this implementation separate from the broader multi-club and player personalisation project planned for a later phase.
Feature D – Matchday Summary
Add a compact summary of the current gameweek.
Evaluate showing:

- Total matches played.
- Matches currently live.
- Matches remaining.
- Total goals scored.
- Number of draws.
- Number of home wins.
- Number of away wins.
- Most notable match results.
- Favourite-club results, if the existing data allows this without extra requests.

Requirements:

- Derive figures from existing validated match data.
- Clearly distinguish completed matches from live matches.
- Do not count postponed or cancelled fixtures as played.
- Avoid double-counting matches when data sources overlap.
- Handle partially available ESPN data honestly.
- Never invent missing scores or statistics.

4. Goal and full-time celebrations integration
   The goal and full-time celebrations have recently been implemented.
   Inspect:

- `src/lib/celebrate.js`
- `src/components/Celebration.jsx`
- `tests/unit/celebrate.test.js`
- `tests/unit/celebration-ui.test.jsx`
- `tests/e2e/celebration.spec.js`

Determine how the celebrations currently work on Match Centre and Match Day.
Plan how to ensure:

- Goals are celebrated when discovered from Match Day data.
- Full-time events are celebrated when discovered from Match Day data.
- Existing Match Centre celebrations continue working.
- The same match event does not trigger twice when navigating between Match Day and Match Centre.
- The shared tracker handles multiple simultaneous matches.
- Queued celebrations are displayed in a sensible order.
- A visitor is not overwhelmed when several goals arrive in one polling cycle.
- Reduced-motion preferences continue to be respected.
- Draws and penalty shootout outcomes remain correct.

Do not rewrite the existing celebration implementation without identifying an actual technical reason. 5. Data architecture investigation
This is particularly important.
The site already uses ESPN scoreboard data, shared polling and cached responses.
Inspect the existing data flow and answer:

1. Which current ESPN endpoint provides Match Day scores?
2. How does `useGameweekMatches()` obtain the scores?
3. How frequently are live match scores refreshed?
4. How are requests shared between components?
5. Where are the goal and red-card details parsed?
6. Are event identifiers available in the scoreboard response?
7. How does the Match Centre obtain richer event details?
8. Can the four proposed features use the same already-fetched data?
9. Does the current data model contain enough information?
10. Are there any data limitations that would prevent reliable implementation?

Important constraints:

- Do not introduce another football data provider.
- Do not introduce additional polling when the existing requests can be reused.
- Do not create one additional request per match unnecessarily.
- Do not bypass the existing cache or shared-request mechanism.
- Do not use public CORS proxies.
- Do not assume data fields that are not verified in actual ESPN responses.
- Keep FPL fixture information separate from ESPN live match information.
- Clearly identify anything that cannot be implemented reliably with the existing data.

6. UI/UX design proposal
   Review the current design system before proposing changes.
   The existing application uses:

- Light and dark themes.
- Charcoal scoreboard surfaces.
- Club colours and crests.
- Barlow and Barlow Condensed typography.
- Existing navigation and responsive layout.
- WCAG AA accessibility goals.

Prepare a proposed Match Day layout.
The proposal should explain:

1. Where the pinned matches section appears.
2. Where the Live Match Wall appears.
3. Where the Live Events Ticker appears.
4. Where the Matchday Summary appears.
5. How upcoming and completed matches remain accessible.
6. How the layout changes for mobile.
7. How the new content behaves when there are no live matches.
8. How empty, loading, stale and error states are displayed.

Avoid unnecessary cards and nested panels.
Keep the existing design identity. The scoreboard should remain the dominant visual element.
Do not introduce gradients, unnecessary visual effects or a completely different colour palette. 7. Testing strategy
Inspect the existing testing setup.
Plan tests for:
Unit tests

- Matchday summary calculations.
- Pinned match storage.
- Event sorting and deduplication.
- Multiple live matches.
- Missing event information.
- Postponed and cancelled matches.
- VAR reversals.
- Multiple events arriving in one polling cycle.

Component tests

- Live Match Wall rendering.
- Pinned match controls.
- Events ticker.
- Matchday Summary.
- Loading and empty states.
- Light and dark themes.

Playwright tests
Test the Match Day experience at:

- Desktop: 1280px and 1440px.
- Tablet: 768px.
- Mobile: 375px.

Include scenarios for:

- No matches live.
- One match live.
- Several matches live simultaneously.
- Several goals arriving during polling.
- A goal followed by full time.
- A pinned match remaining pinned after navigation.
- A match changing from live to completed.
- No horizontal overflow.
- Keyboard navigation and reduced motion.
- Accessibility checks using the existing axe infrastructure.

Use recorded fixtures and mocked ESPN responses. Do not depend on an actual Premier League match being live. 8. Performance and maintenance
Assess:

- Main bundle impact.
- Additional component rendering.
- Polling efficiency.
- Event queue size and cleanup.
- LocalStorage size and validation.
- Mobile rendering performance.
- Accessibility.
- Existing dependency and bundle-size budgets.

Prefer lightweight React components and existing utilities.
Do not introduce a large state-management library or animation framework for this work. 9. Deliverable: Implementation plan only
Produce a detailed implementation proposal containing:
A. Current architecture
Explain how Match Day currently retrieves and displays football information.
B. Proposed architecture
Show how the four features would fit into the existing components and data flow.
C. UI/UX proposal
Describe the proposed desktop, tablet and mobile layouts.
D. File-level implementation plan
Identify:

- Existing files to modify.
- New components to introduce.
- New pure utilities required.
- Existing tests to extend.
- New unit, component and E2E tests.

E. Data requirements
Document what information is already available and what limitations remain.
F. Phased implementation
Break the work into small, independently testable steps.
For each step include:

- Expected functionality.
- Files involved.
- Dependencies.
- Acceptance criteria.
- Testing requirements.

G. Risks
Identify potential regressions and how they will be prevented.
H. Estimated complexity
Classify each feature as low, medium or high complexity. Explain the main source of complexity.
I. Final recommendation
Recommend the order in which the features should be implemented. 10. Strict restrictions for this session
This is an architecture and planning review only.

- Do not modify application source code.
- Do not modify tests.
- Do not install or update dependencies.
- Do not change configuration or deployment files.
- Do not modify `CLAUDE.md` or `PLAN.md`.
- Do not create a new Git branch.
- Do not commit or push anything.
- Do not deploy anything.
- Do not implement even a small feature as part of the investigation.

Return the complete plan in your final response.
Be explicit about what you inspected, what you verified, what is only a proposal and what needs further investigation.
The objective is a practical implementation blueprint that fits the existing repository, not a generic football website redesign.
