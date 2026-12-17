// @ts-check
import { isDayKey } from "./fixtures.js";

/**
 * @typedef {{ name: "home", mode?: "mine" | "league" } | { name: "table" } |{ name: "clubs" } | { name: "status" } | { name: "matches", gw: number | null }
 *   | ({ name: "matches", gw: null } & DateRoute)
 *   | { name: "club", slug: string } | { name: "match", eventId: string }
 *   | { name: "player", playerId: string } | { name: "compare", a: string | null, b: string | null, mode?: CompareMode, season?: number | null }
 *   | { name: "stats", view: StatsView, season: number | null, clubs: string[], player: string | null,
 *       metric: string | null, per: boolean }
 *   | { name: "archive", season: number | null, view: ArchiveView, club: string | null, vs: string | null }
 *   | { name: "fpl" } & FplRoute
 *   | { name: "calendar" } & CalendarRoute
 *   | { name: "search", query: string, type?: SearchType } | { name: "not-found", path: string }} Route
 * @typedef {{ view: "date", date: string | null, weekend: boolean, show: DayShow, who: DayWho,
 *   club: string | null }} DateRoute `date` null means today, so the link keeps meaning "today".
 * @typedef {"all" | "live" | "upcoming" | "awaiting" | "completed" | "postponed"} DayShow
 * @typedef {"all" | "followed" | "pinned"} DayWho
 * @typedef {{ view: "month" | "agenda", month: string | null, date: string | null,
 *   span: import("./calendar.js").CalendarSpan, from: string | null, to: string | null, club: string | null,
 *   who: DayWho, side: import("./calendar.js").CalendarSide, show: DayShow, gw: number | null,
 *   weeks: import("./calendar.js").CalendarWeeks, gws: number | null }} CalendarRoute
 *   `month` and `date` null mean this month and today, so a link keeps meaning "now".
 * @typedef {"table" | "results" | "clubs" | "leaders"} ArchiveView
 * @typedef {"summary" | "attack" | "passing" | "defending" | "keeping"} CompareMode
 * @typedef {"teams" | "players" | "progression"} StatsView
 * @typedef {"clubs" | "players" | "fixtures" | "stories"} SearchType
 * @typedef {{ view: FplView, pos: string | null, club: string | null,
 *   max: number | null, sort: string | null, out: string | null, bank: number | null, paid: number | null,
 *   gws: number | null, doubtful: boolean, regular: boolean, a: string | null, b: string | null }} FplRoute
 * @typedef {"players" | "squad" | "planner" | "captain" | "chips" | "assistant" | "fixtures" | "insights"
 *   | "compare"} FplView
 * Prices (`max`, `bank`, `paid`) are in tenths of £1m, as FPL stores them.
 */

export const FPL_POSITIONS = ["GKP", "DEF", "MID", "FWD"];
export const FPL_GAMEWEEKS = [1, 3, 5];
/** @type {FplView[]} */
export const FPL_VIEWS = [
  "players",
  "squad",
  "planner",
  "captain",
  "chips",
  "assistant",
  "fixtures",
  "insights",
  "compare",
];

/** @type {CompareMode[]} */
export const COMPARE_MODES = ["summary", "attack", "passing", "defending", "keeping"];

/** @type {ArchiveView[]} */
export const ARCHIVE_VIEWS = ["table", "results", "clubs", "leaders"];

/** @type {SearchType[]} */
export const SEARCH_TYPES = ["clubs", "players", "fixtures", "stories"];

/** @type {DayShow[]} */
export const DAY_SHOWS = ["all", "live", "upcoming", "awaiting", "completed", "postponed"];
/** @type {DayWho[]} */
export const DAY_WHO = ["all", "followed", "pinned"];

/** @type {import("./calendar.js").CalendarSpan[]} */
export const CALENDAR_SPANS = ["week", "today", "weekend", "month", "range"];
/** @type {import("./calendar.js").CalendarSide[]} */
export const CALENDAR_SIDES = ["all", "home", "away"];
/** @type {import("./calendar.js").CalendarWeeks[]} */
export const CALENDAR_WEEKS = ["all", "double", "blank"];
/** A real month written "YYYY-MM". @param {unknown} s @returns {s is string} */
export const isMonthKey = (s) => typeof s === "string" && /^\d{4}-\d{2}$/.test(s) && isDayKey(`${s}-01`);

