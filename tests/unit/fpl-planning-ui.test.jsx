import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { CaptainView } from "../../src/components/FplCaptain.jsx";
import { ChipsView } from "../../src/components/FplChips.jsx";
import { PlannerView } from "../../src/components/FplPlanner.jsx";
import { Snapshots } from "../../src/components/FplSnapshots.jsx";
import { CHIPS_KEY } from "../../src/lib/chips.js";
import { SCENARIO_KEY } from "../../src/lib/scenarios.js";
import { exportSnapshots, SNAPSHOTS_KEY, takeSnapshot } from "../../src/lib/snapshots.js";
import { makeFpl, makeSquad, SLUG } from "./fpl-helpers.js";

const fpl = makeFpl();
const squad = makeSquad(fpl);

/** The view with the squad held in state, as FplPage does it. */
function Held({ view, onChange, initial = squad, ...props }) {
  const View = view;
  const [held, set] = useState(initial);
  return (
    <View
      fpl={fpl}
      squad={held}
      {...props}
      onChange={(next) => {
        set(next);
        onChange?.(next);
      }}
    />
  );
}

const choose = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name) => act(() => screen.getByRole("button", { name }).click());
const figure = (label) =>
  screen.getAllByText(label, { selector: "dt" })[0].parentElement.querySelector("dd").textContent;

function sell(out, into) {
  choose("Sell a player", String(out));
  choose(`Replacement for P${out}`, into);
  act(() => screen.getByRole("button", { name: new RegExp(`Player ${into.slice(1)}`) }).click());
}

describe("transfer planner", () => {
  it("asks for a squad first", () => {
    render(<Held view={PlannerView} initial={{ v: 1, picks: [], bank: 1000, captain: null, vice: null }} />);
    expect(screen.getByRole("link", { name: /My squad/ })).toBeTruthy();
    expect(screen.queryByLabelText("Sell a player")).toBeNull();
  });

  it("claims no hit until the free transfer count is typed in, and labels the hit value an assumption", () => {
    render(<Held view={PlannerView} />);
    sell(3, "P101");
    sell(8, "P102");
    expect(figure("Points hit")).toBe("Not worked out");
    expect(screen.getByText(/Enter your free transfers/)).toBeTruthy();
    choose("Free transfers you have", "1");
    expect(figure("Points hit")).toBe("−4");
    choose("Points per extra transfer (assumption)", "6");
    expect(figure("Points hit")).toBe("−6");
    expect(screen.getByText("Passes FPL’s squad rules")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(SCENARIO_KEY)).free).toBe(1);
  });

  it("shows problems with a fix and won't apply them", () => {
    render(<Held view={PlannerView} />);
    sell(8, "P103");
    const problems = screen.getByRole("list", { name: "What is wrong with this scenario" });
    expect(problems.textContent).toContain("You have spent more than the budget.");
    expect(problems.textContent).toContain("£2.0m short");
    expect(screen.getByRole("button", { name: "Apply to my planner squad" }).disabled).toBe(true);
  });

  it("changes the planner squad only after Apply is confirmed", () => {
    const onChange = vi.fn();
    render(<Held view={PlannerView} onChange={onChange} />);
    sell(3, "P101");
    expect(onChange).not.toHaveBeenCalled();
    click("Apply to my planner squad");
    click("Yes, apply");
    expect(onChange.mock.calls[0][0].picks.map((p) => p.id)).toContain(101);
  });

  it("keeps keyboard focus through the Apply confirmation", () => {
    render(<Held view={PlannerView} />);
    sell(3, "P101");
    click("Apply to my planner squad");
    expect(document.activeElement.textContent).toBe("Yes, apply");
    click("Cancel");
    expect(document.activeElement.textContent).toBe("Apply to my planner squad");
    click("Apply to my planner squad");
    click("Yes, apply");
    expect(document.activeElement.textContent).toBe("What this scenario does");
    expect(screen.getByText("Applied to your planner squad.")).toBeTruthy();
  });

  it("compares scenarios side by side", () => {
    render(<Held view={PlannerView} />);
    choose("Free transfers you have", "1");
    sell(3, "P101");
    click("Add scenario");
    sell(8, "P102");
    const table = screen.getByRole("table", { name: "Scenarios side by side" });
    expect(within(table).getByRole("columnheader", { name: "Scenario 1" })).toBeTruthy();
    expect(within(table).getByRole("columnheader", { name: "Scenario 2" })).toBeTruthy();
  });
});

describe("captaincy view", () => {
  it("lists the XI with its figures and changes the armband only when asked", () => {
    const onChange = vi.fn();
    render(<Held view={CaptainView} onChange={onChange} />);
    const table = screen.getByRole("table", { name: "Captain candidates" });
    expect(within(table).getAllByRole("row")).toHaveLength(12);
    expect(onChange).not.toHaveBeenCalled();
    click("Make P4 captain");
    expect(onChange.mock.calls[0][0].captain).toBe(4);
  });

  it("orders by the figure chosen and warns about small samples and missing data", () => {
    render(<Held view={CaptainView} />);
    choose("Order by", "form");
    expect(screen.getByLabelText("Order by").value).toBe("form");
    expect(screen.getByText(/No score is calculated/)).toBeTruthy();
    expect(screen.getAllByText(/of 9 figures/).length).toBeGreaterThan(0);
  });
});

