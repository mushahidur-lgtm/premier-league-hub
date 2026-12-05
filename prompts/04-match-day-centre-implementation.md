# Premier League Hub — Match Day Centre Implementation

## Objective

Implement the next stage of the Premier League Hub, building on the existing Match Day, Match Centre, ESPN data integration, shared polling/cache architecture, and goal/full-time celebration functionality.

Repository: https://github.com/mushahidur-lgtm/premier-league-hub

Production deployment: GitLab Pages. GitHub is a development/mirror repository, not the production deployment target.

The goal is to improve the matchday experience through four features, delivered in this exact order:

1. **D — Matchday Summary**
2. **C — Pinned Matches**
3. **A — Live Match Wall**
4. **B — Static Live Events List**
5. **Celebration polish**

Do not implement a separate Matchday Digest in this release. Revisit it only if real usage or polling data demonstrates that multiple important match events frequently arrive between refreshes.

## 1. Start with repository inspection

Before modifying anything, inspect the current repository and working tree.

Review:

- `CLAUDE.md`, `PLAN.md`, `README.md`, and relevant project documentation.
- Existing Match Day page and Match Centre implementation.
- Existing route configuration and navigation.
- ESPN fixture, scoreboard, and match-event data integrations.
- Existing polling intervals and shared cache/request utilities.
- Existing match status normalization and date/time handling.
- Existing goal and full-time celebration implementation.
- Current component conventions, styling, responsive layouts, and accessibility patterns.
- Existing Vitest, Testing Library, and Playwright test infrastructure.

Pay particular attention to the existing celebration implementation and its recent hardening. Preserve the improvements already made, including event deduplication, penalty shootout handling, VAR attribution safeguards, reduced-motion support, dismissal behavior, and accessibility announcements.

Do not assume the previous architecture is unchanged. Verify the current code before deciding where to implement each feature.

### Architecture constraints

- Reuse the existing ESPN data source and shared data-fetching architecture.
- Do not introduce another sports data provider.
- Do not add new polling loops if existing polling can supply the required data.
- Do not duplicate requests already made by Match Day or Match Centre.
- Do not introduce a backend, database, account system, or authentication requirement.
- Use `localStorage` for pinned-match persistence.
- Do not introduce a CORS proxy or expose API credentials.
- Follow existing routing, component, styling, and testing conventions.
- Avoid unnecessary dependencies.
- Do not break existing Fantasy, News, Club, Player, Statistics, or other application features.

After inspection, proceed with implementation. Do not stop after producing a plan.

---

# 2. Feature D — Matchday Summary

**Build this first.** It is relatively inexpensive, provides immediate value, and establishes the fixture-counting rules reused by the other features.

### Location

Add the summary to the Match Day page.

Do not add it to Home in this release.

### Summary metrics

Display:

- Matches played
- Matches currently live
- Matches remaining
- Total goals
- Draws
- Home wins
- Away wins

Use the existing fixture data wherever possible.

### Match classification rules

Inspect the existing ESPN status model and normalize statuses centrally rather than creating separate status checks in individual components.

Use the following intended behavior:

| Match state        |                  Played | Live | Remaining |
| ------------------ | ----------------------: | ---: | --------: |
| Final/completed    |                     Yes |   No |        No |
| In progress/live   |                      No |  Yes |        No |
| Scheduled/upcoming |                      No |   No |       Yes |
| Postponed          |                      No |   No |        No |
| Cancelled          |                      No |   No |        No |
| Abandoned/unknown  | Do not assume completed |   No |        No |

If the provider has different status labels, map them carefully to these categories using the existing data model.

A fixture must not be counted as played simply because it has a score. Require a reliable completed/final status.

### Calculation rules

- Goals: calculate from valid home and away scores for completed matches. Only include live scores if clearly labelled as a separate live total; do not silently mix them into completed-match totals.
- Draws: completed matches where home and away scores are equal.
- Home wins: completed matches where the home score is higher.
- Away wins: completed matches where the away score is higher.
- Remaining: scheduled, not-yet-started fixtures only.
- Live: fixtures explicitly identified as currently in progress.

Handle missing scores, incomplete fixtures, malformed data, and postponed fixtures without generating misleading totals.

Avoid `NaN`, negative counts, duplicate fixture counts, or assumptions based on missing values.

