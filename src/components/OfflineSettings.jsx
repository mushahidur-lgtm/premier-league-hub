import { useEffect, useState } from "react";
import { Download, WifiOff } from "lucide-react";
import { useConnection } from "../lib/online.js";
import { clearSavedCopies, describeSavedCopies, promptInstall, usePwa } from "../lib/pwa.js";
import { btn, btnAccent } from "./ui.jsx";

/** What the visitor gets from the service worker, in words; no mention of one if their browser has none. */
function offlineLine(pwa) {
  if (!pwa.supported) return "This browser can’t keep the site for offline use. It works as a normal website.";
  if (pwa.controlled) return "Saved: the site opens without a connection. Data shows the last copy this browser got.";
  if (pwa.registered) return "Saving the site for offline use… it will be ready after the next page load.";
  return "Not saved for offline use yet. It is set up after the first visit on the published site.";
}

/** Installing, when the browser offers it, and how to do it by hand when it does not. */
function Install({ pwa }) {
  const [message, setMessage] = useState("");
  if (pwa.standalone) return <p>The site is installed on this device.</p>;
  return (
    <div className="space-y-2">
      {pwa.canInstall ? (
        <button
          type="button"
          className={btnAccent}
          onClick={async () => setMessage((await promptInstall()) ? "Installed." : "Not installed.")}
        >
          <Download aria-hidden="true" className="size-4" /> Install the app
        </button>
      ) : pwa.ios ? (
        <p>
          To install on iPhone or iPad, open this page in Safari, press <strong>Share</strong>, then{" "}
          <strong>Add to Home Screen</strong>. Notifications on iOS work only from the installed app.
        </p>
      ) : (
        <p>
          Your browser has not offered to install the site. In Chrome or Edge look for the install icon in the address
          bar; in Firefox for Android use the menu, then <strong>Install</strong>; in Safari on a Mac use{" "}
          <strong>File</strong>, then <strong>Add to Dock</strong>.
        </p>
      )}
      <p role="status" className="text-sm">
        {message}
      </p>
    </div>
  );
}

/** Offline use: whether the site is saved, installing it, and clearing saved copies (never your choices). */
export default function OfflineSettings() {
  const pwa = usePwa();
  const connection = useConnection();
  const [saved, setSaved] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    describeSavedCopies().then((s) => alive && setSaved(s));
    return () => {
      alive = false;
    };
  }, [pwa.controlled, message]);

  const clear = async () => {
    setBusy(true);
    const { files, copies } = await clearSavedCopies();
    setBusy(false);
    setMessage(
      `Cleared ${files} saved ${files === 1 ? "file" : "files"} and ${copies} saved data ${copies === 1 ? "copy" : "copies"}. Your choices were kept.`,
    );
  };

  return (
    <section aria-labelledby="offline-heading" className="space-y-3">
      <h2 id="offline-heading" className="font-display text-2xl leading-tight font-semibold">
        Offline use and saved copies
      </h2>
      <p className="max-w-prose">{offlineLine(pwa)}</p>
      {connection !== "online" && (
        <p className="flex items-center gap-2 font-semibold text-warn">
          <WifiOff aria-hidden="true" className="size-4" />
          {connection === "offline" ? "This device is offline." : "The data providers can’t be reached right now."}
        </p>
      )}
      {saved && (
        <p className="text-sm text-muted">
          Saved in this browser: {saved.files} site {saved.files === 1 ? "file" : "files"} and {saved.copies} set of
          last known data.
        </p>
      )}
      <Install pwa={pwa} />
      <div className="max-w-prose space-y-2 rounded-md border border-line bg-surface p-4">
        <h3 className="font-semibold">Clear saved copies</h3>
        <p className="text-sm text-muted">
          Removes what this site saved so it can work offline: its files and the last copy of table, scores, news and
          squads. They are fetched again when you are online. It does <strong>not</strong> remove your choices: your
          club, follows, pins, alerts, theme, and Fantasy squads, scenarios, chips and snapshots stay.
        </p>
        <button type="button" className={btn} disabled={busy || connection !== "online"} onClick={clear}>
          {busy ? "Clearing…" : "Clear saved copies"}
        </button>
        {connection !== "online" && (
          <p className="text-sm text-muted">Available when you are online, so the site can save itself again.</p>
        )}
        <p role="status" className="text-sm font-semibold">
          {message}
        </p>
      </div>
    </section>
  );
}
