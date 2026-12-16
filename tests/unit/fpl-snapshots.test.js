import { describe, expect, it } from "vitest";
import {
  addSnapshot,
  compareSquads,
  exportSnapshots,
  importSnapshots,
  MAX_IMPORT_BYTES,
  MAX_SNAPSHOTS,
  parseSnapshots,
  renameSnapshot,
  snapshotIssues,
  takeSnapshot,
} from "../../src/lib/snapshots.js";
import { makeFpl, makeSquad, player, spares, squadPlayersList } from "./fpl-helpers.js";

const fpl = makeFpl();
const squad = makeSquad(fpl);
const snap = takeSnapshot(squad, fpl, "  Before GW 18  ", 1000);

describe("squad snapshots (lib/snapshots.js)", () => {
  it("records the squad, today's prices, the season and the gameweek", () => {
    expect(snap).toMatchObject({ name: "Before GW 18", at: 1000, season: "2026-27", gw: 16 });
    expect(snap.squad).toEqual(squad);
    expect(snap.prices[1]).toBe(50);
    expect(takeSnapshot(squad, fpl, "   ", 1).name).toBe("Snapshot");
    expect(takeSnapshot(squad, fpl, "a".repeat(99), 1).name).toHaveLength(40);
  });

  it("survives a round trip through storage and ignores junk", () => {
    const stored = JSON.parse(JSON.stringify({ v: 1, list: [snap, null, { id: 3 }] }));
    expect(parseSnapshots(stored)).toEqual([snap]);
    expect(parseSnapshots("nope")).toEqual([]);
  });

  it("is limited in number, and can be renamed", () => {
    let list = [];
    for (let i = 0; i < MAX_SNAPSHOTS; i++) list = addSnapshot(list, takeSnapshot(squad, fpl, `S${i}`, i));
    expect(list).toHaveLength(MAX_SNAPSHOTS);
    expect(addSnapshot(list, snap)).toBeNull();
    expect(renameSnapshot(list, list[0].id, "New name")[0].name).toBe("New name");
    expect(renameSnapshot(list, list[0].id, "  ")[0].name).toBe("S0");
  });

  it("flags a snapshot from another season or with ids that now name other players", () => {
    expect(snapshotIssues(snap, fpl)).toEqual({ otherSeason: false, mismatched: [], blocked: false });
    expect(snapshotIssues({ ...snap, season: "2025-26" }, fpl).otherSeason).toBe(true);
    const renamed = makeFpl({
      players: [...squadPlayersList().map((p) => (p.id === 4 ? { ...p, name: "Someone else" } : p)), ...spares()],
    });
    expect(snapshotIssues(snap, renamed).mismatched).toEqual(["P4"]);
    // Ids are stable within a season, so a changed display name there doesn't block loading.
    expect(snapshotIssues(snap, renamed).blocked).toBe(false);
    expect(snapshotIssues({ ...snap, season: null }, renamed).blocked).toBe(true);
    expect(snapshotIssues({ ...snap, season: "2025-26" }, fpl).blocked).toBe(true);
  });

  it("compares two squads: who differs, prices, money and FPL's projection", () => {
    const later = makeFpl({
      players: [
        ...squadPlayersList().map((p) => (p.id === 1 ? { ...p, price: 53 } : p)),
        player(101, "DEF", 15, 55, { ep: 6 }),
      ],
    });
    const changed = {
      ...squad,
      bank: 15,
      captain: 8,
      vice: 9,
      picks: squad.picks.map((p) => (p.id === 3 ? { ...p, id: 101, name: "P101", paid: 55 } : p)),
    };
    const d = compareSquads(snap, takeSnapshot(changed, later, "B", 2), later);
    expect(d.onlyA.map((p) => p.name)).toEqual(["P3"]);
    expect(d.onlyB.map((p) => p.name)).toEqual(["P101"]);
    expect(d.priceChanges).toEqual([{ name: "P1", a: 50, b: 53 }]);
    expect(d.a).toMatchObject({ bank: 20, captain: "P3", formation: "4-4-2", value: 750 });
    expect(d.b).toMatchObject({ bank: 15, captain: "P8", value: 758 });
    expect(d.b.ep).toBe(46);
    expect(d.a.ep).toBe(44);
  });

  it("exports to JSON and imports it again under new ids", () => {
    const text = exportSnapshots([snap]);
    expect(JSON.parse(text)).toMatchObject({ app: "premier-league-hub", type: "fpl-squads", version: 1 });
    const result = importSnapshots(text, [snap]);
    expect(result.ok).toBe(true);
    expect(result.added).toHaveLength(1);
    expect(result.added[0].id).not.toBe(snap.id);
    expect({ ...result.added[0], id: snap.id }).toEqual(snap);
  });

  it("refuses a file that is too big, not JSON, not ours, or has a broken squad", () => {
    const error = (text, existing = []) => importSnapshots(text, existing).error;
    expect(error("x".repeat(MAX_IMPORT_BYTES + 1))).toContain("too large");
    expect(error("{not json")).toContain("isn’t JSON");
    expect(error(JSON.stringify({ type: "other" }))).toContain("isn’t a squad file");
    const file = (snapshots, version = 1) =>
      JSON.stringify({ app: "premier-league-hub", type: "fpl-squads", version, snapshots });
    expect(error(file([snap], 2))).toContain("isn’t a squad file");
    expect(error(file([]))).toContain("no squads");
    const broken = { ...snap, squad: { ...snap.squad, picks: [{ id: "x" }] } };
    expect(error(file([snap, broken]))).toContain("Squad 2");
    expect(error(file([snap]), Array(MAX_SNAPSHOTS).fill(snap))).toContain("room");
  });

  it("refuses a time that isn't a real date, which would break the page that shows it", () => {
    for (const at of [1e20, -5, 0]) {
      const text = JSON.stringify({
        app: "premier-league-hub",
        type: "fpl-squads",
        version: 1,
        snapshots: [{ ...snap, at }],
      });
      expect(importSnapshots(text, []).ok).toBe(false);
      expect(parseSnapshots({ v: 1, list: [{ ...snap, at }] })).toEqual([]);
    }
  });

  it("keeps only known fields from an imported file", () => {
    const text = JSON.stringify({
      app: "premier-league-hub",
      type: "fpl-squads",
      version: 1,
      snapshots: [{ ...snap, evil: 1, squad: { ...snap.squad, extra: 2 }, prices: { 1: 50, nope: 1, 2: "x" } }],
    });
    const [added] = importSnapshots(text, []).added;
    expect(added).not.toHaveProperty("evil");
    expect(added.squad).not.toHaveProperty("extra");
    expect(added.prices).toEqual({ 1: 50 });
  });
});
