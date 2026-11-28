/**
 * A football pitch laid out as rows of players, shared by the match centre line-ups and the Fantasy squad.
 * HTML rather than an image, so every player can be a link or a button with a full-size touch target.
 */

/** Chalk lines: halfway line, centre circle and both penalty areas. Decoration only. */
function Lines() {
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-2 h-[calc(100%-1rem)] w-[calc(100%-1rem)] [&_*]:[vector-effect:non-scaling-stroke]"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      fill="none"
      stroke="#ffffff"
      strokeOpacity="0.35"
      strokeWidth="1.5"
    >
      <rect x="0" y="0" width="100" height="100" />
      <line x1="0" y1="50" x2="100" y2="50" />
      <ellipse cx="50" cy="50" rx="13" ry="9" />
      <rect x="25" y="0" width="50" height="13" />
      <rect x="25" y="87" width="50" height="13" />
    </svg>
  );
}

/**
 * @param {{ label: string, rows: { key: string, items: import("react").ReactNode[] }[],
 *   className?: string }} props rows are given top to bottom
 */
export function Pitch({ label, rows, className = "" }) {
  return (
    <div role="group" aria-label={label} className={`pitch relative overflow-hidden rounded-lg ${className}`}>
      <Lines />
      <div className="relative flex min-h-80 flex-col justify-around gap-4 px-1 py-5 sm:min-h-96">
        {rows.map((row) => (
          <ul key={row.key} className="flex justify-around gap-0.5">
            {row.items.map((item, i) => (
              <li key={i} className="flex min-w-0 flex-1 justify-center">
                {item}
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}

/** The name plate under a shirt: always white on near-black, whatever the club colour. */
export function NamePlate({ children, className = "" }) {
  return (
    <span
      className={`block w-full break-words rounded-[3px] bg-[#0b1210]/85 px-1 text-center text-xs leading-5 font-semibold text-white ${className}`}
    >
      {children}
    </span>
  );
}

/** A round shirt badge with a number or short text. `color` must keep white text readable. */
export function Shirt({ color, children }) {
  return (
    <span
      className="num flex size-9 items-center justify-center rounded-full border-2 border-white text-base font-bold text-white"
      style={{ background: color }}
    >
      {children}
    </span>
  );
}