const SLUG = /^[a-z0-9-]+$/;
const YEAR = /^[0-9]{4}$/;
const DIGITS = /^[0-9]+$/;
const WORD = /^[A-Za-z0-9]{1,30}$/;

/** @param {URLSearchParams} q @returns {Route} */
function parseCalendar(q) {
  const day = (/** @type {string} */ k) => (isDayKey(q.get(k)) ? q.get(k) : null);
  const club = q.get("club") ?? "";
  const gw = Number(q.get("gw"));
  const gws = Number(q.get("gws"));
  return {
    name: "calendar",
    view: q.get("view") === "agenda" ? "agenda" : "month",
    month: isMonthKey(q.get("month")) ? q.get("month") : null,
    date: day("date"),
    span: CALENDAR_SPANS.find((s) => s === q.get("span")) ?? "week",
    from: day("from"),
    to: day("to"),
    club: SLUG.test(club) ? club : null,
    who: DAY_WHO.find((w) => w === q.get("who")) ?? "all",
    side: CALENDAR_SIDES.find((x) => x === q.get("side")) ?? "all",
    show: DAY_SHOWS.find((x) => x === q.get("show")) ?? "all",
    gw: Number.isInteger(gw) && gw >= 1 && gw <= 50 ? gw : null,
    weeks: CALENDAR_WEEKS.find((x) => x === q.get("weeks")) ?? "all",
    gws: FPL_GAMEWEEKS.includes(gws) ? gws : null,
  };
}

/**
 * Parse a location hash such as "#/club/<slug>" into a route.
 * Hash routing keeps every route refreshable on GitLab Pages.
 * @param {string} hash
 * @returns {Route}
 */
