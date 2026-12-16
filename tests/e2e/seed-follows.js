// A visitor who follows the recorded club, one other and three of the recorded squad, for tests and screenshots.
import { readFileSync } from "node:fs";
import { CLUBS } from "../../src/config/clubs.js";
import { RECORDED } from "./mock.js";

const squad = JSON.parse(readFileSync(new URL("./fixtures/roster.json", import.meta.url), "utf8")).athletes;

export const SAMPLE_FOLLOWS = {
  version: 1,
  clubs: [RECORDED.club, CLUBS.find((c) => c.slug !== RECORDED.club).slug],
  players: [1, 8, 15].map((i) => ({ id: squad[i].id, name: squad[i].displayName, club: RECORDED.club })),
  homeMode: null,
};

/** Saved before the first page load only, so changes made during a test survive navigation. */
export const seedFollows = (page) =>
  page.addInitScript(
    (value) => localStorage.getItem("plh-follows-v1") ?? localStorage.setItem("plh-follows-v1", value),
    JSON.stringify(SAMPLE_FOLLOWS),
  );
