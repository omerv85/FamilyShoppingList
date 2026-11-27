import type { Item, Member } from "../../shared/api";
import { PALETTE } from "../../shared/palette";

export function initialOf(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? "?";
}

// A member's colored circle with their initial. People who left get a hollow grey circle.
export function MemberBadge({ member, size = 28, className = "" }: { member?: Member; size?: number; className?: string }) {
  const former = !member || member.left;
  return (
    <span
      className={`badge${former ? " former" : ""} ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.46),
        background: former ? undefined : PALETTE[member.color],
      }}
      aria-hidden="true"
    >
      {member ? initialOf(member.displayName) : "?"}
    </span>
  );
}

// Big circle = who added the item; small overlapping circle = who changed it last (if someone else).
export function ItemBadges({ item, members, size = 28 }: { item: Item; members: Map<string, Member>; size?: number }) {
  const showUpdater = item.updatedBy !== item.addedBy;
  return (
    <span className="item-badges" aria-hidden="true">
      <MemberBadge member={members.get(item.addedBy)} size={size} />
      {showUpdater && (
        <MemberBadge member={members.get(item.updatedBy)} size={Math.round(size * 0.64)} className="updater" />
      )}
    </span>
  );
}

// "added by Avi, last changed by Dana" for screen readers.
export function describeWho(item: Item, members: Map<string, Member>): string {
  const name = (id: string) => {
    const m = members.get(id);
    if (!m) return "someone";
    return m.left ? `${m.displayName} (no longer in the family)` : m.displayName;
  };
  let text = `added by ${name(item.addedBy)}`;
  if (item.updatedBy !== item.addedBy) text += `, last changed by ${name(item.updatedBy)}`;
  return text;
}
