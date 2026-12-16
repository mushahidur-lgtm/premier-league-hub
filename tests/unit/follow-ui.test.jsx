import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { FollowClubButton, FollowPlayerButton } from "../../src/components/FollowButtons.jsx";
import { CLUBS } from "../../src/config/clubs.js";
import { getFollows, MAX_PLAYERS, resetFollows, togglePlayer } from "../../src/lib/follows.js";
import { resetMyClub, setMyClub } from "../../src/lib/storage.js";

const [club, other] = CLUBS;
const player = { id: "101", name: "Sam Example", club: club.slug };

beforeEach(() => {
  localStorage.clear();
  resetFollows();
  resetMyClub();
});

describe("follow a club", () => {
  it("is a toggle with a stable name, and the state is also in words", () => {
    render(<FollowClubButton club={club} />);
    const button = screen.getByRole("button", { name: `Follow ${club.name}` });
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(button.textContent).toContain("Follow");
    expect(button.className).toContain("min-h-11");
    act(() => button.click());
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.textContent).toContain("Following");
    expect(getFollows().clubs).toEqual([club.slug]);
    act(() => button.click());
    expect(getFollows().clubs).toEqual([]);
  });

  it("offers no toggle for the primary club, which is always followed", () => {
    setMyClub(club.slug);
    render(
      <>
        <FollowClubButton club={club} />
        <FollowClubButton club={other} />
      </>,
    );
    expect(screen.queryByRole("button", { name: `Follow ${club.name}` })).toBeNull();
    expect(screen.getByText("Your club, followed")).toBeTruthy();
    expect(screen.getByRole("button", { name: `Follow ${other.name}` })).toBeTruthy();
  });

  it("shows the same state on two buttons at once", () => {
    render(
      <>
        <FollowClubButton club={club} />
        <FollowClubButton club={club} />
      </>,
    );
    act(() => screen.getAllByRole("button")[0].click());
    expect(screen.getAllByRole("button", { pressed: true })).toHaveLength(2);
  });
});

describe("follow a player", () => {
  it("stores the id with its labels", () => {
    render(<FollowPlayerButton player={player} />);
    act(() => screen.getByRole("button", { name: "Follow Sam Example" }).click());
    expect(getFollows().players).toEqual([player]);
  });

  it("says why when the list is full, and still allows unfollowing", () => {
    for (let i = 1; i <= MAX_PLAYERS; i++) togglePlayer({ id: String(i), name: `P ${i}`, club: null });
    render(
      <>
        <FollowPlayerButton player={player} />
        <FollowPlayerButton player={{ id: "1", name: "P 1", club: null }} />
      </>,
    );
    expect(screen.getByRole("button", { name: "Follow Sam Example" }).disabled).toBe(true);
    expect(screen.getByText(`You follow ${MAX_PLAYERS} players, the most allowed.`)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Follow P 1" }).disabled).toBe(false);
  });
});
