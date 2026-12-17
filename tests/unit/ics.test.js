import { describe, expect, it } from "vitest";
import { CLUBS } from "../../src/config/clubs.js";
import { buildIcs, escapeText, eventUid, foldLine, leftOut, seasonName, utc } from "../../src/lib/ics.js";

const club = (i) => CLUBS[i];
const side = (i) => ({ id: club(i).espnId, name: club(i).name, short: club(i).shortName, abbr: club(i).abbr });
const match = (id, h, a, iso, extra = {}) => ({
  id: id == null ? null : String(id),
  date: iso ? new Date(iso) : null,
  home: side(h),
  away: side(a),
  state: "pre",
  postponed: false,
  competition: "Premier League",
  venue: null,
  source: "espn",
  ...extra,
});
const NOW = new Date("2026-11-19T12:00:00Z");
const opts = {
  now: NOW,
  season: "2026-27",
  host: "example.gitlab.io",
  siteUrl: "https://example.gitlab.io/premier-league-hub/",
};
const bytes = (s) => new TextEncoder().encode(s).length;
/** Unfold per RFC 5545: a CRLF followed by one space or tab continues the line. */
const unfold = (text) => text.replace(/\r\n[ \t]/g, "");
const parse = (text) => unfold(text).split("\r\n").filter(Boolean);

describe("text escaping and folding", () => {
  it("escapes backslash first, then semicolon, comma and line breaks", () => {
    const BS = String.fromCharCode(92);
    const input = ["a", BS, "b;c,d", "\n", "e", "\r\n", "f"].join("");
    expect(escapeText(input)).toBe(["a", BS, BS, "b", BS, ";c", BS, ",d", BS, "ne", BS, "nf"].join(""));
  });

  it("folds at 75 octets without splitting a multi-byte character, and unfolds to the original", () => {
    const long = `SUMMARY:${"Ö".repeat(60)} ${"漢".repeat(30)} end`;
    const folded = foldLine(long);
    for (const line of folded.split("\r\n")) expect(bytes(line)).toBeLessThanOrEqual(75);
    expect(
      folded
        .split("\r\n")
        .slice(1)
        .every((l) => l.startsWith(" ")),
    ).toBe(true);
    expect(unfold(folded)).toBe(long);
    expect(foldLine("short")).toBe("short");
  });

  it("formats UTC stamps", () => {
    expect(utc(new Date("2026-12-17T20:00:00.000Z"))).toBe("20261217T200000Z");
    expect(seasonName(new Date("2027-05-23T15:00:00Z"))).toBe("2026-27");
    expect(seasonName(new Date("2026-08-15T15:00:00Z"))).toBe("2026-27");
    expect(seasonName(new Date("2099-12-01T00:00:00Z"))).toBe("2099-00");
  });
});

