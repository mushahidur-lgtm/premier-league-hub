import { Check, Plus } from "lucide-react";
import { MAX_PLAYERS, toggleClub, togglePlayer, useFollows } from "../lib/follows.js";
import { useMyClub } from "../lib/storage.js";

/**
 * A toggle: the accessible name stays "Follow X" and `aria-pressed` carries the state, which the icon and the
 * visible word repeat. `compact` drops the word, for long lists.
 */
function Toggle({ name, pressed, onClick, compact, disabled = false, note = null }) {
  const Icon = pressed ? Check : Plus;
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      title={note ?? undefined}
      onClick={onClick}
      className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-md px-2 text-sm font-semibold disabled:opacity-50 ${
        pressed ? "text-accent" : "text-muted hover:text-ink"
      } ${compact ? "" : "border border-line bg-surface hover:border-ink"}`}
    >
      <Icon aria-hidden="true" className="size-4" />
      {!compact && <span aria-hidden="true">{pressed ? "Following" : "Follow"}</span>}
      <span className="sr-only">Follow {name}</span>
    </button>
  );
}

export function FollowClubButton({ club, compact = false }) {
  const { clubs } = useFollows();
  const { slug } = useMyClub();
  // The primary club counts as followed; it is changed with the "My club" control, not here.
  if (slug === club.slug)
    return (
      <span className="inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-semibold text-accent">
        <Check aria-hidden="true" className="size-4" />
        {compact ? <span className="sr-only">Your club, followed</span> : "Your club, followed"}
      </span>
    );
  return (
    <Toggle
      name={club.name}
      pressed={clubs.includes(club.slug)}
      onClick={() => toggleClub(club.slug)}
      compact={compact}
    />
  );
}

/** @param {{ player: { id: string, name: string, club: string | null }, compact?: boolean }} props */
export function FollowPlayerButton({ player, compact = false }) {
  const { players } = useFollows();
  const pressed = players.some((p) => p.id === player.id);
  const full = !pressed && players.length >= MAX_PLAYERS;
  const note = full ? `You follow ${MAX_PLAYERS} players, the most allowed.` : null;
  return (
    <span className="inline-flex shrink-0 flex-col items-end">
      <Toggle
        name={player.name}
        pressed={pressed}
        disabled={full}
        note={note}
        onClick={() => togglePlayer(player)}
        compact={compact}
      />
      {note && <span className={compact ? "sr-only" : "text-sm text-muted"}>{note}</span>}
    </span>
  );
}
