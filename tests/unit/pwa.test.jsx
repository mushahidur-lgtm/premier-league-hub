import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OfflineSettings from "../../src/components/OfflineSettings.jsx";
import { Section } from "../../src/components/ui.jsx";
import { CACHE_KEY, clearMemo, resetSourceState, unliveData, useSource, writeCache } from "../../src/lib/data.js";
import { classifyMatch } from "../../src/lib/matchday.js";
import { connection, noteNetwork, resetConnection } from "../../src/lib/online.js";
import { parseSchedules } from "../../src/lib/parsers.js";
import {
  applyUpdate,
  clearSavedCopies,
  describeSavedCopies,
  registerServiceWorker,
  resetPwa,
  usePwa,
} from "../../src/lib/pwa.js";
import { espnEvent } from "./helpers.js";

/** Every preference the site keeps, by its real key (plus ones this phase must not know about). */
const PREFERENCES = [
  "plh-my-club-v1",
  "plh-follows-v1",
  "plh-notify-v1",
  "plh-notified-v1",
  "plh-fpl-squad-v1",
  "plh-fpl-scenarios-v1",
  "plh-fpl-chips-v1",
  "plh-fpl-snapshots-v1",
  "plh-theme",
  "plh-pinned-matches-v1",
  "plh-alerts-on",
];

class FakeCaches {
  store = new Map();
  async keys() {
    return [...this.store.keys()];
  }
  async open(n) {
    if (!this.store.has(n)) this.store.set(n, { keys: async () => [1, 2, 3] });
    return this.store.get(n);
  }
  async delete(n) {
    return this.store.delete(n);
  }
}

function fakeServiceWorker({ waiting = null } = {}) {
  const reg = {
    waiting,
    installing: null,
    addEventListener: vi.fn(),
    unregister: vi.fn(async () => true),
    update: vi.fn(async () => {}),
  };
  const sw = {
    controller: {},
    register: vi.fn(async () => reg),
    getRegistration: vi.fn(async () => reg),
    addEventListener: vi.fn(),
  };
  Object.defineProperty(navigator, "serviceWorker", { value: sw, configurable: true });
  return { sw, reg };
}

beforeEach(() => {
  resetPwa();
  resetConnection();
  clearMemo();
  resetSourceState();
});
afterEach(() => {
  delete navigator.serviceWorker;
  vi.unstubAllGlobals();
});

