// Answers every request the site makes from recorded fixtures, and pins the clock to the time they
// were recorded, so countdowns, "updated 3h ago" and news staleness behave the same on any day.
import { readFileSync } from "node:fs";
import { FIXTURE_SEASONS, fixtureIndex } from "./archive-fixture.js";
import { syntheticSeasons } from "./season-fixture.js";

const dir = new URL("./fixtures/", import.meta.url);
const load = (name) => readFileSync(new URL(name, dir), "utf8");
export const RECORDED = JSON.parse(load("recorded.json"));

// 1×1 transparent PNG for crests, so no request leaves the machine.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

const json = (body, status = 200) => ({ status, contentType: "application/json", body });

/**
 * @param {import("@playwright/test").Page} page
 * @param {{ fail?: RegExp }} [opts] requests matching `fail` get HTTP 500
 */
export async function mockAll(page, { fail } = {}) {
  await page.clock.install({ time: new Date(RECORDED.recordedAt) });
  await page.route(
    (url) => url.hostname !== "localhost",
    (route) => {
      const url = route.request().url();
      if (fail?.test(url)) return route.fulfill(json('{"error":"test"}', 500));
      if (/espncdn\.com/.test(url)) return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
      if (/\/standings/.test(url)) return route.fulfill(json(load("standings.json")));
      // A whole month (the date view): November holds both recorded Saturdays, any other month nothing.
      const month = /\/scoreboard\?dates=(\d{6})&limit=/.exec(url);
      if (month) {
        const events =
          month[1] === "202611"
            ? ["scoreboard.json", "scoreboard-finished.json"].flatMap((f) => JSON.parse(load(f)).events)
            : [];
        return route.fulfill(json(JSON.stringify({ events })));
      }
      // Gameweek 10's Saturday, recorded after it was played (scorers included); any other day, the recorded round.
      if (/\/scoreboard\?dates=20261107/.test(url)) return route.fulfill(json(load("scoreboard-finished.json")));
      if (/\/scoreboard/.test(url)) return route.fulfill(json(load("scoreboard.json")));
      if (/\/summary\?event=/.test(url)) {
        return url.includes(RECORDED.eventId)
          ? route.fulfill(json(load("summary.json")))
          : route.fulfill(json("{}", 404));
      }
      // ESPN core API: one recorded player's previous season; anyone else has no record (404, as ESPN answers).
      const season = /sports\.core\.api\.espn\.com\/.*\/athletes\/(\d+)\/statistics/.exec(url);
      if (season) {
        // ESPN has no statistics for these players in 2002-03 (the archive fixture's oldest season).
        if (/\/seasons\/2002\//.test(url)) return route.fulfill(json("{}", 404));
        // Both recorded players have a season: the first with every group tracked, the other with defending left at
        // zero (ESPN's "not tracked"). Synthetic figures on top of the recording; see season-fixture.js.
        const kind =
          season[1] === RECORDED.playerId ? "full" : season[1] === RECORDED.otherPlayerId ? "untracked" : null;
        return kind
          ? route.fulfill(json(JSON.stringify(syntheticSeasons(JSON.parse(load("athlete-season.json")))[kind])))
          : route.fulfill(json("{}", 404));
      }
      const athlete = /\/athletes\/(\d+)(\/gamelog)?$/.exec(url);
      if (athlete) {
        // The second compared player has a match log with nothing in it (no appearances recorded).
        if (athlete[1] === RECORDED.otherPlayerId && athlete[2])
          return route.fulfill(json('{"names":[],"events":{},"seasonTypes":[]}'));
        if (athlete[1] !== RECORDED.playerId) return route.fulfill(json("{}", 404));
        return route.fulfill(json(load(athlete[2] ? "gamelog.json" : "athlete.json")));
      }
      const team = url.match(/\/teams\/(\d+)\/(schedule|roster)/);
      if (team) {
        const [, id, kind] = team;
        if (id !== RECORDED.espnId) return route.fulfill(json(kind === "roster" ? '{"athletes":[]}' : '{"events":[]}'));
        if (kind === "roster") return route.fulfill(json(load("roster.json")));
        return route.fulfill(json(load(url.includes("fixture=true") ? "schedule-fixtures.json" : "schedule.json")));
      }
      return route.abort();
    },
  );
  // The archive: an index and three synthetic seasons (2025, 2009 with notes, 2002 with rejected scorers).
  await page.route(/\/data\/archive\/(index|\d{4})\.json/, (route) => {
    const name = /archive\/(index|\d{4})\.json/.exec(route.request().url())[1];
    if (name === "index") return route.fulfill(json(JSON.stringify(fixtureIndex())));
    const make = FIXTURE_SEASONS[name];
    return make ? route.fulfill(json(JSON.stringify(make()))) : route.fulfill(json("{}", 404));
  });
  await page.route(/\/data\/(news|meta|league|stats|fpl)\.json/, (route) =>
    route.fulfill(json(load(/(news|meta|league|stats|fpl)\.json/.exec(route.request().url())[0]))),
  );
}
