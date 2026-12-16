import { renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useSharedPoll } from "../../src/lib/data.js";

afterEach(() => Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true }));

it("in a hidden tab polls only for subscribers that asked to (browser alerts)", () => {
  vi.useFakeTimers();
  Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
  const page = vi.fn();
  const alerts = vi.fn();
  renderHook(() => useSharedPoll("k", page, true, 60e3));
  const host = renderHook(() => useSharedPoll("k", alerts, true, 60e3, { background: true }));
  vi.advanceTimersByTime(60e3);
  expect([page.mock.calls.length, alerts.mock.calls.length]).toEqual([0, 1]);
  host.unmount();
  vi.advanceTimersByTime(60e3);
  expect([page.mock.calls.length, alerts.mock.calls.length]).toEqual([0, 1]);
});
