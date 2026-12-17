import { Suspense, useEffect, useRef, useState } from "react";
import { Monitor, Moon, RefreshCw, Search, Star, Sun, WifiOff } from "lucide-react";
import { CLUBS, clubBySlug } from "./config/clubs.js";
import { SITE_NAME } from "./config/site.js";
import { accentVars } from "./lib/accent.js";
import { refreshAll, useAutoRefresh } from "./lib/data.js";
import { lazyRetry } from "./lib/lazy.js";
import { pageKey, parseHash, toHash } from "./lib/route.js";
import { useMyClub } from "./lib/storage.js";
import { useFollows } from "./lib/follows.js";
import { useTheme } from "./lib/theme.js";
import { useAlertPrefs } from "./lib/notify-prefs.js";
import { useNewVersion } from "./lib/version.js";
import { resetConnection, useConnection } from "./lib/online.js";
import { applyUpdate, usePwa } from "./lib/pwa.js";
import { clearSearchFocus, requestSearchFocus, searchFocusPending } from "./lib/intent.js";
import { titleFor } from "./lib/titles.js";
import { Board, ErrorBoundary, Skeleton } from "./components/ui.jsx";
import Home from "./components/Home.jsx";

// Loaded only for visitors who have turned alerts on.
const Alerts = lazyRetry(() => import("./components/Alerts.jsx"));
const ClubPage = lazyRetry(() => import("./components/ClubPage.jsx"));
const MatchPage = lazyRetry(() => import("./components/MatchPage.jsx"));
const SearchPage = lazyRetry(() => import("./components/SearchPage.jsx"));
const PlayerPage = lazyRetry(() => import("./components/PlayerPage.jsx"));
const ComparePage = lazyRetry(() => import("./components/ComparePage.jsx"));
const StatsPage = lazyRetry(() => import("./components/StatsPage.jsx"));
const ArchivePage = lazyRetry(() => import("./components/ArchivePage.jsx"));
const CalendarPage = lazyRetry(() => import("./components/CalendarPage.jsx"));
const FplPage = lazyRetry(() => import("./components/FplPage.jsx"));
const MatchdayPage = lazyRetry(() => import("./components/MatchdayPage.jsx"));
const StatusPage = lazyRetry(() => import("./components/StatusPage.jsx"));
const TablePage = lazyRetry(() => import("./components/LeaguePages.jsx").then((m) => ({ default: m.TablePage })));
const ClubsPage = lazyRetry(() => import("./components/LeaguePages.jsx").then((m) => ({ default: m.ClubsPage })));

function useRoute() {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onHash = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return route;
}

/** The viewer's club. On a phone it is a star button with the native list behind it. */
function ClubPicker() {
  const { slug, setSlug } = useMyClub();
  return (
    <label className="relative flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md text-sm outline-accent max-md:has-[:focus-visible]:outline-3 max-md:has-[:focus-visible]:outline-solid">
      <span className="sr-only md:not-sr-only md:text-muted">My club</span>
      <Star aria-hidden="true" className={`size-5 md:hidden ${slug ? "fill-current text-accent" : ""}`} />
      <select
        value={slug ?? ""}
        onChange={(e) => setSlug(e.target.value || null)}
        className="absolute inset-0 w-full cursor-pointer rounded-md border border-line bg-surface text-ink opacity-0 md:static md:min-h-11 md:w-auto md:max-w-40 md:px-2 md:font-semibold md:opacity-100"
      >
        <option value="">Pick your club</option>
        {CLUBS.map((c) => (
          <option key={c.slug} value={c.slug}>
            {c.shortName}
          </option>
        ))}
      </select>
    </label>
  );
}

const THEME_ICON = { system: Monitor, light: Sun, dark: Moon };
const THEME_WORD = { system: "Theme: same as device", light: "Theme: light", dark: "Theme: dark" };
const iconButton = "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md hover:bg-field";

/** Cycles System → Light → Dark. The label says the current choice; the title says what a press does. */
function ThemeButton() {
  const { pref, setPref } = useTheme();
  const Icon = THEME_ICON[pref];
  const next = pref === "system" ? "light" : pref === "light" ? "dark" : "system";
  return (
    <button
      type="button"
      onClick={() => setPref(next)}
      title={`Switch to ${next === "system" ? "the device's theme" : `${next} theme`}`}
      className={iconButton}
    >
      <Icon aria-hidden="true" className="size-5" />
      <span className="sr-only">{THEME_WORD[pref]}</span>
    </button>
  );
}

/** The main sections. `on(route)` is "page" for a section's own page and true for a page inside it. */
const NAV = [
  { label: "Home", href: "#/", on: (r) => r.name === "home" && "page" },
  { label: "Matches", href: "#/matches", on: (r) => (r.name === "matches" ? "page" : r.name === "match") },
  { label: "Calendar", href: "#/calendar", on: (r) => r.name === "calendar" && "page" },
  { label: "Table", href: "#/table", on: (r) => (r.name === "table" ? "page" : r.name === "archive") },
  { label: "Clubs", href: "#/clubs", on: (r) => (r.name === "clubs" ? "page" : r.name === "club") },
  {
    label: "Players",
    href: "#/stats?view=players",
    on: (r) => (r.name === "stats" && r.view === "players" ? "page" : r.name === "player" || r.name === "compare"),
  },
  { label: "Statistics", href: "#/stats", on: (r) => r.name === "stats" && r.view !== "players" && "page" },
  { label: "Fantasy", href: "#/fpl", on: (r) => r.name === "fpl" && "page" },
];