describe("clearing saved copies", () => {
  it("removes our caches and last-good data, and keeps every preference and every other site's cache", async () => {
    const caches = new FakeCaches();
    for (const n of ["plh-shell-b1", "plh-assets-v1", "other-app-cache", "workbox-precache"]) await caches.open(n);
    vi.stubGlobal("caches", caches);
    for (const k of PREFERENCES) localStorage.setItem(k, `{"mine":"${k}"}`);
    localStorage.setItem(CACHE_KEY, "{}");
    localStorage.setItem("plh-cache-v3", "{}");
    localStorage.setItem("plh-cache-v12", "{}");
    localStorage.setItem("other-project-key", "keep");
    fakeServiceWorker();

    expect(await describeSavedCopies()).toEqual({ files: 6, copies: 3 });
    expect(await clearSavedCopies()).toEqual({ files: 6, copies: 3 });

    expect(await caches.keys()).toEqual(["other-app-cache", "workbox-precache"]);
    for (const k of PREFERENCES) expect(localStorage.getItem(k)).toBe(`{"mine":"${k}"}`);
    expect(localStorage.getItem("other-project-key")).toBe("keep");
    expect([CACHE_KEY, "plh-cache-v3", "plh-cache-v12"].map((k) => localStorage.getItem(k))).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("asks the running worker to save the shell again", async () => {
    vi.stubGlobal("caches", new FakeCaches());
    const { reg } = fakeServiceWorker();
    reg.active = { postMessage: vi.fn() };
    await clearSavedCopies();
    expect(reg.active.postMessage).toHaveBeenCalledWith({ type: "RESAVE" });
    expect(reg.unregister).not.toHaveBeenCalled();
  });

  it("works with no Cache Storage and no service worker at all", async () => {
    vi.stubGlobal("caches", undefined);
    localStorage.setItem(CACHE_KEY, "{}");
    localStorage.setItem("plh-theme", "dark");
    expect(await clearSavedCopies()).toEqual({ files: 0, copies: 1 });
    expect(localStorage.getItem("plh-theme")).toBe("dark");
  });

  it("keeps going when Cache Storage throws", async () => {
    vi.stubGlobal("caches", {
      keys: async () => {
        throw new Error("denied");
      },
    });
    localStorage.setItem(CACHE_KEY, "{}");
    expect(await clearSavedCopies()).toEqual({ files: 0, copies: 1 });
    expect(localStorage.getItem(CACHE_KEY)).toBeNull();
  });
});

describe("the service worker in the page", () => {
  it("does nothing where there is no support: the site stays a normal website", async () => {
    expect("serviceWorker" in navigator).toBe(false);
    expect(await registerServiceWorker()).toBeNull();
    expect(applyUpdate()).toBe(false);
  });

  it("registers at the site's base with the base as scope, never using the browser's copy of sw.js", async () => {
    const { sw, reg } = fakeServiceWorker();
    expect(await registerServiceWorker()).toBe(reg);
    expect(sw.register).toHaveBeenCalledWith(`${import.meta.env.BASE_URL}sw.js`, {
      scope: import.meta.env.BASE_URL,
      updateViaCache: "none",
    });
  });

  it("copes with a browser that resolves registration with nothing (workers blocked)", async () => {
    const { sw } = fakeServiceWorker();
    sw.register.mockResolvedValue(undefined);
    expect(await registerServiceWorker()).toBeNull();
  });

  it("copes with a refused registration", async () => {
    const { sw } = fakeServiceWorker();
    sw.register.mockRejectedValue(new Error("SecurityError"));
    expect(await registerServiceWorker()).toBeNull();
  });

  /** A waiting worker that answers the page's "which build are you?" like sw.js does. */
  const waitingFor = (build) => ({
    postMessage: vi.fn((message, ports) => message.type === "VERSION" && ports?.[0].postMessage({ build })),
  });
  const skips = (w) => w.postMessage.mock.calls.filter(([m]) => m.type === "SKIP_WAITING");

  it("announces a new version only for a waiting build that is not this page's, and swaps nothing until told", async () => {
    const waiting = waitingFor("next");
    fakeServiceWorker({ waiting });
    const { result } = renderHook(() => usePwa());
    await act(async () => void (await registerServiceWorker({ build: "current" })));
    await waitFor(() => expect(result.current.updateWaiting).toBe(true));
    expect(skips(waiting)).toHaveLength(0);
    expect(applyUpdate()).toBe(true);
    expect(skips(waiting)).toHaveLength(1);
  });

  it("takes over quietly, with no banner, when the waiting worker is this page's own build", async () => {
    // Pages load network first: the first visit after a deploy already runs the new build while the old worker
    // still controls it, and the new worker waits behind it. That is not "a new version is available".
    const waiting = waitingFor("current");
    fakeServiceWorker({ waiting });
    const { result } = renderHook(() => usePwa());
    await act(async () => void (await registerServiceWorker({ build: "current" })));
    await waitFor(() => expect(skips(waiting)).toHaveLength(1));
    expect(result.current.updateWaiting).toBe(false);
  });

  it("announces a waiting worker that does not answer (better a banner than a missed update)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fakeServiceWorker({ waiting: { postMessage: vi.fn() } });
    const { result } = renderHook(() => usePwa());
    await act(async () => void (await registerServiceWorker({ build: "current" })));
    await act(async () => void (await vi.advanceTimersByTimeAsync(2000)));
    expect(result.current.updateWaiting).toBe(true);
  });
});

describe("connection", () => {
  it("is unreachable after two failed requests in a row, and recovers on any answer", () => {
    expect(connection()).toBe("online");
    noteNetwork(false);
    expect(connection()).toBe("online");
    noteNetwork(false);
    expect(connection()).toBe("unreachable");
    noteNetwork(true);
    expect(connection()).toBe("online");
  });
  it("is offline when the browser says so", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    expect(connection()).toBe("offline");
  });
});

