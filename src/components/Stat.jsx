/** A value, or a visible "–" that says it is unavailable (never shown as 0). */
export function Stat({ value, title = "Not provided by the source" }) {
  return value == null ? (
    <span title={title}>
      <span aria-hidden="true">–</span>
      <span className="sr-only">not available</span>
    </span>
  ) : (
    <>{value}</>
  );
}
