/* eslint-disable @next/next/no-img-element -- avatars are small and come from many hosts. */

export interface AvatarPerson {
  email: string;
  name: string;
  avatarUrl?: string | null;
}

/** Dark enough that white initials pass WCAG AA (4.5:1) on every tone. */
const TONES = ["#82000d", "#6a52e0", "#9c4f36", "#345f9c", "#755b1f", "#7d3f6e"];

function tone(email: string) {
  let hash = 0;
  for (const char of email) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return TONES[Math.abs(hash) % TONES.length];
}

export const initialsOf = (name: string) =>
  name
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("") || "?";

export function Avatar({ person, size = 28, ring = true }: { person: AvatarPerson; size?: number; ring?: boolean }) {
  const style = { width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.38)) };
  return person.avatarUrl ? (
    <img src={person.avatarUrl} alt="" title={person.name} style={style} className={`shrink-0 rounded-full object-cover ${ring ? "ring-2 ring-[#251e1a]" : ""}`} />
  ) : (
    <span
      title={person.name}
      style={{ ...style, background: tone(person.email) }}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white ${ring ? "ring-2 ring-[#251e1a]" : ""}`}
    >
      {initialsOf(person.name)}
    </span>
  );
}

/** Overlapping tiles: the first few faces, then "+N". */
export function AvatarStack({ people, max = 4, size = 26, label }: { people: AvatarPerson[]; max?: number; size?: number; label?: string }) {
  if (!people.length) return null;
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <span className="inline-flex items-center" aria-label={label ?? `Shared with ${people.map((person) => person.name).join(", ")}`} role="img">
      {shown.map((person, index) => (
        <span key={person.email} style={{ marginLeft: index ? -Math.round(size * 0.32) : 0, zIndex: shown.length - index }} className="relative">
          <Avatar person={person} size={size} />
        </span>
      ))}
      {extra > 0 && (
        <span style={{ width: size, height: size, marginLeft: -Math.round(size * 0.32), fontSize: Math.round(size * 0.36) }} className="relative inline-flex items-center justify-center rounded-full bg-white/15 font-semibold text-white ring-2 ring-[#251e1a]">
          +{extra}
        </span>
      )}
    </span>
  );
}