export function parseHash(hash) {
  const raw = hash.replace(/^#/, "");
  const [pathPart, queryPart = ""] = raw.split("?");
  const parts = pathPart.split("/").filter(Boolean).map(decodeURIComponent);

  if (parts.length === 0) {
    const mode = new URLSearchParams(queryPart).get("home");
    return mode === "mine" || mode === "league" ? { name: "home", mode } : { name: "home" };
  }
  if (parts.length === 1 && parts[0] === "table") return { name: "table" };
  if (parts.length === 1 && parts[0] === "clubs") return { name: "clubs" };
  if (parts.length === 1 && parts[0] === "status") return { name: "status" };
  if (parts.length === 1 && parts[0] === "matches") {
    // FPL gameweek numbers run 1–38 (a few more in unusual seasons); the page checks it against FPL's list.
    const q = new URLSearchParams(queryPart);
    if (q.get("view") === "date") {
      const date = q.get("date");
      const weekend = q.get("span") === "weekend";
      const club = q.get("club") ?? "";
      return {
        name: "matches",
        gw: null,
        view: "date",
        date: !weekend && isDayKey(date) ? date : null,
        weekend,
        show: DAY_SHOWS.find((s) => s === q.get("show")) ?? "all",
        who: DAY_WHO.find((w) => w === q.get("who")) ?? "all",
        club: SLUG.test(club) ? club : null,
      };
    }
    const gw = Number(q.get("gw"));
    return { name: "matches", gw: Number.isInteger(gw) && gw >= 1 && gw <= 50 ? gw : null };
  }
  if (parts.length === 1 && parts[0] === "calendar") return parseCalendar(new URLSearchParams(queryPart));
  if (parts[0] === "club" && parts.length === 2 && /^[a-z0-9-]+$/.test(parts[1])) {
    return { name: "club", slug: parts[1] };
  }
  if (parts[0] === "match" && parts.length === 2 && /^\d+$/.test(parts[1])) {
    return { name: "match", eventId: parts[1] };
  }
  if (parts[0] === "player" && parts.length === 2 && /^\d+$/.test(parts[1])) {
    return { name: "player", playerId: parts[1] };
  }
  if (parts[0] === "compare" && parts.length === 1) {
    const q = new URLSearchParams(queryPart);
    const id = (/** @type {string | null} */ v) => (v && /^\d+$/.test(v) ? v : null);
    const mode = /** @type {CompareMode} */ (COMPARE_MODES.find((m) => m === q.get("mode")) ?? "summary");
    const year = q.get("season");
    return {
      name: "compare",
      a: id(q.get("a")),
      b: id(q.get("b")),
      mode,
      season: year && YEAR.test(year) ? Number(year) : null,
    };
  }
  if (parts[0] === "archive" && parts.length === 1) {
    const q = new URLSearchParams(queryPart);
    const season = q.get("season") ?? "";
    const view = q.get("view");
    const id = (/** @type {string} */ k) => {
      const v = q.get(k) ?? "";
      return DIGITS.test(v) && v.length <= 8 ? v : null;
    };
    const club = id("club");
    return {
      name: "archive",
      season: YEAR.test(season) ? Number(season) : null,
      view: ARCHIVE_VIEWS.find((v) => v === view) ?? "table",
      club,
      // A rival only means something next to a club.
      vs: club ? id("vs") : null,
    };
  }
  if (parts[0] === "stats" && parts.length === 1) {
    const q = new URLSearchParams(queryPart);
    const view = q.get("view");
    const season = q.get("season") ?? "";
    const clubs = (q.get("club") ?? "")
      .split(",")
      .filter((c) => SLUG.test(c))
      .slice(0, 4);
    const player = q.get("player") ?? "";
    const metric = q.get("metric") ?? "";
    return {
      name: "stats",
      view: view === "players" || view === "progression" ? view : "teams",
      season: YEAR.test(season) ? Number(season) : null,
      clubs: [...new Set(clubs)],
      player: DIGITS.test(player) ? player : null,
      metric: WORD.test(metric) ? metric : null,
      per: q.get("per") === "1",
    };
  }
  if (parts[0] === "fpl" && parts.length === 1) {
    const q = new URLSearchParams(queryPart);
    const view = q.get("view");
    const id = (/** @type {string} */ k) => {
      const v = q.get(k) ?? "";
      return DIGITS.test(v) && v.length <= 6 ? v : null;
    };
    /** A price in tenths, within 0–£200.0m. @param {string} k */
    const price = (k) => {
      const v = id(k);
      return v != null && Number(v) <= 2000 ? Number(v) : null;
    };
    const pos = q.get("pos") ?? "";
    const club = q.get("club") ?? "";
    const sort = q.get("sort") ?? "";
    const gws = Number(q.get("gws"));
    return {
      name: "fpl",
      view: FPL_VIEWS.find((v) => v === view) ?? "players",
      pos: FPL_POSITIONS.includes(pos) ? pos : null,
      club: SLUG.test(club) ? club : null,
      max: price("max"),
      sort: WORD.test(sort) ? sort : null,
      out: id("out"),
      bank: price("bank"),
      paid: price("paid"),
      gws: FPL_GAMEWEEKS.includes(gws) ? gws : null,
      doubtful: q.get("doubtful") === "1",
      regular: q.get("regular") === "1",
      a: id("a"),
      b: id("b"),
    };
  }
  if (parts[0] === "search" && parts.length === 1) {
    const q = new URLSearchParams(queryPart);
    const type = SEARCH_TYPES.find((t) => t === q.get("type"));
    const query = q.get("q") ?? "";
    return type ? { name: "search", query, type } : { name: "search", query };
  }
  return { name: "not-found", path: pathPart };
}

/**
 * Which page a route shows, ignoring its filters: changing a filter (or typing an amount) changes the address
 * but not the page, so focus and scroll stay where the user is. A new view, club, match or player is a new page.
 * @param {Route} route
 * @returns {string}
 */
export function pageKey(route) {
  switch (route.name) {
    case "club":
      return `club/${route.slug}`;
    case "match":
      return `match/${route.eventId}`;
    case "player":
      return `player/${route.playerId}`;
    case "stats":
    case "fpl":
      return `${route.name}/${route.view}`;
    case "search":
      return `search/${route.query}`;
    case "not-found":
      return `not-found/${route.path}`;
    default:
      return route.name;
  }
}

/**
 * Build a hash for a route.
 * @param {Route} route
 * @returns {string}
 */
export function toHash(route) {
  switch (route.name) {
    case "home":
      return route.mode ? `#/?home=${route.mode}` : "#/";
    case "table":
      return "#/table";
    case "clubs":
      return "#/clubs";
    case "status":
      return "#/status";
    case "matches":
      if ("view" in route) {
        const q = new URLSearchParams({ view: "date" });
        if (route.weekend) q.set("span", "weekend");
        else if (route.date) q.set("date", route.date);
        if (route.show !== "all") q.set("show", route.show);
        if (route.who !== "all") q.set("who", route.who);
        if (route.club) q.set("club", route.club);
        return `#/matches?${q}`;
      }
      return route.gw ? `#/matches?gw=${route.gw}` : "#/matches";
    case "club":
      return `#/club/${encodeURIComponent(route.slug)}`;
    case "match":
      return `#/match/${encodeURIComponent(route.eventId)}`;
    case "player":
      return `#/player/${encodeURIComponent(route.playerId)}`;
    case "compare": {
      const q = new URLSearchParams();
      if (route.a) q.set("a", route.a);
      if (route.b) q.set("b", route.b);
      if (route.mode && route.mode !== "summary") q.set("mode", route.mode);
      if (route.season) q.set("season", String(route.season));
      return q.size ? `#/compare?${q}` : "#/compare";
    }
    case "archive": {
      const q = new URLSearchParams();
      if (route.season) q.set("season", String(route.season));
      if (route.view && route.view !== "table") q.set("view", route.view);
      if (route.club) q.set("club", route.club);
      if (route.club && route.vs) q.set("vs", route.vs);
      return q.size ? `#/archive?${q}` : "#/archive";
    }
    case "stats": {
      const q = new URLSearchParams();
      if (route.view && route.view !== "teams") q.set("view", route.view);
      if (route.season) q.set("season", String(route.season));
      if (route.clubs?.length) q.set("club", route.clubs.join(","));
      if (route.player) q.set("player", route.player);
      if (route.metric) q.set("metric", route.metric);
      if (route.per) q.set("per", "1");
      // Commas between club slugs stay readable in a shared link; they need no escaping in a hash.
      return q.size ? `#/stats?${String(q).replace(/%2C/g, ",")}` : "#/stats";
    }
    case "fpl": {
      const q = new URLSearchParams();
      if (route.view && route.view !== "players") q.set("view", route.view);
      for (const k of /** @type {const} */ (["pos", "club", "max", "sort", "out", "bank", "paid", "gws", "a", "b"])) {
        const v = route[k];
        if (v != null && v !== "") q.set(k, String(v));
      }
      if (route.doubtful) q.set("doubtful", "1");
      if (route.regular) q.set("regular", "1");
      return q.size ? `#/fpl?${q}` : "#/fpl";
    }
    case "calendar": {
      const q = new URLSearchParams();
      if (route.view === "agenda") q.set("view", "agenda");
      if (route.month) q.set("month", route.month);
      if (route.date) q.set("date", route.date);
      if (route.view === "agenda" && route.span !== "week") q.set("span", route.span);
      if (route.view === "agenda" && route.span === "range") {
        if (route.from) q.set("from", route.from);
        if (route.to) q.set("to", route.to);
      }
      for (const k of /** @type {const} */ (["club", "gw", "gws"])) if (route[k] != null) q.set(k, String(route[k]));
      for (const k of /** @type {const} */ (["who", "side", "show", "weeks"]))
        if (route[k] !== "all") q.set(k, route[k]);
      return q.size ? `#/calendar?${q}` : "#/calendar";
    }
    case "search": {
      const q = [route.query && `q=${encodeURIComponent(route.query)}`, route.type && `type=${route.type}`].filter(
        Boolean,
      );
      return q.length ? `#/search?${q.join("&")}` : "#/search";
    }
    default:
      return "#/";
  }
}