describe("chip planner", () => {
  const fixtures = Array.from({ length: 10 }, (_, i) => ({
    id: i,
    gameweek: 17,
    home: SLUG[i * 2],
    away: SLUG[i * 2 + 1],
  }));

  it("shows FPL's windows, keeps marks typed by the visitor and saves a plan", () => {
    render(<ChipsView fpl={fpl} squad={squad} fixtures={fixtures} />);
    fireEvent.click(screen.getByLabelText("I have used Bench Boost (Gameweeks 1–19)"));
    choose("Plan Bench Boost (Gameweeks 1–19)", "17");
    expect(screen.getByRole("list", { name: "Problems with this plan" }).textContent).toContain("marked as used");
    const saved = JSON.parse(localStorage.getItem(CHIPS_KEY));
    expect(saved).toMatchObject({ season: "2026-27", plan: { "bboost-1-19": 17 } });
    expect(screen.getByRole("table", { name: /Gameweek outlook/ })).toBeTruthy();
  });

  it("lists the chip windows in the order they close", () => {
    const chip = (name, start, stop) => ({ name, number: 1, start, stop, type: "team" });
    const jumbled = { ...fpl, chips: [chip("wildcard", 20, 38), chip("bboost", 1, 19)] };
    render(<ChipsView fpl={jumbled} squad={squad} fixtures={fixtures} />);
    const items = within(screen.getByRole("list", { name: "Chip windows" })).getAllByRole("listitem");
    expect(items.map((li) => li.textContent.slice(0, 8))).toEqual(["Bench Bo", "Wildcard"]);
  });

  it("says so when FPL's chip list or fixtures are missing, instead of guessing", () => {
    const { rerender } = render(<ChipsView fpl={{ ...fpl, chips: null }} squad={squad} fixtures={fixtures} />);
    expect(screen.getByText(/chip list isn’t in the latest data/)).toBeTruthy();
    rerender(<ChipsView fpl={fpl} squad={squad} fixtures={null} />);
    expect(screen.getByText(/fixture list isn’t available/)).toBeTruthy();
  });
});

describe("squad snapshots", () => {
  const save = (name) => {
    choose("Snapshot name", name);
    click("Save snapshot");
  };
  const list = () => screen.getByRole("list", { name: "Saved snapshots" });

  it("saves, renames, and deletes only after asking", () => {
    render(<Held view={Snapshots} />);
    save("Before GW 18");
    expect(list().textContent).toContain("Before GW 18");
    click("Rename Before GW 18");
    choose("New name for Before GW 18", "Draft");
    click("Save name");
    expect(list().textContent).toContain("Draft");
    click("Delete Draft");
    click("Keep it");
    expect(JSON.parse(localStorage.getItem(SNAPSHOTS_KEY)).list).toHaveLength(1);
    click("Delete Draft");
    click("Yes, delete");
    expect(screen.queryByRole("list", { name: "Saved snapshots" })).toBeNull();
  });

  it("loads a snapshot into the planner only after asking, and compares it", () => {
    const onChange = vi.fn();
    render(<Held view={Snapshots} onChange={onChange} initial={{ ...squad, bank: 7 }} />);
    save("A");
    click("Load A");
    expect(onChange).not.toHaveBeenCalled();
    click("Yes, load it");
    expect(onChange.mock.calls[0][0].bank).toBe(7);
    choose("Compare", "current");
    choose("With", JSON.parse(localStorage.getItem(SNAPSHOTS_KEY)).list[0].id);
    expect(screen.getByRole("table", { name: "Snapshot comparison" })).toBeTruthy();
  });

  it("imports a good file and explains a bad one", async () => {
    render(<Held view={Snapshots} />);
    const input = screen.getByLabelText("Import a squad file");
    const send = async (text, size) => {
      const file = new File([text], "squads.json", { type: "application/json" });
      if (size) Object.defineProperty(file, "size", { value: size });
      file.text = () => Promise.resolve(text);
      await act(async () => {
        fireEvent.change(input, { target: { files: [file] } });
      });
    };
    await send("{nope");
    expect(screen.getByRole("status").textContent).toContain("isn’t JSON");
    await send("x", 5_000_000);
    expect(screen.getByRole("status").textContent).toContain("too large");
    await send(exportSnapshots([takeSnapshot(squad, fpl, "Shared", 1)]));
    expect(screen.getByRole("status").textContent).toContain("Imported 1");
    expect(list().textContent).toContain("Shared");
  });

  it("keeps keyboard focus through load, rename and delete", () => {
    render(<Held view={Snapshots} />);
    save("A");
    const focused = () => document.activeElement.textContent.trim();
    click("Load A");
    expect(focused()).toBe("Yes, load it");
    click("Cancel");
    expect(focused()).toBe("Load A");
    click("Rename A");
    expect(document.activeElement).toBe(screen.getByLabelText("New name for A"));
    click("Cancel");
    expect(focused()).toBe("Rename A");
    click("Delete A");
    expect(focused()).toBe("Yes, delete");
    click("Keep it");
    expect(focused()).toBe("Delete A");
    click("Delete A");
    click("Yes, delete");
    expect(document.activeElement).toBe(screen.getByRole("status"));
  });

  it("says when the browser refuses to save", () => {
    render(<Held view={Snapshots} />);
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    save("A");
    expect(screen.getByRole("status").textContent).toContain("couldn’t save");
  });
});
