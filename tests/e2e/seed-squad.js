// A legal 15-player planner squad built from the recorded FPL file, for the review and README screenshots.
import { readFileSync } from "node:fs";
import { parseFpl } from "../../src/lib/fpl.js";
import { addPlayer, emptySquad, setArmband, SQUAD_KEY } from "../../src/lib/squad.js";

export function sampleSquad() {
  const fpl = parseFpl(JSON.parse(readFileSync(new URL("./fixtures/fpl.json", import.meta.url), "utf8")));
  const want = { GKP: 2, DEF: 5, MID: 5, FWD: 3 };
  let squad = emptySquad(fpl.rules.budget);
  // Popular players that leave room for the rest, then the cheapest to fill what is left.
  const popular = [...fpl.players].filter((p) => p.price <= 75).sort((a, b) => (b.points ?? 0) - (a.points ?? 0));
  const cheap = [...fpl.players].sort((a, b) => a.price - b.price);
  for (const [pos, n] of Object.entries(want)) {
    let have = 0;
    for (const p of [...popular, ...cheap]) {
      if (have >= n) break;
      if (p.pos !== pos || (have >= n - 1 && p.price > 55)) continue;
      const next = addPlayer(squad, p, fpl);
      if (next !== squad) have++;
      squad = next;
    }
  }
  const xi = squad.picks.filter((p) => p.start);
  squad = setArmband(squad, "captain", xi.at(-1).id);
  squad = setArmband(squad, "vice", xi.at(-2).id);
  return { key: SQUAD_KEY, value: JSON.stringify(squad) };
}
