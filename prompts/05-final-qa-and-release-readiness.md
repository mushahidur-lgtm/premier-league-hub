Premier League Hub — Final QA, Corrective Fixes & Release Readiness
Project
Repository: https://github.com/mushahidur-lgtm/premier-league-hub
Production website: https://mushahidur.gitlab.io/premier-league-hub/
Production deployment platform: GitLab Pages.
GitHub is the development/mirror repository. GitLab `origin main` is the production deployment branch, as documented in the project instructions.
Objective
Perform a focused final QA review of the recently implemented Match Day Centre features.
The implementation includes:

- D — Matchday Summary
- C — Pinned Matches
- A — Live Match Wall
- B — Static Live Events List
- Existing goal and full-time celebrations

The implementation is substantially complete. Do not redesign or rebuild these features.
Focus on correcting verified defects, improving test coverage, validating integration, and confirming production release readiness.
The main issues identified in the previous review are:

1. Fixtures whose kickoff has passed can still be counted as Remaining.
2. Match Centre event-list integration needs stronger end-to-end verification.
3. Cross-match event ordering currently relies on match minutes rather than reliable real-world timestamps.
4. The Live Match Wall layout needs a final design decision.
5. GitLab production deployment has not been verified.

6. Repository inspection and safeguards
   Before making changes:

- Read `CLAUDE.md`, `PLAN.md`, and relevant project documentation.
- Inspect the current Git branch, working tree, latest commits, and remotes.
- Review the implementation of `matchday.js`, `pins.js`, `events.js`, `LiveWall.jsx`, `EventsList.jsx`, `GameweekSummary.jsx`, and `Pins.jsx`.
- Review the Match Day and Match Centre integrations.
- Inspect existing unit, component, and Playwright tests.
- Review GitLab CI and Pages deployment configuration.

Preserve existing uncommitted user changes.
Do not reset, overwrite, or discard work.
Do not commit, push, merge, or deploy.
Do not modify production deployment configuration unless a verified defect makes it necessary. If a deployment configuration issue is found, explain it and request approval before changing it.
Proceed with focused fixes and tests after inspection. 2. High priority — Correct Remaining fixture classification
Problem
The current implementation allows a fixture whose kickoff time has passed to remain classified as `upcoming` for up to 3.5 hours while waiting for an ESPN status update.
This can make the Matchday Summary report fixtures as Remaining even though kickoff has already passed.
The intended definition is:
Remaining means scheduled fixtures that have not yet reached their kickoff time.
Required behavior
Review the existing status normalization and fixture classification logic.
Implement a reliable distinction between:

- Upcoming: scheduled fixture with kickoff in the future.
- Awaiting status: kickoff has passed, but the provider has not confirmed whether the match started.
- Live: provider explicitly confirms the match is in progress.
- Completed: provider confirms the match has finished.
- Postponed: provider explicitly confirms postponement.
- Cancelled: provider explicitly confirms cancellation.
- Unknown: insufficient or invalid fixture information.

Matchday Summary

- Count only genuinely upcoming fixtures as Remaining.
- Do not count Awaiting status fixtures as Remaining.
- Do not classify a fixture as Live solely because its kickoff time has passed.
- Do not classify a fixture as Completed solely because it has a score.
- Continue to rely on authoritative provider status for Live and Completed classifications.
- If the summary needs to communicate uncertain fixtures, consider a separate Awaiting status count or a concise explanatory indicator.
- Avoid adding unnecessary metrics if they make the summary confusing.

Live Match Wall

- Do not silently discard fixtures awaiting provider status.
- Display them in a sensible section or state.
- Clearly distinguish uncertain status from confirmed live matches.
- Avoid presenting an uncertain fixture as live.

Time handling

- Use the application's existing timezone conventions.
- Handle UTC timestamps correctly.
- Handle missing or malformed kickoff timestamps.
- Avoid relying on the browser's timezone in a way that changes fixture classification unexpectedly.
- Make classification deterministic in tests by injecting or controlling the current time.

Add unit tests covering:

1. Future scheduled fixture.
2. Kickoff exactly at the current time.
3. Kickoff one minute in the past.
4. Kickoff several hours in the past with stale scheduled status.
5. Explicitly live fixture.
6. Explicitly completed fixture.
7. Postponed fixture.
8. Cancelled fixture.
9. Missing kickoff timestamp.
10. Invalid kickoff timestamp.

