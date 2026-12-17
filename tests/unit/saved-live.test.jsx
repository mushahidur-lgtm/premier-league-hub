// A match in play must keep being polled after one failed poll, and a saved copy must never replay alerts or
// celebrations when the connection comes back.
import { act, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MatchPage from "../../src/components/MatchPage.jsx";
import { clearMemo, resetSourceState, unliveData } from "../../src/lib/data.js";
import { createAlertTracker, claim, resetNotify } from "../../src/lib/notify.js";
import { createCelebrationTracker } from "../../src/lib/celebrate.js";
import { LIVE_POLL_MS } from "../../src/lib/match.js";
import { parseSchedules } from "../../src/lib/parsers.js";
import { resetConnection } from "../../src/lib/online.js";
import { espnEvent } from "./helpers.js";

const summary = JSON.parse(readFileSync("tests/e2e/fixtures/summary.json", "utf8"));
const inPlay = () => {
  const s = structuredClone(summary);
  Object.assign(s.header.competitions[0].status.type, {
    state: "in",
    completed: false,
    name: "STATUS_SECOND_HALF",
    description: "Second Half",
    detail: "60'",
    shortDetail: "60'",
  });
  return s;
};

beforeEach(() => {
  clearMemo();
  resetSourceState();
  resetConnection();
  resetNotify();
});

describe("polling a match in play", () => {
  it("keeps asking after one failed poll, instead of waiting for the ten-minute refresh", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let summaries = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) => {
        if (!/\/summary\?event=/.test(String(url))) return new Response("{}", { status: 404 });
        summaries++;
        if (summaries === 2) throw new TypeError("Failed to fetch"); // the first poll fails
        return new Response(JSON.stringify(inPlay()));
      }),
    );
    render(<MatchPage eventId="401878760" />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(500)));
    expect(summaries).toBe(1);
    await act(async () => void (await vi.advanceTimersByTimeAsync(LIVE_POLL_MS + 1000)));
    expect(summaries).toBe(2); // failed
    await act(async () => void (await vi.advanceTimersByTimeAsync(LIVE_POLL_MS + 1000)));
    expect(summaries).toBe(3); // still trying, and it worked
    expect(screen.queryByText(/Couldn’t refresh/)).toBeNull();
  });
});

describe("coming back online", () => {
  const live = (home, away) =>
    parseSchedules(
      [{ events: [espnEvent({ id: "9", state: "in", homeScore: String(home), awayScore: String(away) })] }],
      null,
    ).fixtures;

  it("replays no celebration or alert: a saved copy is never what the trackers see, and keys are remembered", () => {
    const celebrations = createCelebrationTracker();
    const alerts = createAlertTracker();
    const t0 = Date.parse("2026-11-21T15:30:00Z");
    for (const tracker of [celebrations, alerts]) expect(tracker.observe(live(1, 0), { at: t0 })).toEqual([]);
    // Offline for a while: the page shows the unlived copy and feeds the trackers nothing. Online again, same score.
    expect(unliveData(live(1, 0))[0].state).toBe("pre");
    for (const tracker of [celebrations, alerts]) expect(tracker.observe(live(1, 0), { at: t0 + 120e3 })).toEqual([]);
    // A real goal after reconnecting is told once, and its alert key can be claimed once.
    const goals = alerts.observe(live(2, 0), { at: t0 + 180e3 });
    expect(goals).toHaveLength(1);
    expect(claim(goals[0])).toBe(true);
    expect(claim(goals[0])).toBe(false);
  });
});
