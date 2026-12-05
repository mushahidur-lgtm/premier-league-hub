import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CelebrationLayer, useCelebrations } from "../../src/components/Celebration.jsx";
import { FULL_TIME_MS, GOAL_MS } from "../../src/lib/celebrate.js";

const side = (id, short, score) => ({ id, name: `${short} FC`, short, logo: null, score, colour: "#EF0107" });
const goal = (extra = {}) => ({
  type: "goal",
  id: "m:home:1",
  matchId: "m",
  side: "home",
  home: side("359", "Reds", 1),
  away: side("363", "Blues", 0),
  scorer: { name: "Saka", minute: "12'", kind: "goal" },
  before: { home: 0, away: 0 },
  ...extra,
});
const fullTime = (winner) => ({
  type: "fulltime",
  id: "m:ft",
  matchId: "m",
  home: side("359", "Reds", 2),
  away: side("363", "Blues", winner ? 0 : 2),
  winner,
});

function mockMotion(reduce) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: reduce, addEventListener() {}, removeEventListener() {} })),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  mockMotion(false);
});
afterEach(() => vi.unstubAllGlobals());

describe("CelebrationLayer", () => {
  it("renders nothing visible, and an empty live region, when there is nothing to celebrate", () => {
    const { container } = render(<CelebrationLayer current={null} waiting={0} next={() => {}} />);
    expect(container.querySelector(".cele-root")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("");
  });

  it("announces a goal with team, scorer and score, and shows confetti and flash", () => {
    const { container } = render(<CelebrationLayer current={goal()} waiting={0} next={() => {}} />);
    expect(screen.getByRole("status").textContent).toContain("Goal for Reds. Saka 12'. Reds 1, Blues 0.");
    expect(container.querySelector(".cele-confetti")).not.toBeNull();
    expect(container.querySelector(".cele-flash")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Dismiss celebration" })).toBeTruthy();
  });

  it("still shows a goal when the scorer is unknown", () => {
    render(<CelebrationLayer current={goal({ scorer: null })} waiting={0} next={() => {}} />);
    expect(screen.getByRole("status").textContent).toContain("Goal for Reds. Reds 1, Blues 0.");
  });

  it("counts the scoring side up from the old score", () => {
    const { container } = render(<CelebrationLayer current={goal()} waiting={0} next={() => {}} />);
    const nums = () => [...container.querySelectorAll(".cele-score")].map((n) => n.textContent);
    expect(nums()).toEqual(["0", "0"]);
    act(() => void vi.advanceTimersByTime(950));
    expect(nums()).toEqual(["1", "0"]);
  });

  it("marks the winner with a word and an icon, not only colour", () => {
    const { container } = render(<CelebrationLayer current={fullTime("home")} waiting={0} next={() => {}} />);
    expect(container.textContent).toContain("Full time");
    expect(container.textContent).toContain("Winner");
    expect(container.querySelectorAll("svg.lucide-trophy")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("Full time. Reds win. Reds 2, Blues 0.");
  });

  it("names no winner for a draw", () => {
    const { container } = render(<CelebrationLayer current={fullTime(null)} waiting={0} next={() => {}} />);
    expect(container.textContent).not.toContain("Winner");
    expect(screen.getByRole("status").textContent).toContain("Full time. A draw. Reds 2, Blues 2.");
  });

  it("leaves after its time, and a full-time card stays longer than a goal", () => {
    const next = vi.fn();
    const { rerender } = render(<CelebrationLayer current={goal()} waiting={0} next={next} />);
    act(() => void vi.advanceTimersByTime(GOAL_MS - 1));
    expect(next).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(2));
    expect(next).toHaveBeenCalledTimes(1);
    rerender(<CelebrationLayer current={fullTime("home")} waiting={0} next={next} />);
    act(() => void vi.advanceTimersByTime(GOAL_MS + 100));
    expect(next).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(FULL_TIME_MS - GOAL_MS));
    expect(next).toHaveBeenCalledTimes(2);
  });

  it("clears its timer when it unmounts", () => {
    const next = vi.fn();
    const { unmount } = render(<CelebrationLayer current={goal()} waiting={0} next={next} />);
    unmount();
    act(() => void vi.advanceTimersByTime(FULL_TIME_MS * 2));
    expect(next).not.toHaveBeenCalled();
  });

  it("with reduced motion: no confetti, no flash, the new score at once, same announcement", () => {
    mockMotion(true);
    const { container } = render(<CelebrationLayer current={goal()} waiting={0} next={() => {}} />);
    expect(container.querySelector(".cele-confetti")).toBeNull();
    expect(container.querySelector(".cele-flash")).toBeNull();
    expect([...container.querySelectorAll(".cele-score")].map((n) => n.textContent)).toEqual(["1", "0"]);
    expect(screen.getByRole("status").textContent).toContain("Goal for Reds.");
    expect(container.textContent).toContain("Saka");
  });

  it("never takes pointer events from the page except on the card itself", () => {
    const { container } = render(<CelebrationLayer current={goal()} waiting={0} next={() => {}} />);
    expect(container.querySelector(".cele-root").className).toContain("pointer-events-none");
  });
});

describe("useCelebrations", () => {
  const live = (h, details = [], id = "m1") => ({
    id,
    state: "in",
    postponed: false,
    home: { id: "359", name: "Reds", short: "Reds", logo: null, score: h },
    away: { id: "363", name: "Blues", short: "Blues", logo: null, score: 0 },
    details,
  });

  function Probe({ matches, fresh = true, at }) {
    const c = useCelebrations(matches, { fresh, at });
    return (
      <p>
        {c.current ? c.current.id : "none"}|{c.waiting}
      </p>
    );
  }

  it("is quiet on the first data, queues a new goal once, and ignores re-renders", () => {
    const first = [live(0)];
    const { rerender, container } = render(<Probe matches={first} at={1000} />);
    expect(container.textContent).toBe("none|0");
    rerender(<Probe matches={first} at={1000} />);
    const second = [live(1, [{ kind: "goal", minute: "9'", teamId: "359", name: "A" }])];
    rerender(<Probe matches={second} at={2000} />);
    expect(container.textContent).toBe("m1:goal:1|0");
    rerender(<Probe matches={second} at={2000} />);
    rerender(<Probe matches={[...second]} at={2000} />);
    expect(container.textContent).toBe("m1:goal:1|0");
  });

  it("does not use saved or failed data as a baseline", () => {
    const { rerender, container } = render(<Probe matches={[live(0, [], "m2")]} fresh={false} at={1000} />);
    rerender(<Probe matches={[live(2, [], "m2")]} fresh at={2000} />);
    // First fresh look is the baseline: the two goals in it are not celebrated.
    expect(container.textContent).toBe("none|0");
  });
});

describe("celebration details", () => {
  it("shows the minute when the scorer's name is missing", () => {
    const { container } = render(
      <CelebrationLayer
        current={goal({ scorer: { name: null, minute: "12'", kind: "goal" } })}
        waiting={0}
        next={() => {}}
      />,
    );
    expect(container.textContent).toContain("12'");
    expect(container.textContent).not.toContain("null");
    expect(screen.getByRole("status").textContent).toContain("Goal for Reds. 12'. Reds 1, Blues 0.");
  });

  it("shows a penalty win clearly, apart from the match score", () => {
    const c = {
      ...fullTime("home"),
      away: side("363", "Blues", 2),
      home: side("359", "Reds", 2),
      penalties: { home: 5, away: 4 },
    };
    const { container } = render(<CelebrationLayer current={c} waiting={0} next={() => {}} />);
    expect(container.textContent).toContain("Reds win on penalties (5–4)");
    expect([...container.querySelectorAll(".cele-score")].map((n) => n.textContent)).toEqual(["2", "2"]);
    expect(screen.getByRole("status").textContent).toContain("Reds win on penalties, 5–4.");
  });

  it("Escape and the button each dismiss that celebration, by id", () => {
    const next = vi.fn();
    const { rerender } = render(<CelebrationLayer current={goal()} waiting={0} next={next} />);
    act(() => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(next).toHaveBeenLastCalledWith("m:home:1");
    screen.getByRole("button", { name: "Dismiss celebration" }).click();
    expect(next).toHaveBeenCalledTimes(2);
    rerender(<CelebrationLayer current={null} waiting={0} next={next} />);
    act(() => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(next).toHaveBeenCalledTimes(2);
  });

  it("the dismiss button is a 44px keyboard target", () => {
    render(<CelebrationLayer current={goal()} waiting={0} next={() => {}} />);
    const button = screen.getByRole("button", { name: "Dismiss celebration" });
    expect(button.className).toContain("size-11");
    expect(button.tabIndex).toBe(0);
  });
});

describe("the queue", () => {
  const live = (h, a, details, state = "in") => ({
    id: "q1",
    state,
    completed: state === "post",
    postponed: false,
    home: { id: "359", name: "Reds", short: "Reds", logo: null, score: h },
    away: { id: "363", name: "Blues", short: "Blues", logo: null, score: a },
    details,
  });
  const g = (teamId, name, minute) => ({ kind: "goal", minute, teamId, name });

  function Harness({ matches, at }) {
    const c = useCelebrations(matches, { fresh: true, at });
    return (
      <div>
        <p data-testid="now">{c.current ? c.current.id : "none"}</p>
        <p data-testid="waiting">{c.waiting}</p>
        <button onClick={() => c.next(c.current?.id)}>advance</button>
      </div>
    );
  }
  const read = () => [screen.getByTestId("now").textContent, screen.getByTestId("waiting").textContent];

  it("plays two goals and then full time in order, one at a time, never repeating", () => {
    const { rerender } = render(<Harness matches={[live(0, 0, [])]} at={1000} />);
    expect(read()).toEqual(["none", "0"]);
    const after = [live(2, 0, [g("359", "A", "10'"), g("359", "B", "20'")], "post")];
    rerender(<Harness matches={after} at={2000} />);
    expect(read()).toEqual(["q1:goal:1", "2"]);
    rerender(<Harness matches={[...after]} at={2000} />); // same data again
    expect(read()).toEqual(["q1:goal:1", "2"]);
    const advance = () => act(() => void screen.getByText("advance").click());
    advance();
    expect(read()).toEqual(["q1:goal:2", "1"]);
    advance();
    expect(read()).toEqual(["q1:ft", "0"]);
    advance();
    expect(read()).toEqual(["none", "0"]);
    advance(); // nothing left: still fine, never negative
    expect(read()).toEqual(["none", "0"]);
  });
});
