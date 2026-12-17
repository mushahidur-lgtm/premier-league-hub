// @vitest-environment node
// Runs the real service worker file (src/sw/sw.js filled in by the build helper) against a fake worker scope, a fake
// Cache Storage and a fake network, so install, update, offline and cleanup are tested without a browser.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { buildServiceWorker, shellFiles, STATIC_SHELL } from "../../scripts/lib/sw-build.mjs";

const TEMPLATE = readFileSync(new URL("../../src/sw/sw.js", import.meta.url), "utf8");
const ORIGIN = "https://example.gitlab.io";
const BASE = "/premier-league-hub/";

class FakeCache {
  map = new Map();
  async put(url, res) {
    this.map.set((typeof url === "string" ? url : url.url).replace(ORIGIN, ""), res);
  }
  async match(url, options) {
    if (!options?.ignoreVary) throw new Error("the worker must match with ignoreVary");
    const key = typeof url === "string" ? url : url.url;
    const hit = this.map.get(key.replace(ORIGIN, ""));
    return hit ? hit.clone() : undefined;
  }
  async keys() {
    return [...this.map.keys()].map((k) => ({ url: ORIGIN + k }));
  }
  async delete(req) {
    return this.map.delete(typeof req === "string" ? req : req.url.replace(ORIGIN, ""));
  }
}
class FakeStorage {
  store = new Map();
  async open(n) {
    if (!this.store.has(n)) this.store.set(n, new FakeCache());
    return this.store.get(n);
  }
  async keys() {
    return [...this.store.keys()];
  }
  async delete(n) {
    return this.store.delete(n);
  }
  async match(req, options) {
    for (const c of this.store.values()) {
      const hit = await c.match(req, options);
      if (hit) return hit;
    }
    return undefined;
  }
}

const entry = "assets/index-AAA.js";
const bundle = [
  entry,
  "assets/index-AAA.css",
  "assets/Page-BBB.js",
  "assets/barlow-latin-400-normal-ZZZ.woff2",
  "assets/barlow-latin-ext-400-normal-QQQ.woff2",
  "assets/barlow-latin-400-normal-ZZZ.woff",
  "index.html",
  "version.json",
];

/** A worker of build `build`, on a shared Cache Storage and a network the test controls. */
function worker({
  build = "b1",
  caches = new FakeStorage(),
  online = true,
  html = `<script src="${BASE}${entry}"></script>`,
} = {}) {
  const net = { online, html, requests: [] };
  const handlers = {};
  const { precache } = shellFiles(bundle, entry);
  const source = buildServiceWorker(TEMPLATE, { build, entry, precache });
  const self = {
    location: { href: `${ORIGIN}${BASE}sw.js`, origin: ORIGIN },
    addEventListener: (type, fn) => (handlers[type] = fn),
    clients: { claim: vi.fn(async () => {}), matchAll: vi.fn(async () => []), openWindow: vi.fn(async () => {}) },
    skipWaiting: vi.fn(),
  };
  const fetchImpl = async (req) => {
    const url = typeof req === "string" ? req : req.url;
    net.requests.push(url);
    if (!net.online) throw new TypeError("Failed to fetch");
    const path = url.replace(ORIGIN + BASE, "");
    if (path === "") return new Response(net.html, { status: 200 });
    if (path.endsWith("missing.js")) return new Response("", { status: 404 });
    return new Response(`body of ${path}`, { status: 200 });
  };
  runInNewContext(source, {
    self,
    caches,
    fetch: fetchImpl,
    Request,
    Response,
    URL,
    AbortController,
    setTimeout,
    clearTimeout,
    Promise,
  });
  const event = (extra = {}) => {
    const waits = [];
    return {
      waitUntil: (p) => waits.push(p),
      respondWith: (p) => waits.push(p),
      done: () => Promise.all(waits),
      ...extra,
    };
  };
  return {
    self,
    caches,
    net,
    handlers,
    async install() {
      const e = event();
      handlers.install(e);
      await e.done();
    },
    async activate() {
      const e = event();
      handlers.activate(e);
      await e.done();
    },
    /** The response the worker gives, or "pass" when it leaves the request to the browser. */
    async fetch(url, init = {}) {
      const request = new Request(ORIGIN + url, init);
      // Request().mode is "cors"; a page load is "navigate".
      const req = {
        url: request.url,
        method: request.method,
        mode: init.nav ? "navigate" : request.mode,
        headers: request.headers,
      };
      let given = "pass";
      handlers.fetch({ request: req, respondWith: (p) => (given = p) });
      return given === "pass" ? "pass" : await given;
    },
  };
}