Do not reintroduce a grace period that makes already-started fixtures appear as Remaining. 3. High priority — Match Centre event-list integration
Problem
The Events List has been implemented on Match Day and Match Centre, but the Match Centre integration needs stronger end-to-end verification.
Inspect the complete data flow:

- ESPN event retrieval.
- Event normalization.
- Event identity and deduplication.
- Match Centre event rendering.
- Polling updates.
- Navigation between Match Day and Match Centre.

Required verification
Confirm that:

- Events appear on the correct Match Centre page.
- Events belong to the correct fixture.
- Events update when new provider data arrives.
- Repeated polls do not create duplicate events.
- Event ordering is stable.
- Missing player names or minutes do not break rendering.
- VAR updates do not create misleading duplicate goal events.
- The same event is not duplicated when navigating between Match Day and Match Centre.
- An empty event response produces a useful empty state.
- The component remains usable on mobile.

Add or extend Playwright tests using deterministic mocked fixtures.
At minimum, test:

1. Match Centre displays a goal event.
2. Match Centre displays a red-card event.
3. The event list expands and collapses.
4. New events appear after a mocked polling update.
5. Repeated identical polling responses do not duplicate events.
6. A VAR update does not incorrectly attribute an event.
7. Match Day and Match Centre show consistent event information.
8. Missing event fields are handled gracefully.

Do not depend on a real match being in progress. 4. Medium priority — Improve cross-match event ordering
Problem
The current Events List sorts events by match minute across different fixtures.
This can be misleading because match minutes are not real-world timestamps.
For example, an event at 75 minutes in one fixture may have happened earlier in real time than an event at 10 minutes in another fixture.
Required investigation
Inspect the actual ESPN event fields available in the current application.
Determine whether reliable event timestamps are available.
Preferred implementation
If reliable event timestamps exist:

- Normalize them into a consistent timestamp format.
- Sort events newest first by timestamp.
- Handle missing timestamps without crashing.
- Use match minute as secondary information, not as a substitute for a real timestamp.

If reliable timestamps do not exist:

- Do not invent timestamps.
- Do not imply that cross-match chronology is exact.
- Group events by match, or clearly label the ordering as based on match minute.
- Keep the existing static collapsible list design.
- Document the provider limitation.

Do not introduce another API or data provider to solve this.
Add tests for timestamp sorting, missing timestamps, and events with identical timestamps. 5. Live Match Wall — Final design decision
Review the current Match Day layout.
The implementation currently uses:

- Live Match Wall for live matches.
- Coming up section for upcoming matches.
- Results section for completed matches.

The original prompt described a wall containing all relevant fixtures, with pinned fixtures prioritized.
Evaluate whether the existing three-section layout provides a better user experience than a single unified grid.
Consider:

- Desktop readability.
- Mobile usability.
- Pinned fixture visibility.
- Clear distinction between live, upcoming, and completed matches.
- Match Centre navigation.
- Existing application design conventions.
- Avoiding duplicated fixture cards.

Preferred decision
Keep the current Live / Coming up / Results structure if it is clear, consistent, and usable.
Do not force a unified grid simply to match the original wording.
However:

- Ensure pin ordering is correct in every relevant section.
- Ensure pinned live matches appear before unpinned live matches.
- Ensure pinned upcoming matches appear before unpinned upcoming matches.
- Ensure completed pinned matches are handled consistently.
- Ensure fixtures are never duplicated across sections.

If a layout improvement is genuinely justified, explain it before making a substantial structural change.
Add or update sorting and rendering tests. 6. Pinned Matches regression review
Review the existing implementation without rewriting it unnecessarily.
Verify:

- Versioned localStorage format.
- Stable fixture IDs.
- Persistence after refresh.
- Persistence after navigation.
- Upcoming fixtures do not expire simply because kickoff is in the future.
- Live fixtures remain pinned.
- Completed fixtures expire seven days after the recorded completion observation.
- Postponed and cancelled fixtures use the first-observed terminal timestamp.
- Expiry timestamps are not reset on every render or refresh.
- Temporarily missing fixtures do not immediately lose their pins.
- Invalid storage data is handled safely.
- The maximum pin limit is handled gracefully.