describe("a saved score is never live", () => {
  const live = () =>
    parseSchedules([{ events: [espnEvent({ id: "9", state: "in", statusName: "STATUS_FIRST_HALF" })] }], null);

  it("turns every in-play state into not-in-play, keeping scores and dates", () => {
    const saved = live();
    expect(saved.fixtures[0].state).toBe("in");
    expect(classifyMatch(saved.fixtures[0])).toBe("live");
    const out = unliveData(saved);
    expect(out.fixtures[0].state).toBe("pre");
    expect(classifyMatch(out.fixtures[0], saved.fixtures[0].date.getTime() + 60e3)).not.toBe("live");
    expect(out.fixtures[0].home.score).toBe(saved.fixtures[0].home.score);
    expect(out.fixtures[0].date).toBe(saved.fixtures[0].date);
    expect(saved.fixtures[0].state).toBe("in"); // the original is untouched
  });

  function Probe() {
    const state = useSource("scoreboard");
    const m = state.data?.fixtures?.[0];
    return (
      <Section id="s" title="Scores" state={state}>
        {() => <p>state {m?.state}</p>}
      </Section>
    );
  }

  it("shows a saved copy of a live match as not live, with when it was saved, while a refresh is failing", async () => {
    writeCache("scoreboard", live(), new Date(Date.now() - 3600e3));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    render(<Probe />);
    expect(screen.getByText("state pre")).toBeTruthy();
    await screen.findByText(/showing the saved copy from/);
    expect(screen.getByText("state pre")).toBeTruthy();
    expect(screen.queryByText("state in")).toBeNull();
  });

  it("says offline, with the saved time, when the device is offline", async () => {
    writeCache("scoreboard", live(), new Date(Date.now() - 3600e3));
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    vi.stubGlobal("fetch", vi.fn());
    render(<Probe />);
    expect(await screen.findByText(/Offline: showing a saved copy from .*Nothing here is live\./)).toBeTruthy();
    expect(screen.getByText("state pre")).toBeTruthy();
    expect(screen.getByText(/· saved copy/)).toBeTruthy();
  });

  it("shows the in-play state again once fresh data arrives", async () => {
    const body = { events: [espnEvent({ id: "9", state: "in", statusName: "STATUS_FIRST_HALF" })] };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(body))),
    );
    render(<Probe />);
    expect(await screen.findByText("state in")).toBeTruthy();
  });
});

describe("offline settings", () => {
  const setup = async ({ online = true } = {}) => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(online);
    const caches = new FakeCaches();
    await caches.open("plh-shell-b1");
    vi.stubGlobal("caches", caches);
    localStorage.setItem("plh-theme", "dark");
    localStorage.setItem(CACHE_KEY, "{}");
    fakeServiceWorker();
    render(<OfflineSettings />);
    return caches;
  };

  it("explains what is cleared and what is kept, and clears only the saved copies", async () => {
    const caches = await setup();
    expect(screen.getByText(/Fantasy squads, scenarios, chips and snapshots stay/)).toBeTruthy();
    await waitFor(() => expect(screen.getByText(/3 site files and 1 set of last known data/)).toBeTruthy());
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Clear saved copies" })));
    expect(
      await screen.findByText(/Cleared 3 saved files and 1 saved data copy\. Your choices were kept\./),
    ).toBeTruthy();
    expect(await caches.keys()).toEqual([]);
    expect(localStorage.getItem("plh-theme")).toBe("dark");
  });

  it("will not clear while offline (the site could not save itself again) and says why", async () => {
    await setup({ online: false });
    expect(screen.getByRole("button", { name: "Clear saved copies" }).disabled).toBe(true);
    expect(screen.getByText(/Available when you are online/)).toBeTruthy();
    expect(screen.getByText("This device is offline.")).toBeTruthy();
  });

  it("tells a browser without service workers that the site is an ordinary website there", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    render(<OfflineSettings />);
    expect(screen.getByText(/can’t keep the site for offline use/)).toBeTruthy();
    expect(screen.getByText(/Your browser has not offered to install the site/)).toBeTruthy();
  });
});
