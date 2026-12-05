Claude Code: Review and Harden Goal and Full-Time Celebrations
Review the recently implemented Match Day celebration features before considering them complete.
Relevant files:

- `src/lib/celebrate.js`
- `src/components/Celebration.jsx`
- `src/components/MatchdayPage.jsx`
- `src/components/MatchPage.jsx`
- `tests/unit/celebrate.test.js`
- `tests/unit/celebration-ui.test.jsx`

The implementation is already in place. Do not rewrite it.
Required fixes

1. Full-time detection

- Investigate the current requirement that the previous state must be `in`.
- Support a valid `pre` → `post` transition when a match has completed between observations.
- Continue excluding postponed, cancelled, abandoned, suspended and invalid results.
- Add regression tests for matches completing while the browser tab was inactive.
- Ensure an initially completed match still does not trigger a celebration.

2. Penalty shootout winners

- Inspect the existing ESPN parser's `shootout` fields.
- Preserve shootout information in the celebration match model.
- When the regular match score is tied and valid shootout data exists, identify the correct winning team.
- Show a clear penalty-win indicator in the full-time celebration.
- Do not incorrectly combine the shootout score with the match score.
- Add tests for home-team wins on penalties, away-team wins on penalties, and missing shootout data.

3. VAR event identity

- Review goal deduplication and score rollback behaviour.
- Use ESPN goal-event identifiers where available.
- Retain a reliable fallback for scoreboard events without IDs.
- Add a regression test covering an overturned goal followed by a new goal for the same side, including the possibility that ESPN continues returning the old goal event.
- Ensure the new celebration identifies the correct scorer and minute.

4. Missing goal information

- Display the goal minute whenever available, even when the scorer's name is missing.
- Keep the existing fallback announcement when both are unavailable.

5. Queue handling

- Ensure the waiting count is never negative.
- Confirm multiple goals and a subsequent full-time event are processed in the correct order.
- Ensure dismissing one celebration advances to the next without duplication.

Additional validation

- Check responsive behaviour at 375px, 768px and desktop widths.
- Verify reduced-motion behaviour.
- Verify keyboard accessibility and screen-reader announcements.
- Add or update E2E tests for the celebration overlay using mocked ESPN responses.
- Do not add unnecessary dependencies or additional polling.

Run:

- `npm run lint`
- `npm run typecheck`
- `npm test`
- `npm run build`
- `npm run check` if available

Report actual results, files changed, remaining limitations and any tests that could not be executed.
Keep the scope limited to hardening the two existing celebration features. Preserve the current design and all unrelated functionality.
