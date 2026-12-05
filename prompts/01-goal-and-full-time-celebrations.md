Claude Code Task: Add Goal and Full-Time Celebrations to Match Day
Project Context
You are working on my existing Premier League Hub application:

- GitHub: https://github.com/mushahidur-lgtm/premier-league-hub
- Live site: https://mushahidur.gitlab.io/premier-league-hub/
- Stack: React 18, Vite 6, Tailwind CSS 4
- The application uses live football data from ESPN endpoints and has an existing Match Day / Match Centre experience.

Before making changes, inspect the existing repository architecture, match data flow, components, styling conventions, and tests.
Do not rebuild the Match Day experience or introduce a new data provider. Extend the existing implementation.
Objective
Implement two football celebration experiences:

1. Goal celebration animation when a goal is detected.
2. Full-time celebration for the winning team when a match finishes.

Both features should feel polished, modern, energetic and consistent with the Premier League Hub design.
Feature 1: Goal Celebration Animation
Expected behaviour
When the application detects a new goal in a live match:

- Trigger an exciting goal celebration animation.
- Display a prominent "GOAL!" announcement.
- Show the scoring team's name and badge, if available.
- Display the updated score.
- Include the scorer's name and goal minute, if available from the existing match data.
- Use the scoring team's primary colour as an accent.
- Add a brief visual celebration such as confetti, animated particles or a stadium-inspired flash.
- Animate the score change so users can immediately notice the updated score.

Animation design
The animation should:

1. Start with a quick visual flash or impact effect.
2. Display a large animated GOAL! heading.
3. Show the scorer and goal minute.
4. Animate the score update.
5. Fade out smoothly and return to the normal Match Day interface.

Target duration: approximately 3–5 seconds.
Important requirements

- Trigger only when a genuinely new goal is detected.
- Do not trigger on the initial page load when historical match data is first received.
- Do not trigger again because of a normal component re-render.
- Avoid duplicate celebrations when multiple requests return the same score.
- Handle multiple goals in quick succession without losing goal events.
- Do not assume every score change represents a goal. Handle own goals, penalties and other goal types using the available event data.
- If scorer information is unavailable, still display the celebration using the team name and updated score.
- Ensure that the animation works on desktop and mobile.

Feature 2: Full-Time Winning Team Celebration
Expected behaviour
When a match transitions from live/in-progress to finished:
If there is a winner:

- Display a full-time celebration.
- Show a prominent "FULL TIME" heading.
- Highlight the winning team's badge and name.
- Display the final score.
- Use the winning team's primary colour as the celebration accent.
- Add a tasteful confetti or particle animation.
- Display a clear winning-team indicator.

If the match is a draw:

- Display a "FULL TIME" announcement.
- Show the final score.
- Use a neutral celebration style.
- Do not highlight either team as the winner.

Animation design
The winning-team celebration should:

1. Display a full-time announcement.
2. Animate the final score into view.
3. Bring the winning team's badge and name into focus.
4. Show a short confetti celebration.
5. Transition smoothly back to the normal completed-match view.

Target duration: approximately 5–7 seconds.
Important requirements

- Trigger only when a match transitions from live/in-progress to completed.
- Do not trigger for matches that were already finished when the page initially loaded.
- Do not trigger repeatedly during polling or page re-renders.
- Do not treat postponed, cancelled, abandoned or suspended matches as completed matches with winners.
- Handle draws correctly.
- Do not assume the home team always wins.
- Do not trigger if the match status changes to completed but final scores are unavailable or invalid.

Technical Implementation Requirements

1. Inspect the existing architecture first
   Identify:

- Match Day page and Match Centre components.
- Existing match data hooks and API services.
- ESPN response structures and event data.
- Current polling or refresh intervals.
- Team configuration and badge/image handling.
- Existing animation libraries, if any.
- Existing test infrastructure.

Reuse existing components, utilities and conventions wherever possible.
Do not introduce a new football API. 2. Goal event detection
Implement a reliable goal-event detection mechanism.
Preferred approach:

- Use existing match event/play-by-play data if available.
- Identify goals using event IDs or another stable identifier.
- Track processed goal events to prevent duplicates.
- If detailed event data is unavailable, use score-difference detection as a fallback.
- Associate the score change with the correct team.
- Avoid interpreting unrelated score or match metadata changes as goals.