### UI expectations

- Compact summary cards or a responsive metric row.
- Clear labels and readable values.
- Consistent with the existing application theme.
- Responsive on desktop, tablet, and mobile.
- Appropriate loading, empty, and error states.
- Avoid excessive visual emphasis or oversized cards.

Create reusable calculation logic and unit tests for the status classification and summary metrics.

---

# 3. Feature C — Pinned Matches

**Build this second.** Pins will determine the ordering and personalization of the Live Match Wall.

### Location

Allow users to pin and unpin fixtures from:

- Match Day
- Match Centre

Do not add pinning to Home in this release.

### Persistence

Use `localStorage`.

Pins must persist across:

- Page navigation
- Browser refreshes
- Application restarts

No account, login, backend, or synchronization service is required.

Use stable fixture identifiers from the provider. Do not rely on array indexes, team names alone, or display labels as identifiers.

### Pin expiration rules

Implement the following behavior:

| Fixture state | Pin behavior                                                                  |
| ------------- | ----------------------------------------------------------------------------- |
| Upcoming      | Remains pinned, including when kickoff is more than seven days away           |
| Live          | Remains pinned                                                                |
| Completed     | Automatically expires seven days after match completion                       |
| Postponed     | Automatically expires seven days after the postponed status is first recorded |
| Cancelled     | Automatically expires seven days after the cancelled status is first recorded |

Important implementation details:

- Do not expire an upcoming fixture simply because its original kickoff date is in the past.
- For completed fixtures, use the actual final/completion timestamp when available.
- For postponed or cancelled fixtures, persist the timestamp when that terminal status is first observed.
- If a reliable terminal timestamp is unavailable, persist the first-observed timestamp and use it as the fallback.
- Do not reset the expiry timestamp every time the user visits the page.
- Clean up expired pins safely when the application loads or refreshes its fixture data.
- If a pinned fixture temporarily disappears from the provider response, do not immediately delete its saved pin.
- Handle invalid or outdated `localStorage` data gracefully.

Use a versioned storage format so that it can be migrated safely if the data structure changes.

### UX

- Use a clear pin/unpin control.
- Provide accessible labels and keyboard support.
- Make the pinned state visually recognizable without overwhelming the match card.
- Avoid accidental navigation when users click the pin control.
- Show a helpful empty state when no fixtures are pinned.
- Clearly distinguish pinned fixtures from unpinned fixtures.

Add tests for persistence, expiry, invalid storage data, missing fixtures, and navigation behavior.

---

# 4. Feature A — Live Match Wall

**Build this third.**

### Location

Add the Live Match Wall to Match Day.

Use existing Match Centre pages for detailed match information.

Do not add the wall to Home in this release.

### Purpose

Provide a single view of all relevant fixtures for the selected matchday, with live matches easy to identify and pinned matches prioritized.

### Ordering rules

Use this ordering:

1. Pinned live matches
2. Other live matches
3. Pinned upcoming matches
4. Other upcoming matches
5. Completed matches

Within each group, use a sensible chronological ordering.

Ensure sorting is deterministic when timestamps are missing. Do not mutate the original provider fixture arrays.

### Match card information

Display the information already available from the existing data model:

- Home and away team names
- Team crests, where available
- Current score
- Match status
- Match clock or minute, when available
- Relevant goal scorers
- Red cards, when available
- Pin/unpin control
- Link to the relevant Match Centre

For completed matches, show the final score and status.

For upcoming matches, show kickoff time using the application's existing timezone conventions.

For live matches, make the live state clear without relying on colour alone.

### Data handling

- Reuse existing fixture and match-event data.
- Do not fetch a separate scoreboard for every card.
- Avoid duplicate requests between Match Day and Match Centre.
- Handle missing crests, scorers, event minutes, and scores gracefully.
- Prevent stale or duplicate match information from producing inconsistent cards.
- Ensure the wall updates using the existing polling/cache architecture.

### UI expectations

- Responsive grid or list appropriate to the current application design.
- Desktop: display multiple matches efficiently without excessive whitespace.
- Tablet: adapt the number of columns.
- Mobile: ensure scores, teams, and actions remain readable without horizontal scrolling.
- Keep Match Centre navigation straightforward.
- Use clear visual states for live, upcoming, and completed fixtures.
- Avoid unnecessary animations.