describe("building the worker", () => {
  it("lists the app shell: the document, the manifest and icon, scripts, styles and the latin fonts only", () => {
    const { precache } = shellFiles(bundle, entry);
    expect(precache[0]).toBe("");
    expect(precache).toEqual(expect.arrayContaining(STATIC_SHELL));
    expect(precache).toContain("assets/Page-BBB.js");
    expect(precache).toContain("assets/barlow-latin-400-normal-ZZZ.woff2");
    expect(precache).not.toContain("assets/barlow-latin-ext-400-normal-QQQ.woff2");
    expect(precache).not.toContain("assets/barlow-latin-400-normal-ZZZ.woff");
    expect(precache).not.toContain("version.json");
  });
  it("fills every placeholder, and refuses a template that still has one", () => {
    expect(TEMPLATE).toContain('"__BUILD_ID__"');
    const out = buildServiceWorker(TEMPLATE, { build: "abc", entry, precache: [""] });
    expect(out).toContain('const BUILD = "abc"');
    expect(() => buildServiceWorker("const A = 1;", { build: "x", entry, precache: [] })).not.toThrow();
    expect(() =>
      buildServiceWorker('const BUILD = "__BUILD_ID__"; // __PRECACHE__', { build: "x", entry, precache: [] }),
    ).toThrow(/unfilled/);
  });
  it("makes a different file for every build (so the browser sees an update)", () => {
    const a = buildServiceWorker(TEMPLATE, { build: "one", entry, precache: [""] });
    const b = buildServiceWorker(TEMPLATE, { build: "two", entry, precache: [""] });
    expect(a).not.toBe(b);
  });
});

describe("first install", () => {
  it("saves the shell under a cache named for the build, at the site's base path", async () => {
    const w = worker();
    await w.install();
    expect([...w.caches.store.keys()]).toEqual(["plh-shell-b1"]);
    const saved = (await w.caches.store.get("plh-shell-b1").keys()).map((k) => k.url.replace(ORIGIN, ""));
    expect(saved).toContain(BASE);
    expect(saved).toContain(`${BASE}manifest.json`);
    expect(saved).toContain(`${BASE}icons/icon-192.png`);
    expect(saved).toContain(`${BASE}${entry}`);
  });
  it("does not skip waiting by itself, and takes over pages only on activation", async () => {
    const w = worker();
    await w.install();
    expect(w.self.skipWaiting).not.toHaveBeenCalled();
    await w.activate();
    expect(w.self.clients.claim).toHaveBeenCalled();
  });
  it("fails the install when the document is not the build's own (a deploy in the middle), saving nothing", async () => {
    const w = worker({ html: `<script src="${BASE}assets/index-OTHER.js"></script>` });
    await expect(w.install()).rejects.toThrow(/not this build/);
    expect([...w.caches.store.keys()]).toEqual([]);
  });
  it("fails the install when a file is missing or the network is down", async () => {
    await expect(worker({ online: false }).install()).rejects.toThrow();
  });
  it("asks the network past the browser's 10-minute copy, for the document and each file", () => {
    expect(TEMPLATE).toMatch(/cache: "reload"/);
    expect(TEMPLATE).toMatch(/cache: "no-cache"/);
  });
});

describe("what it handles and what it leaves alone", () => {
  it.each([
    ["version.json", `${BASE}version.json`],
    ["the update report", `${BASE}data/meta.json`],
    ["every data file", `${BASE}data/news.json`],
    ["itself", `${BASE}sw.js`],
    ["another project on the same origin", "/other-project/assets/x.js"],
  ])("passes %s through, never cached", async (_n, path) => {
    const w = worker();
    await w.install();
    expect(await w.fetch(path)).toBe("pass");
  });
  it("passes other origins (ESPN data and crests) and non-GET requests through", async () => {
    const w = worker();
    await w.install();
    const request = (url, method = "GET") => ({ url, method, mode: "cors", headers: new Headers() });
    let given = "pass";
    w.handlers.fetch({ request: request("https://site.api.espn.com/x"), respondWith: (p) => (given = p) });
    expect(given).toBe("pass");
    w.handlers.fetch({ request: request(`${ORIGIN}${BASE}assets/a.js`, "POST"), respondWith: (p) => (given = p) });
    expect(given).toBe("pass");
  });
  it("passes range requests through", async () => {
    const w = worker();
    await w.install();
    expect(await w.fetch(`${BASE}assets/Page-BBB.js`, { headers: { range: "bytes=0-9" } })).toBe("pass");
  });
});

