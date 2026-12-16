import { useRef, useState } from "react";
import { Download, Save, Trash2, Upload } from "lucide-react";
import { fmtFull } from "../lib/format.js";
import { fmtPrice } from "../lib/fpl.js";
import {
  addSnapshot,
  compareSquads,
  exportSnapshots,
  importSnapshots,
  MAX_IMPORT_BYTES,
  MAX_NAME,
  MAX_SNAPSHOTS,
  parseSnapshots,
  renameSnapshot,
  snapshotIssues,
  SNAPSHOTS_KEY,
  takeSnapshot,
} from "../lib/snapshots.js";
import { useStoredJSON } from "../lib/storage.js";
import { control, Field } from "./FplShared.jsx";
import { btn, btnAccent } from "./ui.jsx";

const NOT_KEPT = "This browser couldn’t save that, so it lasts only until you leave.";

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const stale = (snap, fpl) => snapshotIssues(snap, fpl).blocked;

function Comparison({ fpl, a, b }) {
  if (stale(a, fpl) || stale(b, fpl))
    return (
      <p className="rounded-md bg-field px-3 py-3">
        One of these is from another season, so FPL’s player numbers don’t match and they can’t be compared.
      </p>
    );
  const d = compareSquads(a, b, fpl);
  const rows = [
    ["In the bank", (s) => fmtPrice(s.bank)],
    ["Squad value at its saved prices", (s) => fmtPrice(s.value)],
    ["Formation", (s) => s.formation ?? "–"],
    ["Captain", (s) => s.captain ?? "–"],
    ["FPL’s projection for the XI, next gameweek", (s) => s.ep?.toFixed(1) ?? "–"],
  ];
  const list = (picks) => (picks.length ? picks.map((p) => p.name).join(", ") : "No one");
  return (
    <div className="space-y-3">
      <table className="w-full table-fixed border-collapse text-left">
        <caption className="sr-only">Snapshot comparison</caption>
        <thead>
          <tr className="border-b-2 border-ink align-bottom">
            <td className="w-1/3" />
            {[a, b].map((s, i) => (
              <th key={i} scope="col" className="px-1 py-1 break-words">
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, get]) => (
            <tr key={label} className="border-b border-line align-top">
              <th scope="row" className="py-1.5 pr-1 text-sm font-semibold text-muted">
                {label}
              </th>
              {[d.a, d.b].map((s, i) => (
                <td key={i} className="num px-1 py-1.5 break-words">
                  {get(s)}
                </td>
              ))}
            </tr>
          ))}
          <tr className="align-top">
            <th scope="row" className="py-1.5 pr-1 text-sm font-semibold text-muted">
              Only in this squad
            </th>
            <td className="px-1 py-1.5 break-words">{list(d.onlyA)}</td>
            <td className="px-1 py-1.5 break-words">{list(d.onlyB)}</td>
          </tr>
        </tbody>
      </table>
      {d.priceChanges.length > 0 && (
        <p className="text-sm">
          Price changes: {d.priceChanges.map((c) => `${c.name} ${fmtPrice(c.a)} → ${fmtPrice(c.b)}`).join(", ")}
        </p>
      )}
    </div>
  );
}

/** One saved copy, with what can be done to it. Loading and deleting ask first. */
function Saved({ fpl, snap, asking, setAsking, onLoad, onDelete, onRename }) {
  const old = stale(snap, fpl);
  const open = asking?.id === snap.id ? asking.what : null;
  // The buttons that open a question stay on the page, so focus can go straight back to them.
  const triggers = useRef({});
  const close = () => {
    triggers.current[open]?.focus();
    setAsking(null);
  };
  return (
    <li className="space-y-2 py-3">
      <p className="font-semibold break-words">{snap.name}</p>
      <p className="text-sm text-muted">
        Saved {fmtFull(new Date(snap.at))}
        {snap.gw != null && ` · for Gameweek ${snap.gw}`}
        {snap.season && ` · ${snap.season}`} · {snap.squad.picks.length} players
      </p>
      {old && (
        <p className="text-sm font-semibold text-warn">
          From another season: FPL has renumbered players, so it can’t be loaded.
        </p>
      )}
      {open === "load" && (
        <div role="group" aria-label="Confirm load" className="flex flex-wrap items-center gap-2">
          <p>Replace your planner squad with “{snap.name}”?</p>
          <button
            type="button"
            autoFocus
            className={btnAccent}
            onClick={() => {
              close();
              onLoad();
            }}
          >
            Yes, load it
          </button>
          <button type="button" className={btn} onClick={close}>
            Cancel
          </button>
        </div>
      )}
      {open === "delete" && (
        <div role="group" aria-label="Confirm delete" className="flex flex-wrap items-center gap-2">
          <p>Delete “{snap.name}”?</p>
          <button
            type="button"
            autoFocus
            className={btn}
            onClick={() => {
              setAsking(null);
              onDelete();
            }}
          >
            Yes, delete
          </button>
          <button type="button" className={btn} onClick={close}>
            Keep it
          </button>
        </div>
      )}
      {open === "rename" && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            close();
            onRename(asking.text);
          }}
        >
          <Field label={`New name for ${snap.name}`}>
            <input
              type="text"
              autoFocus
              maxLength={MAX_NAME}
              className={control}
              value={asking.text}
              onChange={(e) => setAsking({ ...asking, text: e.target.value })}
            />
          </Field>
          <button type="submit" className={btnAccent}>
            Save name
          </button>
          <button type="button" className={btn} onClick={close}>
            Cancel
          </button>
        </form>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          ref={(el) => (triggers.current.load = el)}
          className={old ? `${btn} cursor-not-allowed opacity-60` : btn}
          disabled={old}
          onClick={() => setAsking({ what: "load", id: snap.id })}
        >
          Load<span className="sr-only"> {snap.name}</span>
        </button>
        <button
          type="button"
          className={btn}
          ref={(el) => (triggers.current.rename = el)}
          onClick={() => setAsking({ what: "rename", id: snap.id, text: snap.name })}
        >
          Rename<span className="sr-only"> {snap.name}</span>
        </button>
        <button type="button" className={btn} onClick={() => download("plh-squad.json", exportSnapshots([snap]))}>
          <Download aria-hidden="true" className="size-4" /> Export<span className="sr-only"> {snap.name}</span>
        </button>
        <button
          type="button"
          className={btn}
          ref={(el) => (triggers.current.delete = el)}
          onClick={() => setAsking({ what: "delete", id: snap.id })}
        >
          <Trash2 aria-hidden="true" className="size-4" /> Delete<span className="sr-only"> {snap.name}</span>
        </button>
      </div>
    </li>
  );
}