Add component tests and responsive browser tests.

---

# 5. Feature B — Static Live Events List

**Build this fourth.**

The decision is to use a **static, collapsible chronological list**, not a moving ticker.

### Location

Display the events list on:

- Match Day
- Match Centre

Do not include it on Home.

### Events to display

Include supported events such as:

- Goals
- Red cards
- Important VAR decisions

Only display event types that can be reliably identified from the existing provider data.

### Ordering

- Newest events first.
- Use event timestamps or match minute where reliable.
- Use stable event identifiers to prevent duplicate entries.
- Handle missing timestamps or event minutes without crashing.
- Do not claim an event occurred at an exact time when the provider does not supply that information.

### Event content

Where available, display:

- Event type
- Team
- Player
- Match
- Match minute
- Score context
- Link to the relevant Match Centre

Keep descriptions short and easy to scan.

### Behavior

- Collapsible section.
- Default to a sensible state that does not dominate Match Day.
- No continuously moving ticker.
- No auto-scrolling.
- No distracting animation.
- No unnecessary sound or notifications.
- Update through the existing match data polling mechanism.

### Event deduplication

This is particularly important.

Reuse existing celebration/event identity logic where appropriate.

Do not create duplicate events when:

- The same event appears in consecutive polls.
- Provider event data is reordered.
- A VAR decision updates an existing goal event.
- The same event is visible in both Match Day and Match Centre.

Do not incorrectly associate a VAR decision with another player's event.

If an event changes as new provider data arrives, update the existing event rather than appending a duplicate.

If the provider does not supply enough information to identify an event reliably, use a conservative fallback and document the limitation.

Add tests for deduplication, sorting, missing data, and VAR updates.

---

# 6. Celebration polish

Complete this after D, C, A, and B.

Review the existing goal and full-time celebrations in the context of the new Match Day experience.

### Requirements

- Preserve existing goal and full-time detection behavior.
- Preserve penalty shootout winner handling.
- Preserve event ID/content-based deduplication.
- Preserve VAR attribution safeguards.
- Preserve accessible announcements and dismissal controls.
- Respect `prefers-reduced-motion`.
- Avoid showing the same celebration multiple times because multiple components observe the same event.
- Ensure polling updates and navigation do not replay old celebrations.
- Ensure the Live Match Wall and Match Centre do not independently trigger duplicate celebrations for the same event.

Polish only where the integration exposes a real usability or reliability issue. Do not rewrite the celebration system unnecessarily.

---

# 7. Digest is explicitly out of scope

Do not implement a separate Matchday Digest in this release.

The static Live Events List is sufficient for now.

Only recommend a future digest if there is evidence that multiple important events regularly arrive between polls and the current event list does not adequately communicate them.

Do not add speculative functionality simply because it could be useful.

---

# 8. Quality, accessibility, and responsive requirements

All new functionality must follow the existing visual design and work in both light and dark themes.

Test at these viewport sizes:

| Device  | Viewport |
| ------- | -------- |
| Desktop | 1440px   |
| Desktop | 1280px   |
| Tablet  | 768px    |
| Mobile  | 375px    |

### Accessibility

- Keyboard-accessible controls.
- Visible focus states.
- Meaningful accessible labels.
- Appropriate semantic HTML.
- Sufficient contrast.
- No reliance on colour alone to communicate match status.
- Announce meaningful live updates without repeatedly overwhelming screen readers.
- Respect reduced-motion preferences.
- Collapsible sections must expose their expanded/collapsed state.

### Performance

- Avoid unnecessary rerenders.
- Avoid repeated fixture calculations in multiple components.
- Reuse shared data and derived selectors where practical.
- Avoid excessive localStorage reads and writes.
- Do not introduce additional polling.
- Avoid rendering large numbers of duplicate event elements.
- Ensure sorting and filtering remain efficient for a full matchday.

### Reliability

Test:

- No fixtures available.
- One fixture.
- Many simultaneous live fixtures.
- Missing scores.
- Missing event minutes.
- Missing team crests.
- Delayed or stale provider responses.
- Postponed and cancelled fixtures.
- Multiple completed fixtures.
- Invalid localStorage content.
- Provider event ordering changes.
- Repeated polling with unchanged data.
- Navigation between Match Day and Match Centre.