Use an appropriate persistent or session-level event-deduplication strategy consistent with the existing application architecture.
Do not rely solely on React component state for deduplication if components can unmount and remount. 3. Full-time event detection
Implement match-status transition detection.
Track the previous and current match states and trigger the celebration only when the match moves from an active state to a valid completed state.
Deduplicate using a stable match identifier and completion event identifier or equivalent.
Avoid replaying celebrations after:

- Browser refresh.
- Route navigation.
- Component remount.
- Normal polling.
- Returning to the Match Day page.

4. Animation implementation
   Prefer the project's existing animation dependencies.
   If no animation library is installed, use lightweight CSS animations and React state rather than introducing a large dependency.
   Consider reusable components such as:

- GoalCelebration
- FullTimeCelebration
- CelebrationOverlay

These are suggested names, not mandatory. Follow existing project conventions.
Requirements:

- Smooth animations.
- Responsive layouts.
- No layout shifts in the underlying match cards.
- Appropriate z-index and overlay behaviour.
- Animations must not interfere with scrolling or navigation.
- Use CSS cleanup and proper lifecycle handling.
- Respect `prefers-reduced-motion`.
- Ensure the application remains usable when animations are disabled.

5. User experience
   The experience should be exciting but not overwhelming.

- Keep the existing Match Day interface intact.
- Do not cover the entire screen unnecessarily on mobile.
- Keep celebration text readable.
- Use existing club badges and team colours.
- Avoid excessive sound effects. Do not add audio in this implementation.
- Do not add unrelated features such as goal notifications, push notifications, commentary or new statistics.

Testing Requirements
Add tests covering both features.
Goal celebration tests

- A new goal triggers the animation.
- Initial match loading does not trigger it.
- The same goal does not trigger twice.
- A subsequent goal triggers a new celebration.
- A goal with missing scorer information still works.
- A score change without sufficient goal evidence does not produce an incorrect celebration.
- Multiple goals are handled correctly.

Full-time celebration tests

- A live match transitioning to completed triggers the animation.
- An initially completed match does not trigger it.
- A completed home-team win identifies the correct winner.
- A completed away-team win identifies the correct winner.
- A draw does not identify a winner.
- Postponed, abandoned and cancelled matches do not trigger a winner celebration.
- Repeated polling does not replay the celebration.

Accessibility tests

- Reduced-motion preference is respected.
- Text and score announcements are accessible.
- Colour is not the only indicator of the winning team.
- Existing accessibility standards are maintained.

Use the existing Vitest and Testing Library setup. Update existing tests where appropriate.
Performance and Security

- Avoid unnecessary dependencies.
- Do not introduce additional API polling if existing polling provides the required data.
- Avoid unnecessary React re-renders.
- Do not expose API keys or sensitive configuration.
- Do not introduce unsafe HTML rendering.
- Ensure animation timers and event listeners are cleaned up correctly.
- Keep the existing application bundle-size budget in mind.

Implementation Workflow
Follow these steps:

1. Inspect the repository and document the existing Match Day architecture.
2. Identify the most reliable available source for goal events and match-status transitions.
3. Propose the implementation approach briefly.
4. Implement the goal celebration.
5. Implement the full-time celebration.
6. Integrate both into the existing Match Day and Match Centre experiences.
7. Add unit and component tests.
8. Run the existing project checks:
   - `npm run lint`
   - `npm run typecheck`
   - `npm run test`
   - `npm run build`
   - `npm run check` if available.
9. Fix any regressions introduced by the implementation.
10. Review the final changes for accessibility, responsiveness and performance.

Do not claim a test passed unless you actually ran it.
Deliverables
At completion, provide:

1. Summary of implemented features.
2. Files created and modified.
3. Explanation of how goal detection works.
4. Explanation of how full-time detection works.
5. How duplicate celebrations are prevented.
6. Tests added and actual test results.
7. Any limitations caused by the available ESPN data.
8. Screenshots or a description of the expected desktop and mobile experience.
9. Any recommended follow-up improvements.

Keep this implementation strictly scoped to the two celebration features.
Important: Do not change unrelated Match Day functionality, redesign other pages, replace the existing data architecture, or modify deployment configuration unless absolutely necessary. Preserve existing functionality and visual identity.