describe("the calendar file", () => {
  const out = buildIcs(
    [match(11, 0, 1, "2026-12-05T15:00:00Z", { venue: "Emirates Stadium, London", gameweek: 14 })],
    opts,
  );
  const lines = parse(out.text);

  it("is a well-formed VCALENDAR with CRLF endings and required event fields", () => {
    expect(out.text.endsWith("\r\n")).toBe(true);
    expect(out.text.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines.at(-1)).toBe("END:VCALENDAR");
    expect(lines).toContain("VERSION:2.0");
    expect(lines.some((l) => l.startsWith("PRODID:"))).toBe(true);
    for (const key of ["UID:", "DTSTAMP:", "DTSTART:", "DTEND:", "SUMMARY:"])
      expect(lines.filter((l) => l.startsWith(key))).toHaveLength(1);
    expect(lines.filter((l) => l === "BEGIN:VEVENT")).toHaveLength(out.count);
    for (const line of out.text.split("\r\n")) expect(bytes(line)).toBeLessThanOrEqual(75);
  });

  it("writes exact UTC times, an estimated two-hour end, and labels it", () => {
    expect(lines).toContain("DTSTART:20261205T150000Z");
    expect(lines).toContain("DTEND:20261205T170000Z");
    expect(lines).toContain("DTSTAMP:20261119T120000Z");
    const description = lines.find((l) => l.startsWith("DESCRIPTION:"));
    expect(description).toMatch(/end time is an estimate/);
    expect(description).toMatch(/Gameweek 14/);
    expect(description).toMatch(/Match centre: https:\/\/example\.gitlab\.io\/premier-league-hub\/#\/match\/11/);
    expect(lines).toContain("URL:https://example.gitlab.io/premier-league-hub/#/match/11");
  });

  it("escapes the venue", () => {
    expect(lines).toContain("LOCATION:Emirates Stadium\\, London");
  });

  it("has a stable UID that does not change when the fixture moves or its source changes", () => {
    const uid = (m) => parse(buildIcs([m], opts).text).find((l) => l.startsWith("UID:"));
    const a = uid(match(11, 0, 1, "2026-12-05T15:00:00Z"));
    expect(a).toBe(`UID:plh-2026-27-${club(0).slug}-${club(1).slug}@example.gitlab.io`);
    expect(uid(match(11, 0, 1, "2027-02-10T19:45:00Z"))).toBe(a);
    expect(uid(match(null, 0, 1, "2026-12-06T15:00:00Z", { source: "fpl" }))).toBe(a);
    expect(uid(match(11, 1, 0, "2026-12-05T15:00:00Z"))).not.toBe(a); // the reverse fixture is another event
    expect(eventUid(match(1, 0, 1, "2026-12-05T15:00:00Z"), "2026-27", "h")).toBe(
      `plh-2026-27-${club(0).slug}-${club(1).slug}@h`,
    );
  });

  it("emits a UID once even when a fixture is listed twice", () => {
    const twice = buildIcs(
      [match(11, 0, 1, "2026-12-05T15:00:00Z"), match(null, 0, 1, "2026-12-05T15:00:00Z", { source: "fpl" })],
      opts,
    );
    expect(twice.count).toBe(1);
    expect(twice.left.duplicate).toBe(1);
    const uids = parse(twice.text).filter((l) => l.startsWith("UID:"));
    expect(new Set(uids).size).toBe(uids.length);
  });

  it("leaves out postponed, cancelled, abandoned and undated fixtures and counts them", () => {
    const list = [
      match(1, 0, 1, "2026-12-05T15:00:00Z"),
      match(2, 2, 3, "2026-12-05T15:00:00Z", { postponed: true, statusDetail: "Postponed" }),
      match(3, 4, 5, "2026-12-05T15:00:00Z", { postponed: true, statusDetail: "Cancelled" }),
      match(4, 6, 7, "2026-12-05T15:00:00Z", { state: "in", statusDetail: "Abandoned" }),
      match(null, 8, 9, null, { source: "fpl" }),
    ];
    const r = buildIcs(list, opts);
    expect(r.count).toBe(1);
    expect(r.left).toEqual({ undated: 1, postponed: 3, unknown: 0, duplicate: 0 });
    expect(leftOut(list[0], NOW.getTime())).toBeNull();
  });

  it("is repeatable: the same data and clock give the same file", () => {
    const list = [match(1, 0, 1, "2026-12-05T15:00:00Z"), match(2, 2, 3, "2026-12-06T15:00:00Z")];
    expect(buildIcs(list, opts).text).toBe(buildIcs([...list].reverse(), opts).text);
  });

  it("writes a kick-off after the clocks change as the right instant", () => {
    // 25 October 2026, 00:30 BST (UTC+1) is 23:30Z the day before; 28 March 2027, 01:30 UTC is 02:30 BST.
    const r = parse(
      buildIcs([match(1, 0, 1, "2026-10-24T23:30:00Z"), match(2, 2, 3, "2027-03-28T01:30:00Z")], opts).text,
    );
    expect(r).toContain("DTSTART:20261024T233000Z");
    expect(r).toContain("DTSTART:20270328T013000Z");
    expect(r).toContain("DTEND:20270328T033000Z");
  });

  it("derives the season from the kick-off when none is given, across the year end", () => {
    const r = parse(buildIcs([match(1, 0, 1, "2027-01-01T12:30:00Z")], { ...opts, season: null }).text);
    expect(r.find((l) => l.startsWith("UID:"))).toMatch(/^UID:plh-2026-27-/);
  });
});
