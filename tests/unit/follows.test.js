import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLUBS } from "../../src/config/clubs.js";
import {
  EMPTY_FOLLOWS,
  followedClubs,
  FOLLOWS_KEY,
  getFollows,
  MAX_CLUBS,
  MAX_PLAYERS,
  parseFollows,
  resetFollows,
  setHomeMode,
  subscribeFollows,
  toggleClub,
  togglePlayer,
  updatePlayerLabels,
  withClubToggled,
  withPlayerToggled,
} from "../../src/lib/follows.js";

const [A, B] = CLUBS.map((c) => c.slug);
const player = (id, extra = {}) => ({ id: String(id), name: `Player ${id}`, club: A, ...extra });

beforeEach(() => {
  localStorage.clear();
  resetFollows();
});

describe("parseFollows", () => {
  it.each([null, undefined, 3, "x", [], {}, { version: 2, clubs: [A] }])("treats %o as nothing followed", (raw) => {
    expect(parseFollows(raw)).toEqual(EMPTY_FOLLOWS);
  });

  it("checks field by field, keeping what is usable", () => {
    const state = parseFollows({
      version: 1,
      clubs: [A, A, 7, "Not A Slug", "gone-club"],
      players: [player(1), player(1), { id: "abc", name: "No" }, { id: "2", name: "" }, { id: "3", name: "C" }, null],
      homeMode: "sideways",
    });
    // A slug that is no longer a club is kept, not dropped.
    expect(state.clubs).toEqual([A, "gone-club"]);
    expect(state.players).toEqual([player(1), { id: "3", name: "C", club: null }]);
    expect(state.homeMode).toBe(null);
  });

  it("is bounded", () => {
    const state = parseFollows({
      version: 1,
      clubs: Array.from({ length: 60 }, (_, i) => `club-${i}`),
      players: Array.from({ length: 90 }, (_, i) => player(i + 1, { name: "n".repeat(500) })),
    });
    expect(state.clubs).toHaveLength(MAX_CLUBS);
    expect(state.players).toHaveLength(MAX_PLAYERS);
    expect(state.players[0].name.length).toBe(60);
  });
});

describe("changing follows", () => {
  it("toggles a club and a player without duplicates", () => {
    let s = withClubToggled(EMPTY_FOLLOWS, A);
    s = withPlayerToggled(s, player(5));
    expect(s.clubs).toEqual([A]);
    expect(s.players).toEqual([player(5)]);
    s = withClubToggled(s, A);
    s = withPlayerToggled(s, player(5));
    expect(s.clubs).toEqual([]);
    expect(s.players).toEqual([]);
  });

  it("refuses a new follow when full instead of dropping an old one", () => {
    const full = parseFollows({ version: 1, players: Array.from({ length: MAX_PLAYERS }, (_, i) => player(i + 1)) });
    expect(withPlayerToggled(full, player(999))).toBe(full);
    expect(withPlayerToggled(full, player(1)).players).toHaveLength(MAX_PLAYERS - 1);
  });

  it("ignores ids and slugs that are not usable", () => {
    expect(withClubToggled(EMPTY_FOLLOWS, "Bad Slug")).toBe(EMPTY_FOLLOWS);
    expect(withPlayerToggled(EMPTY_FOLLOWS, { id: "x", name: "X", club: null })).toBe(EMPTY_FOLLOWS);
  });
});

describe("followedClubs", () => {
  it("counts the primary club as followed once, and lists unknown slugs apart", () => {
    const state = parseFollows({ version: 1, clubs: [B, A, "gone-club"] });
    const { clubs, unavailable } = followedClubs(state, A);
    expect(clubs.map((c) => c.slug)).toEqual([A, B]);
    expect(unavailable).toEqual(["gone-club"]);
    expect(followedClubs(EMPTY_FOLLOWS, B).clubs.map((c) => c.slug)).toEqual([B]);
    expect(followedClubs(EMPTY_FOLLOWS, null).clubs).toEqual([]);
  });
});

describe("the shared store", () => {
  it("persists under the versioned key and survives a reload", () => {
    toggleClub(A);
    togglePlayer(player(7));
    setHomeMode("mine");
    expect(JSON.parse(localStorage.getItem(FOLLOWS_KEY))).toEqual({
      version: 1,
      clubs: [A],
      players: [player(7)],
      homeMode: "mine",
    });
    resetFollows();
    expect(getFollows().players).toEqual([player(7)]);
    expect(getFollows().homeMode).toBe("mine");
  });

  it("returns the same object until something changes", () => {
    expect(getFollows()).toBe(getFollows());
    const before = getFollows();
    setHomeMode("mine");
    expect(getFollows()).not.toBe(before);
    const after = getFollows();
    setHomeMode("mine");
    expect(getFollows()).toBe(after);
  });

  it("updates last-seen labels only for followed players, and only when they differ", () => {
    togglePlayer(player(7));
    const before = getFollows();
    updatePlayerLabels(player(7));
    updatePlayerLabels(player(8, { name: "Not followed" }));
    expect(getFollows()).toBe(before);
    updatePlayerLabels({ id: "7", name: "New Name", club: B });
    expect(getFollows().players).toEqual([{ id: "7", name: "New Name", club: B }]);
  });

  it("follows changes made in another tab, including a cleared storage", () => {
    const seen = vi.fn();
    const stop = subscribeFollows(seen);
    expect(getFollows()).toEqual(EMPTY_FOLLOWS);
    localStorage.setItem(FOLLOWS_KEY, JSON.stringify({ version: 1, clubs: [B] }));
    window.dispatchEvent(new StorageEvent("storage", { key: FOLLOWS_KEY }));
    expect(seen).toHaveBeenCalledTimes(1);
    expect(getFollows().clubs).toEqual([B]);
    localStorage.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    expect(getFollows()).toEqual(EMPTY_FOLLOWS);
    window.dispatchEvent(new StorageEvent("storage", { key: "plh-other" }));
    expect(seen).toHaveBeenCalledTimes(2);
    stop();
  });

  it("works when storage is unreadable, unwritable or corrupt", () => {
    localStorage.setItem(FOLLOWS_KEY, "{not json");
    expect(getFollows()).toEqual(EMPTY_FOLLOWS);
    resetFollows();
    vi.spyOn(localStorage, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(getFollows()).toEqual(EMPTY_FOLLOWS);
    toggleClub(A);
    expect(getFollows().clubs).toEqual([A]);
  });
});
