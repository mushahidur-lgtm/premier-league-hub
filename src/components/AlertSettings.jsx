import { useId, useState } from "react";
import { Bell, ChevronDown } from "lucide-react";
import { browserPermission, showBrowserNotification } from "../lib/notify.js";
import { ALERT_TYPES, setPrefs, useAlertPrefs } from "../lib/notify-prefs.js";

const BLOCKED =
  "This browser has blocked notifications for this site. You can allow them in its site settings; alerts on the page still work.";
const UNSUPPORTED =
  "This browser cannot show notifications from this site. On a phone, install the site first (Add to Home Screen) and open it from there; alerts on the page still work.";

function Check({ checked, onChange, children }) {
  return (
    <label className="flex min-h-11 items-center gap-2">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-5" />
      {children}
    </label>
  );
}

/** Opt-in alerts for followed and pinned matches. Permission is asked only from the button here. */
export function AlertSettings() {
  const prefs = useAlertPrefs();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const id = useId();
  const permission = browserPermission();
  const browserOn = prefs.browser && permission === "granted";

  const enableBrowser = async () => {
    let answer = permission;
    if (answer === "default") {
      try {
        answer = await Notification.requestPermission();
      } catch {
        answer = "unsupported";
      }
    }
    if (answer === "denied") return setMessage(BLOCKED);
    if (answer === "unsupported") return setMessage(UNSUPPORTED);
    if (answer !== "granted") return setMessage("No permission was given, so browser notifications stay off.");
    // The only way to know the browser can show one from a page is to show one.
    const works = await showBrowserNotification({
      title: "Alerts are on",
      body: "Followed and pinned matches, while this site is open.",
      key: "plh-alerts-on",
    });
    if (!works) return setMessage(UNSUPPORTED);
    setPrefs({ browser: true });
    setMessage("Browser notifications are on.");
  };

  return (
    // Not a heading: it sits above the page's h1.
    <section aria-label="Alert settings" className="rounded-md border border-line bg-surface px-3">
      <div className="font-semibold">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-body`}
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-11 w-full items-center gap-2 text-left"
        >
          <Bell aria-hidden="true" className="size-5" />
          Alerts <span className="font-normal text-muted">{prefs.on ? "on" : "off"}</span>
          <ChevronDown aria-hidden="true" className={`ml-auto size-5 ${open ? "" : "-rotate-90"}`} />
        </button>
      </div>
      <div id={`${id}-body`} hidden={!open} className="space-y-3 pb-3">
        <p className="text-sm text-muted">
          Hear about goals and more in the matches you care about. Alerts arrive only while a tab of this site is open;
          there are none when it is closed. Your choices stay in this browser.
        </p>
        <Check checked={prefs.on} onChange={(on) => setPrefs({ on })}>
          Turn on alerts
        </Check>
        {prefs.on && (
          <>
            <fieldset>
              <legend className="font-semibold">For</legend>
              <div className="flex flex-wrap gap-x-5">
                <Check checked={prefs.followed} onChange={(followed) => setPrefs({ followed })}>
                  Followed clubs
                </Check>
                <Check checked={prefs.pinned} onChange={(pinned) => setPrefs({ pinned })}>
                  Pinned matches
                </Check>
              </div>
            </fieldset>
            <fieldset>
              <legend className="font-semibold">About</legend>
              <div className="flex flex-wrap gap-x-5">
                {ALERT_TYPES.map(([key, label]) => (
                  <Check key={key} checked={prefs[key]} onChange={(v) => setPrefs({ [key]: v })}>
                    {label}
                  </Check>
                ))}
              </div>
            </fieldset>
            <div>
              <p className="text-sm text-muted">
                A browser notification can reach you while you are in another tab. Your browser will ask for permission
                when you press the button.
              </p>
              <button
                type="button"
                onClick={() => {
                  if (!browserOn) return enableBrowser();
                  setPrefs({ browser: false });
                  setMessage("Browser notifications are off.");
                }}
                className="mt-1 inline-flex min-h-11 items-center rounded-md border border-line px-3 font-semibold hover:border-ink"
              >
                {browserOn ? "Turn off browser notifications" : "Turn on browser notifications"}
              </button>
              <p role="status" className="mt-1 text-sm">
                {message || (permission === "unsupported" ? UNSUPPORTED : permission === "denied" ? BLOCKED : "")}
              </p>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
