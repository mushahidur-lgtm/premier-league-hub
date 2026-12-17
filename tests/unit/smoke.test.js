import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DATA_FILES, judgeDeploy } from "../../scripts/lib/smoke.mjs";

const fixtures = Object.fromEntries(
  Object.keys(DATA_FILES).map((n) => [n, readFileSync(`tests/e2e/fixtures/${n}`, "utf8")]),
);
/** The recorded files, as a deploy would serve them. */
const good = () => Object.fromEntries(Object.entries(fixtures).map(([n, text]) => [n, JSON.parse(text)]));
const RUN = Date.parse(JSON.parse(fixtures["meta.json"]).generatedAt);
const HOUR = 3600e3;
const judge = (files = good(), { version = { build: "abc" }, hours = 1, since = null } = {}) =>
  judgeDeploy({ expected: "abc", version, files, now: RUN + hours * HOUR, since });

describe("post-deploy smoke check", () => {
  it("passes a deploy that serves this commit and every data file", () => {
    expect(judge()).toEqual({ errors: [], warnings: [] });
  });

  it("fails on another build, a missing file or an empty one", () => {
    expect(judge(good(), { version: { build: "old" } }).errors[0]).toMatch(/not this commit/);
    expect(judge(good(), { version: null }).errors[0]).toMatch(/version\.json/);
    expect(judge({ ...good(), "stats.json": null }).errors).toEqual(["data/stats.json is missing or not JSON"]);
    expect(judge({ ...good(), "news.json": null }).errors).toEqual(["data/news.json is missing or not JSON"]);
    const files = good();
    files["league.json"].fixtures = [];
    expect(judge(files).errors).toEqual(["data/league.json has no fixtures"]);
  });

  it("fails a file that doesn't pass the pipeline's schema check", () => {
    const files = good();
    files["fpl.json"].players = files["fpl.json"].players.slice(0, 5);
    files["meta.json"].stats.missing = ["everything"];
    const errors = judge(files).errors.join(" | ");
    expect(errors).toMatch(/fpl\.json fails its schema check: players missing or too few/);
    expect(errors).toMatch(/meta\.json fails its schema check: stats summary malformed/);
  });

  it("fails news below the health floor", () => {
    const files = good();
    files["news.json"].items = files["news.json"].items.slice(0, 99);
    expect(judge(files).errors).toEqual(["data/news.json has 99 stories (at least 100 expected)"]);
  });

  it("only warns when the pipeline says its data is degraded or carried over", () => {
    const files = good();
    files["meta.json"].status = "degraded";
    files["meta.json"].problems = ["3 feeds failed"];
    files["fpl.json"].carriedOver = true;
    Object.assign(files["league.json"], { gameweeks: null, fixtures: null, missing: ["gameweeks"] });
    const { errors, warnings } = judge(files);
    expect(errors).toEqual([]);
    expect(warnings).toContain("data/league.json is missing: gameweeks");
    expect(warnings).toContain("data/fpl.json was carried over from the previous deploy");
    expect(warnings.join(" | ")).toContain("3 feeds failed");
  });

  it("only warns when a file was never written because its source failed", () => {
    const files = good();
    files["fpl.json"] = null;
    files["meta.json"].fpl = { asOf: null, carriedOver: false, players: 0, problems: [] };
    expect(judge(files)).toEqual({
      errors: [],
      warnings: ["data/fpl.json was not written: its source failed and there was no earlier copy"],
    });
    // Written by the run but not served: broken.
    files["meta.json"].fpl.asOf = files["meta.json"].generatedAt;
    expect(judge(files).errors).toEqual(["data/fpl.json is missing or not JSON"]);
  });

  it("warns about old data, fails data a day old, and notes data older than the pipeline", () => {
    expect(judge(good(), { hours: 11 })).toEqual({
      errors: [],
      warnings: ["the data was last refreshed 11 hours ago"],
    });
    expect(judge(good(), { hours: 25 }).errors).toEqual(["the data was last refreshed 25 hours ago"]);
    expect(judge(good(), { since: RUN + 1 }).warnings).toEqual(["the data being served is older than this pipeline"]);
    expect(judge(good(), { since: RUN - 1 }).warnings).toEqual([]);
  });
});

describe("post-deploy smoke check: the installable shell", () => {
  const manifest = {
    name: "x",
    start_url: "./",
    icons: [{ sizes: "192x192" }, { sizes: "512x512" }],
  };
  const withShell = (shell) =>
    judgeDeploy({ expected: "abc", version: { build: "abc" }, files: good(), now: RUN + HOUR, shell });

  it("passes a worker of this build and a complete manifest", () => {
    expect(withShell({ worker: 'const BUILD = "abc";', manifest })).toEqual({ errors: [], warnings: [] });
  });
  it("fails a missing worker, a worker from another build, and an incomplete manifest", () => {
    expect(withShell({ worker: null, manifest }).errors).toEqual(["sw.js is missing: the site cannot work offline"]);
    expect(withShell({ worker: 'const BUILD = "old";', manifest }).errors).toEqual([
      "sw.js is from a different build than version.json",
    ]);
    expect(withShell({ worker: 'const BUILD = "abc";', manifest: null }).errors[0]).toMatch(
      /manifest\.json is missing/,
    );
    expect(withShell({ worker: 'const BUILD = "abc";', manifest: { name: "x", icons: [] } }).errors[0]).toMatch(
      /lacks a name/,
    );
  });
  it("is not checked when the caller did not fetch it", () => {
    expect(judge()).toEqual({ errors: [], warnings: [] });
  });
});