---

# 9. Testing strategy

Use the existing test infrastructure.

### Unit tests

Cover:

- Match status normalization.
- Matchday summary calculations.
- Fixture grouping and ordering.
- Pin persistence and expiration.
- Pinned fixture sorting.
- Event identity and deduplication.
- VAR event updates.
- Missing and malformed data.

### Component tests

Cover:

- Summary rendering.
- Pin/unpin interactions.
- Pinned and unpinned states.
- Live Match Wall rendering.
- Match Centre links.
- Events list expansion and collapse.
- Accessible labels and keyboard interactions.
- Loading, empty, and error states.

### Playwright tests

Add or extend end-to-end coverage for:

- Match Day summary.
- Pinning an upcoming fixture.
- Refreshing and verifying pin persistence.
- Unpinning a fixture.
- Pin expiry behavior using controlled test dates.
- Live Match Wall ordering.
- Match Centre navigation.
- Event list expansion and rendering.
- Responsive layouts at the specified viewport sizes.
- Existing goal/full-time celebration behavior.

Use deterministic fixtures or mocked provider responses. Do not depend on a live match being in progress for automated tests.

Run the relevant test suites and report actual results. Do not claim tests passed unless they were executed successfully.

---

# 10. Documentation

After implementation:

- Update `PLAN.md` to reflect the completed features and any remaining work, following its existing conventions.
- Update other documentation only when necessary.
- Do not rewrite `CLAUDE.md` unless a genuine project instruction or architectural change requires it.
- Document any provider-data limitations or assumptions affecting feature behavior.

Do not claim production deployment unless the GitLab Pages deployment is actually verified.

Do not deploy automatically.

---

# 11. Implementation workflow

Implement in this exact sequence:

**Stage 1 — D: Matchday Summary**

- Build reusable match classification and summary calculations.
- Add the summary UI.
- Add tests.
- Verify existing Match Day functionality.

**Stage 2 — C: Pinned Matches**

- Implement versioned localStorage persistence.
- Implement expiry rules.
- Add pin controls to Match Day and Match Centre.
- Add tests.
- Verify persistence across navigation and refresh.

**Stage 3 — A: Live Match Wall**

- Implement fixture grouping and ordering.
- Add responsive match cards.
- Integrate existing fixture data and polling.
- Add tests.
- Verify Match Centre navigation.

**Stage 4 — B: Static Live Events List**

- Implement the collapsible chronological event list.
- Reuse event identity/deduplication logic where appropriate.
- Integrate on Match Day and Match Centre.
- Add tests.

**Stage 5 — Celebration polish**

- Review integration with the existing celebration system.
- Resolve actual duplication, accessibility, or usability issues.
- Run regression tests.

After each stage, run the relevant tests before proceeding. Fix regressions rather than leaving them for the end.

## 12. Scope protection

Do not:

- Redesign the entire application.
- Add a separate Home dashboard feature.
- Implement a moving ticker.
- Implement a Matchday Digest.
- Add a new data provider.
- Add user accounts or a backend.
- Add unrelated Fantasy, News, Player, or Club features.
- Remove existing application functionality.
- Change the production deployment configuration.
- Commit, push, or deploy without explicit authorization.

Keep changes focused and consistent with the existing codebase.

## 13. Final report

When implementation is complete, provide:

1. **Feature summary:** What was implemented in D, C, A, and B.
2. **Files changed:** Main files created or modified and their purpose.
3. **Architecture:** How the new features reuse existing data, caching, and polling.
4. **Pin behavior:** Exact storage structure and seven-day expiration behavior.
5. **Data limitations:** Any ESPN fields or statuses that could not be handled reliably.
6. **Tests:** Tests executed, pass/fail counts, and any failures not resolved.
7. **Responsive/accessibility results:** What was verified and any remaining issues.
8. **Performance considerations:** Any additional requests, calculations, or rendering costs.
9. **Remaining work:** Anything incomplete or requiring a follow-up.
10. **Deployment status:** Explicitly state that production deployment was not performed unless it was separately authorized and verified.

The implementation is complete only when all four features work together without breaking existing Match Day, Match Centre, or celebration functionality.

Prioritize correctness, reuse, maintainability, and a polished user experience over adding unnecessary features.