describe("offline boot", () => {
  it("serves the saved document when the network is down, and the saved scripts and fonts", async () => {
    const w = worker();
    await w.install();
    w.net.online = false;
    const page = await w.fetch(BASE, { nav: true });
    expect(await page.text()).toContain(entry);
    const script = await w.fetch(`${BASE}${entry}`);
    expect(await script.text()).toContain("body of assets/index-AAA.js");
    const font = await w.fetch(`${BASE}assets/barlow-latin-400-normal-ZZZ.woff2`);
    expect(font).not.toBe("pass");
  });
  it("prefers the network's document when online, even though one is saved", async () => {
    const w = worker();
    await w.install();
    w.net.html = "<p>newer</p>";
    expect(await (await w.fetch(BASE, { nav: true })).text()).toBe("<p>newer</p>");
  });
  it("answers a deep link's document request the same way", async () => {
    const w = worker();
    await w.install();
    w.net.online = false;
    expect(await (await w.fetch(`${BASE}index.html`, { nav: true })).text()).toContain(entry);
  });
  it("fails honestly offline with nothing saved (the browser shows its own offline page)", async () => {
    const w = worker();
    w.net.online = false;
    await expect(w.fetch(BASE, { nav: true })).rejects.toThrow();
  });
  it("saves a lazy script on first use and serves it offline afterwards; bounded", async () => {
    const w = worker();
    await w.install();
    await w.fetch(`${BASE}assets/Later-CCC.js`);
    w.net.online = false;
    expect(await (await w.fetch(`${BASE}assets/Later-CCC.js`)).text()).toContain("Later-CCC");
    for (let i = 0; i < 130; i++) {
      w.net.online = true;
      await w.fetch(`${BASE}assets/x${i}.js`);
    }
    expect((await w.caches.store.get("plh-assets-v1").keys()).length).toBeLessThanOrEqual(120);
  });
  it("does not save a failed response", async () => {
    const w = worker();
    await w.install();
    await w.fetch(`${BASE}assets/missing.js`).catch(() => {});
    expect((await w.caches.open("plh-assets-v1").then((c) => c.keys())).length).toBe(0);
  });
});

describe("update", () => {
  it("keeps the old worker's caches until the new one activates, then removes only old plh- ones", async () => {
    const caches = new FakeStorage();
    await (await caches.open("someone-elses-cache")).put("/x", new Response("keep"));
    await (await caches.open("plh-old-thing")).put("/x", new Response("old"));
    const one = worker({ build: "b1", caches });
    await one.install();
    await one.activate();
    await one.fetch(`${BASE}assets/Later-CCC.js`);
    const two = worker({ build: "b2", caches });
    await two.install();
    // Installed but waiting: the first build's shell is still there for pages it controls.
    expect([...caches.store.keys()]).toEqual(expect.arrayContaining(["plh-shell-b1", "plh-shell-b2"]));
    await two.activate();
    expect([...caches.store.keys()].sort()).toEqual(["plh-assets-v1", "plh-shell-b2", "someone-elses-cache"]);
  });
  it("skips waiting only when the page asks", async () => {
    const w = worker();
    w.handlers.message({ data: { type: "SOMETHING" } });
    expect(w.self.skipWaiting).not.toHaveBeenCalled();
    w.handlers.message({ data: { type: "SKIP_WAITING" } });
    expect(w.self.skipWaiting).toHaveBeenCalledTimes(1);
  });
  it("saves the shell again on request (after the visitor cleared the saved copies)", async () => {
    const w = worker();
    await w.install();
    await w.caches.delete("plh-shell-b1");
    const waits = [];
    w.handlers.message({ data: { type: "RESAVE" }, waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    expect([...w.caches.store.keys()]).toEqual(["plh-shell-b1"]);
    expect((await w.caches.store.get("plh-shell-b1").keys()).length).toBeGreaterThan(5);
  });
  it("a failed install of the new build leaves the old build's cache working", async () => {
    const caches = new FakeStorage();
    const one = worker({ build: "b1", caches });
    await one.install();
    await one.activate();
    const two = worker({ build: "b2", caches, online: false });
    await expect(two.install()).rejects.toThrow();
    expect([...caches.store.keys()]).toContain("plh-shell-b1");
    one.net.online = false;
    expect(await (await one.fetch(BASE, { nav: true })).text()).toContain(entry);
  });
});

describe("notification taps", () => {
  const tap = async (w, data, clients = []) => {
    w.self.clients.matchAll.mockResolvedValue(clients);
    const close = vi.fn();
    const waits = [];
    w.handlers.notificationclick({ notification: { close, data }, waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    return close;
  };
  it("opens the match page when no tab is open", async () => {
    const w = worker();
    const close = await tap(w, { matchId: "401" });
    expect(close).toHaveBeenCalled();
    expect(w.self.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}${BASE}#/match/401`);
  });
  it("focuses and moves an open tab of the site instead", async () => {
    const w = worker();
    const client = { url: `${ORIGIN}${BASE}#/table`, focus: vi.fn(async () => {}), navigate: vi.fn(async () => {}) };
    await tap(w, { matchId: "401" }, [client]);
    expect(client.focus).toHaveBeenCalled();
    expect(client.navigate).toHaveBeenCalledWith(`${ORIGIN}${BASE}#/match/401`);
    expect(w.self.clients.openWindow).not.toHaveBeenCalled();
  });
  it("never builds an address from anything but digits", async () => {
    const w = worker();
    await tap(w, { matchId: "../../evil" });
    expect(w.self.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}${BASE}`);
  });
});
