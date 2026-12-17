// @ts-check
/** Per-route document titles. */
import { SITE_NAME } from "../config/site.js";

/**
 * @param {import("./route.js").Route} route
 * @param {{ clubName?: string | null, matchName?: string | null, playerName?: string | null,
 *   compareNames?: string[], homeMode?: "mine" | "league" | null }} [ctx]
 */
export function titleFor(route, ctx = {}) {
  switch (route.name) {
    case "home":
      return (route.mode ?? ctx.homeMode) === "mine"
        ? `My Football · ${SITE_NAME}`
        : `${SITE_NAME}: table, fixtures and news`;
    case "table":
      return `Premier League table · ${SITE_NAME}`;
    case "clubs":
      return `Clubs · ${SITE_NAME}`;
    case "status":
      return `Data status · ${SITE_NAME}`;
    case "matches":
      if ("view" in route) {
        const day = route.weekend ? "this weekend" : (route.date ?? "today");
        return `Matches ${route.date && !route.weekend ? "on " : ""}${day} · ${SITE_NAME}`;
      }
      return route.gw ? `Gameweek ${route.gw} matches · ${SITE_NAME}` : `Matches · ${SITE_NAME}`;
    case "club":
      return ctx.clubName ? `${ctx.clubName} · ${SITE_NAME}` : `Club not found · ${SITE_NAME}`;
    case "match":
      return `${ctx.matchName || "Match centre"} · ${SITE_NAME}`;
    case "player":
      return `${ctx.playerName || "Player"} · ${SITE_NAME}`;
    case "compare":
      return ctx.compareNames?.length === 2
        ? `${ctx.compareNames[0]} v ${ctx.compareNames[1]} · Compare players · ${SITE_NAME}`
        : `Compare players · ${SITE_NAME}`;
    case "archive":
      return route.season
        ? `${route.season}-${String((route.season + 1) % 100).padStart(2, "0")} season · Archive · ${SITE_NAME}`
        : `Archive: past seasons · ${SITE_NAME}`;
    case "stats":
      return `Statistics · ${SITE_NAME}`;
    case "fpl":
      return route.view === "assistant"
        ? `Transfer assistant · Fantasy Premier League · ${SITE_NAME}`
        : route.view === "squad"
          ? `My squad planner · Fantasy Premier League · ${SITE_NAME}`
          : route.view === "fixtures"
            ? `Fixture difficulty · Fantasy Premier League · ${SITE_NAME}`
            : route.view === "planner"
              ? `Transfer planner · Fantasy Premier League · ${SITE_NAME}`
              : route.view === "captain"
                ? `Captaincy · Fantasy Premier League · ${SITE_NAME}`
                : route.view === "chips"
                  ? `Chip planner · Fantasy Premier League · ${SITE_NAME}`
                  : route.view === "insights"
                    ? `Player insights · Fantasy Premier League · ${SITE_NAME}`
                    : route.view === "compare"
                      ? `Compare FPL players · ${SITE_NAME}`
                      : `Fantasy Premier League · ${SITE_NAME}`;
    case "calendar":
      return `Fixture calendar · ${SITE_NAME}`;
    case "search":
      return route.query ? `Search: ${route.query} · ${SITE_NAME}` : `Search · ${SITE_NAME}`;
    default:
      return `Page not found · ${SITE_NAME}`;
  }
}