Check whether the 50-pin maximum has a clear user-facing behavior.
Add tests only where coverage is missing. 7. Celebration regression review
Preserve the existing celebration implementation.
Verify:

- Goal celebrations are not duplicated between Match Day and Match Centre.
- Full-time celebrations work correctly.
- Penalty shootout winners are handled.
- VAR updates do not cause false goal celebrations.
- Existing event identity logic remains intact.
- Navigation does not replay old celebrations.
- Reduced-motion preferences are respected.
- Keyboard dismissal works.
- Screen-reader announcements remain meaningful.

Do not rewrite the celebration system unless a reproducible defect is found. 8. Regression and test execution
Run the relevant project checks using existing scripts.
At minimum:

- Lint.
- Formatting check.
- Type checking, if configured.
- Unit tests.
- Relevant component tests.
- Relevant Playwright tests.
- Production build.

Do not claim a check passed unless it was actually executed successfully.
Investigate any flaky tests. Do not simply rerun them until they pass and ignore the underlying issue.
Pay particular attention to:

- The previously reported flaky statistics test.
- Match Day and Match Centre integration.
- Existing Fantasy functionality.
- Club and Player pages.
- News pages.
- Navigation and routing.
- Light and dark themes.

Responsive testing
Verify:

- 1440px desktop.
- 1280px desktop.
- 768px tablet.
- 375px mobile.

Check for horizontal overflow, clipped scores, inaccessible controls, and overlapping content. 9. GitLab production release readiness
This is a verification task only. Do not deploy.
Inspect the Git remotes and determine:

- Which branch is the current development branch.
- Which branch is configured for GitLab Pages production.
- Whether the current implementation exists on the GitLab production branch.
- Whether the relevant GitLab pipeline has run.
- Whether the Pages deployment succeeded.
- Whether the deployed commit corresponds to the current implementation.
- Whether the GitLab Pages site is serving the expected application version.

Use available repository information and accessible GitLab status information.
Do not treat a successful Vercel check on GitHub as proof of GitLab Pages deployment.
If GitLab access is unavailable, explicitly state what cannot be verified and provide the exact manual checks required.
Do not:

- Push to GitLab.
- Push to GitHub.
- Trigger a production deployment.
- Change remotes.
- Change branches.
- Modify deployment settings without approval.

10. Documentation
    Update `PLAN.md` to reflect:

- Corrected fixture classification.
- Match Centre event-list verification.
- Event ordering behavior and provider limitations.
- Final Live Match Wall layout decision.
- Tests executed.
- Remaining release blockers.

Keep documentation concise and consistent with the existing project conventions.
Do not unnecessarily rewrite `CLAUDE.md` or other project documentation. 11. Scope restrictions
This is a corrective QA and release-readiness task.
Do not:

- Redesign the application.
- Rebuild the Match Day Centre.
- Add Home page functionality.
- Add a moving ticker.
- Add a Matchday Digest.
- Add new providers or APIs.
- Introduce a backend or authentication.
- Add unrelated features.
- Change production infrastructure.
- Commit, push, merge, or deploy.

Prioritize correctness and stability over additional functionality. 12. Final report
Provide a structured report with these sections:
A. Executive summary
State whether the implementation is ready for production, ready with caveats, or not ready.
B. Corrective changes
List the actual defects found and the changes made.
C. Matchday Summary
Explain the final classification rules, especially Awaiting status versus Remaining.
D. Match Centre Events
Explain the integration and Playwright test results.
E. Event ordering
State whether reliable timestamps exist and explain the final sorting strategy.
F. Live Match Wall
Explain whether the existing separate sections were retained or changed and why.
G. Pins and celebrations
Summarize regression test results.
H. Test results
Provide exact commands, pass/fail counts, and unresolved failures.
I. GitLab deployment readiness
State the production branch, latest verified commit, pipeline status, Pages status, and anything that could not be verified.
J. Remaining blockers
List only genuine unresolved issues.
K. Recommended next action
Give one clear recommendation for the next step.
Completion criteria: The existing Match Day Centre features must work together reliably, the Remaining metric must not misrepresent fixtures, Match Centre event integration must be tested, event ordering must be transparent, and GitLab deployment readiness must be accurately reported.
Do not claim production readiness if any critical issue remains unresolved.
