// @ts-check
/**
 * Are we really online? `navigator.onLine` only says whether the device has a network; a captive portal or a dead
 * connection still reads "online". So the network layer also reports every request it makes here: two network
 * failures in a row (not HTTP errors, which prove the server answered) and no success since means "unreachable".
 *
 *   online       nothing to say
 *   offline      the browser reports no network
 *   unreachable  the browser says online, but our own requests are failing
 */
import { useSyncExternalStore } from "react";

/** @typedef {"online" | "offline" | "unreachable"} Connection */

const FAILURES_NEEDED = 2;
let failures = 0;
const subs = new Set();
const emit = () => subs.forEach((fn) => fn());

/** Called by the network layer after every request. `ok`: an answer came back, whatever it said. @param {boolean} ok */
export function noteNetwork(ok) {
  const before = connection();
  failures = ok ? 0 : failures + 1;
  if (before !== connection()) emit();
}

/** @returns {Connection} */
export function connection() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "offline";
  return failures >= FAILURES_NEEDED ? "unreachable" : "online";
}

/** @param {() => void} notify */
function subscribe(notify) {
  subs.add(notify);
  if (typeof window !== "undefined") {
    window.addEventListener("online", notify);
    window.addEventListener("offline", notify);
  }
  return () => {
    subs.delete(notify);
    if (typeof window !== "undefined") {
      window.removeEventListener("online", notify);
      window.removeEventListener("offline", notify);
    }
  };
}

/** The connection, live. @returns {Connection} */
export function useConnection() {
  return useSyncExternalStore(subscribe, connection, () => "online");
}

/** The browser just came back online: forget earlier failures so the next requests are judged afresh. */
export function resetConnection() {
  failures = 0;
  emit();
}
