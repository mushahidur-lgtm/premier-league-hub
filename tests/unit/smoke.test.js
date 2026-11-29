import { describe, expect, it } from "vitest";
import { judgeDeploy } from "../../scripts/lib/smoke.mjs";

const good = () => ({
  "news.json": { items: [1] },
  "meta.json": { feeds: [1], status: "ok" },
  "league.json": { fixtures: [1], missing: [], carriedOver: [] },
  "stats.json": { seasons: [] },
  "fpl.json": { players: [1], carriedOver: false },
});
const judge = (files = good(), version = { build: "abc" }) => judgeDeploy({ expected: "abc", version, files });

describe("post-deploy smoke check", () => {
  it("passes a deploy that serves this commit and every data file", () => {
    expect(judge()).toEqual({ errors: [], warnings: [] });
  });

  it("fails on another build, a missing file or an empty one", () => {
    expect(judge(good(), { build: "old" }).errors[0]).toMatch(/not this commit/);
    expect(judge(good(), null).errors[0]).toMatch(/version\.json/);
    expect(judge({ ...good(), "stats.json": null }).errors).toEqual(["data/stats.json is missing or not JSON"]);
    expect(judge({ ...good(), "fpl.json": { players: [] } }).errors).toEqual(["data/fpl.json has no players"]);
  });

  it("only warns when the pipeline says its data is degraded", () => {
    const files = good();
    files["meta.json"] = { feeds: [1], status: "degraded", problems: ["3 feeds failed"] };
    files["fpl.json"] = { players: [1], carriedOver: true };
    files["league.json"] = { fixtures: [], missing: ["gameweeks"] };
    const { errors, warnings } = judge(files);
    expect(errors).toEqual([]);
    expect(warnings.join(" | ")).toMatch(/3 feeds failed.*|carried over/);
    expect(warnings).toContain("data/league.json is missing: gameweeks");
  });
});