/** Saved copies of the planner squad, under the planner. */
export function Snapshots({ fpl, squad, onChange }) {
  const [stored, write] = useStoredJSON(SNAPSHOTS_KEY);
  const list = parseSnapshots(stored);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [asking, setAsking] = useState(null); // { what: "load" | "delete" | "rename", id, text? }
  const [left, setLeft] = useState("");
  const [right, setRight] = useState("");
  const status = useRef(null);
  const save = (next, done) => setMessage(write({ v: 1, list: next }) ? done : NOT_KEPT);
  const side = (id) =>
    id === "current"
      ? squad.picks.length
        ? takeSnapshot(squad, fpl, "Current squad", Date.now())
        : null
      : (list.find((s) => s.id === id) ?? null);
  const a = side(left);
  const b = side(right);
  const importFile = async (input) => {
    const file = input.files?.[0];
    if (!file) return;
    input.value = "";
    if (file.size > MAX_IMPORT_BYTES)
      return setMessage(`That file is too large (the limit is ${MAX_IMPORT_BYTES / 1000} KB).`);
    let text;
    try {
      text = await file.text();
    } catch {
      return setMessage("That file couldn’t be read.");
    }
    const result = importSnapshots(text, list);
    if (!result.ok) return setMessage(result.error);
    save([...list, ...result.added], `Imported ${result.added.length}. Your planner squad is unchanged.`);
  };
  const options = [...(squad.picks.length ? [["current", "Current squad"]] : []), ...list.map((s) => [s.id, s.name])];
  return (
    <section aria-labelledby="snapshots-heading" className="space-y-3">
      <h2 id="snapshots-heading" className="font-display text-2xl font-semibold">
        Snapshots
      </h2>
      <p className="max-w-3xl text-muted">
        Keep named copies of your planner squad (up to {MAX_SNAPSHOTS}) in this browser, or move them as a file.
      </p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!squad.picks.length) return;
          const next = addSnapshot(list, takeSnapshot(squad, fpl, name, Date.now()));
          if (!next) return setMessage(`That is ${MAX_SNAPSHOTS} snapshots. Delete one first.`);
          save(next, "Snapshot saved.");
          setName("");
        }}
      >
        <Field label="Snapshot name">
          <input
            type="text"
            maxLength={MAX_NAME}
            placeholder="Before Gameweek 18"
            className={control}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <button type="submit" className={btnAccent} disabled={!squad.picks.length}>
          <Save aria-hidden="true" className="size-4" /> Save snapshot
        </button>
      </form>
      <p ref={status} tabIndex={-1} role="status" className="min-h-6 font-semibold">
        {message}
      </p>
      {list.length > 0 && (
        <ul aria-label="Saved snapshots" className="divide-y divide-line border-y border-line">
          {list.map((s) => (
            <Saved
              key={s.id}
              fpl={fpl}
              snap={s}
              asking={asking}
              setAsking={setAsking}
              onLoad={() => {
                onChange(structuredClone(s.squad));
                setMessage(`Loaded “${s.name}” into your planner.`);
              }}
              onDelete={() => {
                // The row is about to go: leave focus on the message that says so.
                status.current?.focus();
                save(
                  list.filter((x) => x.id !== s.id),
                  "Snapshot deleted.",
                );
              }}
              onRename={(text) => save(renameSnapshot(list, s.id, text), "Snapshot renamed.")}
            />
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-3">
        {list.length > 0 && (
          <button type="button" className={btn} onClick={() => download("plh-squads.json", exportSnapshots(list))}>
            <Download aria-hidden="true" className="size-4" /> Export all
          </button>
        )}
        <label className="flex max-w-full flex-col gap-1 text-sm font-semibold">
          <span className="flex items-center gap-1">
            <Upload aria-hidden="true" className="size-4" /> Import a squad file
          </span>
          <input
            type="file"
            accept=".json,application/json"
            className="min-h-11 max-w-full text-sm file:mr-3 file:min-h-11 file:rounded-md file:border file:border-line file:bg-surface file:px-3 file:font-semibold file:text-ink"
            onChange={(e) => importFile(e.target)}
          />
        </label>
      </div>
      {list.length > 0 && options.length > 1 && (
        <div className="space-y-3">
          <h3 className="font-display text-xl font-semibold">Compare two squads</h3>
          <div className="flex flex-wrap items-end gap-3">
            {[
              ["Compare", left, setLeft],
              ["With", right, setRight],
            ].map(([label, value, set]) => (
              <Field key={label} label={label}>
                <select className={control} value={value} onChange={(e) => set(e.target.value)}>
                  <option value="">Choose…</option>
                  {options.map(([id, text]) => (
                    <option key={id} value={id}>
                      {text}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
          </div>
          {a && b && <Comparison fpl={fpl} a={a} b={b} />}
        </div>
      )}
    </section>
  );
}