/** One strip of section links; it scrolls sideways on a phone and keeps the current section in view. */
function MainNav({ route }) {
  const list = useRef(/** @type {HTMLUListElement | null} */ (null));
  useEffect(() => {
    const ul = list.current;
    const a = ul?.querySelector("[aria-current]");
    if (!ul || !(a instanceof HTMLElement)) return;
    const box = a.getBoundingClientRect();
    const view = ul.getBoundingClientRect();
    if (box.left < view.left || box.right > view.right)
      ul.scrollLeft += box.left - view.left - (view.width - box.width) / 2;
  }, [route]);
  return (
    <nav aria-label="Main" className="border-t border-line">
      <ul ref={list} className="mx-auto flex max-w-6xl overflow-x-auto px-1 sm:px-2">
        {NAV.map(({ label, href, on }) => {
          const state = on(route);
          const current = state === "page" ? "page" : state ? "true" : undefined;
          return (
            <li key={label} className="shrink-0">
              <a
                href={href}
                aria-current={current}
                className={`inline-flex min-h-11 min-w-11 items-center justify-center border-b-3 px-3 font-semibold hover:bg-field ${
                  current ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"
                }`}
              >
                {label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * "/" from anywhere opens search with the cursor in the box (as on many sites). Ignored while typing in a
 * field or with a modifier held, so it never takes a character away from the reader.
 */
function useSearchShortcut() {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      const box = document.getElementById("q");
      if (box) box.focus();
      else {
        requestSearchFocus();
        window.location.hash = toHash({ name: "search", query: "" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

function Header({ route }) {
  const [spinning, setSpinning] = useState(false);
  return (
    <Board as="header" className="border-b border-line">
      <div className="mx-auto flex max-w-6xl items-center px-3 py-1.5 sm:gap-2 sm:px-4">
        <a href="#/" className="mr-auto flex min-h-11 min-w-0 items-center gap-2">
          <span aria-hidden="true" className="kit-stripe inline-block h-6 w-2 shrink-0 rounded-sm" />
          <span className="font-display text-lg leading-none font-bold whitespace-nowrap sm:text-2xl">{SITE_NAME}</span>
        </a>
        <a
          href={toHash({ name: "search", query: "" })}
          title="Search (press /)"
          aria-current={route.name === "search" ? "page" : undefined}
          className={`${iconButton} border-b-3 sm:px-2 ${route.name === "search" ? "border-accent" : "border-transparent"}`}
        >
          <Search aria-hidden="true" className="size-5" />
          <span className="sr-only sm:not-sr-only sm:font-semibold">Search</span>
        </a>
        <ClubPicker />
        <ThemeButton />
        <button
          type="button"
          onClick={() => {
            setSpinning(true);
            refreshAll();
            setTimeout(() => setSpinning(false), 800);
          }}
          className={iconButton}
        >
          <RefreshCw aria-hidden="true" className={`size-5 ${spinning ? "animate-spin" : ""}`} />
          <span className="sr-only">Refresh data</span>
        </button>
      </div>
      <MainNav route={route} />
    </Board>
  );
}

/**
 * A newer build is live than the one in this tab (see lib/version.js), or the service worker has one ready. The
 * button switches to it; nothing is replaced until it is pressed, so a match page is never reloaded unasked.
 */
function NewVersion() {
  const newer = useNewVersion();
  const { updateWaiting } = usePwa();
  if (!newer && !updateWaiting) return null;
  return (
    <div role="status" className="border-b border-line bg-accent-soft">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
        <p className="font-semibold">A new version of this site is available.</p>
        <button
          type="button"
          onClick={() => applyUpdate() || window.location.reload()}
          className="inline-flex min-h-11 items-center rounded-md bg-accent px-3 font-semibold text-accent-ink"
        >
          Reload
        </button>
      </div>
    </div>
  );
}

/**
 * Shown while the device is offline or our own requests are failing: what is on the page is a saved copy. Coming back
 * online refreshes every source once (the same refresh as the button); alerts keep their own record of what has been
 * told, so nothing is announced twice.
 */
function OfflineBar() {
  const connection = useConnection();
  useEffect(() => {
    const onOnline = () => {
      resetConnection();
      refreshAll();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);
  if (connection === "online") return null;
  return (
    <div role="status" className="border-b border-line bg-field">
      <p className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-1.5 text-sm font-semibold">
        <WifiOff aria-hidden="true" className="size-4 shrink-0" />
        {connection === "offline"
          ? "You’re offline. Pages show saved copies, marked with when they were saved. Scores are not live."
          : "Can’t reach the data providers. Pages show saved copies. Scores are not live."}
      </p>
    </div>
  );
}

function NotFound({ path }) {
  return (
    <div>
      <h1 className="page-title">Page not found</h1>
      <p className="mt-2 text-muted">
        There’s nothing at <code>{path || "this address"}</code>. Try the{" "}
        <a href="#/" className="font-semibold text-accent underline">
          league home
        </a>{" "}
        or{" "}
        <a href="#/search" className="font-semibold text-accent underline">
          search
        </a>
        .
      </p>
    </div>
  );
}

function Page({ route, myClub }) {
  switch (route.name) {
    case "home":
      return <Home myClub={myClub} mode={route.mode} />;
    case "matches":
      return <MatchdayPage route={route} />;
    case "table":
      return <TablePage myClub={myClub} />;
    case "clubs":
      return <ClubsPage myClub={myClub} />;
    case "club": {
      const club = clubBySlug(route.slug);
      return club ? <ClubPage club={club} /> : <NotFound path={`/club/${route.slug}`} />;
    }
    case "match":
      return <MatchPage eventId={route.eventId} />;
    case "player":
      return <PlayerPage playerId={route.playerId} />;
    case "compare":
      return <ComparePage a={route.a} b={route.b} mode={route.mode} season={route.season} />;
    case "stats":
      return <StatsPage route={route} myClub={myClub} />;
    case "archive":
      return <ArchivePage route={route} />;
    case "fpl":
      return <FplPage route={route} />;
    case "calendar":
      return <CalendarPage route={route} />;
    case "status":
      return <StatusPage />;
    case "search":
      return <SearchPage query={route.query} type={route.type} />;
    default:
      return <NotFound path={route.path} />;
  }
}

/**
 * Where a page's own celebrations already announce goals and full time, so alerts need not say them again: the
 * match on the match centre, and the matches pages showing what is on now.
 * @returns {boolean | string} true for every match, or one event id
 */
function celebrated(route) {
  if (route.name === "match") return route.eventId;
  if (route.name !== "matches") return false;
  return "view" in route ? !route.date && !route.weekend : !route.gw;
}

export default function App() {
  const route = useRoute();
  const { slug } = useMyClub();
  const { homeMode } = useFollows();
  const myClub = slug ? clubBySlug(slug) : null;
  useAutoRefresh();
  useSearchShortcut();
  const alertsOn = useAlertPrefs().on;

  // A club page takes that club's colours; everywhere else uses the viewer's club (or the site default).
  const pageClub = route.name === "club" ? clubBySlug(route.slug) : null;
  const vars = accentVars(pageClub ?? myClub);

  // Per-route title (the match page refines its own once the teams are known), and focus to the
  // new page's main region so keyboard and screen reader users start at the top of the content.
  const main = useRef(null);
  const first = useRef(true);
  const routeKey = window.location.hash;
  useEffect(() => {
    // Match, player and compare pages own their titles (they know the names only once data arrives).
    if (!["match", "player", "compare"].includes(route.name))
      document.title = titleFor(route, { clubName: pageClub?.name, homeMode });
  }, [routeKey, homeMode]); // eslint-disable-line react-hooks/exhaustive-deps
  // Only a new page moves focus: a filter or a typed amount changes the address too, and must keep its place.
  const page = pageKey(route);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    // The "/" shortcut asked for the search box: focus it if it's there, else the search page will on mount.
    if (searchFocusPending()) {
      const box = document.getElementById("q");
      if (box) {
        box.focus();
        clearSearchFocus();
      }
      return;
    }
    main.current?.focus();
  }, [page]);

  return (
    <div style={vars} className="accent-scope flex min-h-screen flex-col bg-chalk text-ink">
      <a
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          main.current?.focus();
        }}
        className="sr-only z-50 rounded-md bg-accent px-4 py-3 font-semibold text-accent-ink focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <Header route={route} />
      <NewVersion />
      <OfflineBar />
      <main id="main" ref={main} tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 outline-none">
        <ErrorBoundary resetKey={routeKey}>
          <Suspense fallback={<Skeleton label="Loading page…" heading lines={6} />}>
            <Page route={route} myClub={myClub} />
          </Suspense>
        </ErrorBoundary>
      </main>
      {alertsOn && (
        <ErrorBoundary resetKey={routeKey}>
          <Suspense fallback={null}>
            <Alerts quiet={celebrated(route)} />
          </Suspense>
        </ErrorBoundary>
      )}
      <footer className="border-t border-line bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-6 text-sm text-muted">
          <p>
            Unofficial fan site, not affiliated with the Premier League or any club. Fixtures, table, squads and match
            data from ESPN; Fantasy prices, gameweek numbers and fixture difficulty from Fantasy Premier League. News
            headlines link to the original outlets (BBC Sport, The Guardian, Sky Sports). Times are shown in your
            timezone.
          </p>
          <a
            href={toHash({ name: "status" })}
            aria-current={route.name === "status" ? "page" : undefined}
            className="mt-2 inline-flex min-h-11 items-center font-semibold text-accent underline"
          >
            Data status
          </a>
        </div>
      </footer>
    </div>
  );
}
