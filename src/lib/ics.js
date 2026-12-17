// @ts-check
/**
 * An iCalendar (RFC 5545) file of fixtures, built in the browser from the fixture data already on the page.
 *
 * - Times are UTC ("...Z"): the instant is exact, and the calendar app shows it in its owner's zone, daylight saving
 *   included. No VTIMEZONE block is needed.
 * - A match's real length is not published. The end is kick-off plus `ESTIMATED_MINUTES` and the description
 *   says it is an estimate.
 * - UID is `plh-<season>-<home>-<away>@<host>`: each pair meets once at home a season, so the id stays the same when
 *   a fixture moves or comes from a different provider, and importing a fresh export again replaces the events
 *   in apps that match on UID instead of adding copies. A file never holds one UID twice.
 * - Postponed, cancelled and undated fixtures are left out (counted, so the page can say so).
 *
 * Text is escaped (`\`, `;`, `,`, line breaks) and lines are folded to 75 octets without splitting a UTF-8 character.
 */
import { clubByEspnId } from "../config/clubs.js";
import { classifyMatch } from "./matchday.js";

/** The length shown for a match: ninety minutes, the interval and added time, rounded up. */
export const ESTIMATED_MINUTES = 120;
const CRLF = "\r\n";

/** Escape a TEXT value. @param {string} s */
export const escapeText = (s) =>
  String(s)
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");

const encoder = new TextEncoder();

/**
 * Fold a content line: no line longer than 75 octets, continuation lines begin with one space.
 * @param {string} line
 */
export function foldLine(line) {
  if (encoder.encode(line).length <= 75) return line;
  const out = [];
  let current = "";
  let size = 0;
  for (const ch of line) {
    const n = encoder.encode(ch).length;
    // Continuation lines start with a space, which counts toward their 75 octets.
    const limit = out.length ? 74 : 75;
    if (size + n > limit) {
      out.push(current);
      current = "";
      size = 0;
    }
    current += ch;
    size += n;
  }
  out.push(current);
  return out.map((l, i) => (i ? ` ${l}` : l)).join(CRLF);
}

/** 2026-12-17T20:00:00.000Z → "20261217T200000Z". @param {Date} d */
export const utc = (d) =>
  d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");

/** The season a kick-off belongs to, named "2026-27" (July to June). @param {Date} d */
export function seasonName(d) {
  const y = d.getUTCFullYear() - (d.getUTCMonth() < 6 ? 1 : 0);
  return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
}

/** The stable id of a fixture, or null when a side is not a known club. @param {any} m @param {string} season @param {string} host */
export function eventUid(m, season, host) {
  const home = clubByEspnId(m.home?.id)?.slug;
  const away = clubByEspnId(m.away?.id)?.slug;
  return home && away ? `plh-${season}-${home}-${away}@${host}` : null;
}

/**
 * Why a fixture is not in an export: "undated", "postponed" (postponed, cancelled or abandoned) or "unknown" (a side
 * that is not a club of this site). Null when it is exported.
 * @param {any} m @param {number} now
 */
export function leftOut(m, now) {
  if (!m?.date || Number.isNaN(m.date.getTime())) return "undated";
  const status = classifyMatch(m, now);
  if (status === "postponed" || status === "cancelled" || status === "abandoned") return "postponed";
  return clubByEspnId(m.home?.id) && clubByEspnId(m.away?.id) ? null : "unknown";
}

/**
 * The calendar file for a list of matches.
 * @param {any[]} matches parsed matches (parsers.js) or FPL fixtures as matches (league.js `fixtureAsMatch`)
 * @param {{ now: Date, season?: string | null, host: string, siteUrl: string, name?: string }} opts
 *   `now` stamps the file (so output is repeatable); `siteUrl` is the site's address, for the match-centre links.
 * @returns {{ text: string, count: number, left: { undated: number, postponed: number, unknown: number, duplicate: number } }}
 */
export function buildIcs(matches, { now, season = null, host, siteUrl, name = "Premier League fixtures" }) {
  const left = { undated: 0, postponed: 0, unknown: 0, duplicate: 0 };
  const stamp = utc(now);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Premier League Hub//Fixtures//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(name)}`,
  ];
  const uids = new Set();
  let count = 0;
  const ordered = [...matches].sort((a, b) => (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0));
  for (const m of ordered) {
    const why = leftOut(m, now.getTime());
    if (why) {
      left[why] += 1;
      continue;
    }
    const uid = /** @type {string} */ (eventUid(m, season ?? seasonName(m.date), host));
    if (uids.has(uid)) {
      left.duplicate += 1;
      continue;
    }
    uids.add(uid);
    count += 1;
    const end = new Date(m.date.getTime() + ESTIMATED_MINUTES * 60e3);
    const home = m.home.name ?? m.home.short;
    const away = m.away.name ?? m.away.short;
    const description = [
      m.competition || "Premier League",
      m.gameweek != null ? `Gameweek ${m.gameweek} (Fantasy Premier League numbering)` : null,
      `The end time is an estimate (${ESTIMATED_MINUTES / 60} hours); the real length is not published.`,
      m.source === "fpl" ? "Kick-off from Fantasy Premier League's fixture list." : "Kick-off from ESPN's scoreboard.",
      "Kick-off times can change: download the calendar again after a fixture moves. Unofficial fan site.",
      m.id ? `Match centre: ${siteUrl}#/match/${m.id}` : null,
    ]
      .filter(Boolean)
      .join("\n");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${utc(m.date)}`,
      `DTEND:${utc(end)}`,
      `SUMMARY:${escapeText(`${home} v ${away}`)}`,
      "STATUS:CONFIRMED",
      ...(m.venue ? [`LOCATION:${escapeText(m.venue)}`] : []),
      `DESCRIPTION:${escapeText(description)}`,
      ...(m.id ? [`URL:${siteUrl}#/match/${m.id}`] : []),
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return { text: lines.map(foldLine).join(CRLF) + CRLF, count, left };
}
