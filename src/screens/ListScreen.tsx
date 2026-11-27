import { useMemo, useRef, useState, type FormEvent } from "react";
import type { Item, Member, MyFamily } from "../../shared/api";
import { MAX_ITEM_NAME } from "../../shared/api";
import { PALETTE } from "../../shared/palette";
import { describeWho, ItemBadges, MemberBadge } from "../components/MemberBadge";
import {
  CheckIcon,
  ChevronDownIcon,
  FunnelIcon,
  PeopleIcon,
  PlusIcon,
  RedoIcon,
  TrashIcon,
  UndoIcon,
} from "../icons";
import type { FamilyList } from "../useFamilyList";

type Props = {
  family: MyFamily;
  myId: string;
  list: FamilyList;
  onOpenFamily: () => void;
  onOpenProfile: () => void;
  filter: string; // "all" or a member's userId; kept by the parent so it survives navigation
  setFilter: (filter: string) => void;
};

export function ListScreen({ family, myId, list, onOpenFamily, onOpenProfile, filter, setFilter }: Props) {
  const { state } = list;
  const [menuOpen, setMenuOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const members = useMemo(() => new Map((state?.members ?? []).map((m) => [m.userId, m])), [state?.members]);
  const currentMembers = useMemo(() => (state?.members ?? []).filter((m) => !m.left), [state?.members]);
  const me: Member | undefined = members.get(myId);
  const myColor = PALETTE[me?.color ?? family.me.color];

  // The filter only applies to items still to get; the cart always shows everything.
  const activeFilter = filter !== "all" && members.get(filter) && !members.get(filter)!.left ? filter : "all";
  const items = state?.items ?? [];
  const toGet = items
    .filter((i) => !i.done && (activeFilter === "all" || i.addedBy === activeFilter))
    .sort((a, b) => b.createdAt - a.createdAt);
  const cart = items.filter((i) => i.done).sort((a, b) => b.updatedAt - a.updatedAt);
  const filterMember = activeFilter === "all" ? undefined : members.get(activeFilter);

  function submit(e: FormEvent) {
    e.preventDefault();
    const name = draft.trim();
    if (!name) return;
    list.addItem(name);
    setDraft("");
    inputRef.current?.focus();
  }

  return (
    <div className="list-screen">
      <header className="list-header">
        <div className="toolbar">
          <button type="button" className="family-button" onClick={onOpenFamily} aria-label="Family and invite link">
            <PeopleIcon />
            Family
            <span className="mini-dots" aria-hidden="true">
              {currentMembers.slice(0, 5).map((m) => (
                <span key={m.userId} style={{ background: PALETTE[m.color] }} />
              ))}
            </span>
          </button>
          <span className="spacer" />
          <button type="button" className="icon-button" onClick={list.undo} disabled={!list.canUndo} aria-label="Undo" title="Undo">
            <UndoIcon />
          </button>
          <button type="button" className="icon-button" onClick={list.redo} disabled={!list.canRedo} aria-label="Redo" title="Redo">
            <RedoIcon />
          </button>
          <button
            type="button"
            className="profile-button"
            onClick={onOpenProfile}
            aria-label="Your profile: name and color"
            title="Your profile"
          >
            <span className="profile-ring" style={{ boxShadow: `0 0 0 2px var(--bg), 0 0 0 4px ${myColor}` }}>
              <MemberBadge member={me} size={32} />
            </span>
          </button>
        </div>

        <div className="title-row">
          <h1 className="section-label">In the list · {toGet.length}</h1>
          <div className="filter-wrap">
            <button
              type="button"
              className={`filter-button${filterMember ? " active" : ""}`}
              onClick={() => setMenuOpen((o) => !o)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={`Filter by who added: ${filterMember?.displayName ?? "Everyone"}`}
            >
              {filterMember ? (
                <span className="dot" style={{ background: PALETTE[filterMember.color] }} aria-hidden="true" />
              ) : (
                <FunnelIcon />
              )}
              <span dir="auto">{filterMember?.displayName ?? "Everyone"}</span>
              <ChevronDownIcon />
            </button>
            {menuOpen && (
              <>
                <button type="button" className="menu-backdrop" aria-label="Close filter menu" onClick={() => setMenuOpen(false)} />
                <div className="menu" role="menu" aria-label="Show items added by">
                  <p className="menu-title">Added by</p>
                  {[{ id: "all", label: "Everyone", color: undefined as string | undefined }, ...currentMembers.map((m) => ({ id: m.userId, label: m.displayName, color: PALETTE[m.color] as string }))].map(
                    (o) => (
                      <button
                        key={o.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={activeFilter === o.id}
                        className={`menu-item${activeFilter === o.id ? " selected" : ""}`}
                        onClick={() => {
                          setFilter(o.id);
                          setMenuOpen(false);
                        }}
                      >
                        <span className={`dot${o.color ? "" : " hollow"}`} style={{ background: o.color }} aria-hidden="true" />
                        <span className="label" dir="auto">
                          {o.label}
                        </span>
                        {activeFilter === o.id && <CheckIcon size={18} strokeWidth={2.5} />}
                      </button>
                    ),
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="list-main">
        {!state ? (
          <p className="muted center-text">{list.error ?? "Loading…"}</p>
        ) : (
          <>
            {toGet.length > 0 ? (
              <ul className="items">
                {toGet.map((item) => (
                  <ItemRow key={item.id} item={item} members={members} onToggle={() => list.toggleItem(item)} />
                ))}
              </ul>
            ) : (
              <div className="empty-card">
                <p className="empty-title">{items.length === 0 ? "The list is empty" : "All done"}</p>
                <p className="muted">
                  {items.length === 0
                    ? "Add the first item below."
                    : filterMember
                      ? `Nothing left that ${filterMember.displayName} added.`
                      : "Nothing left to get."}
                </p>
              </div>
            )}

            {cart.length > 0 && (
              <section className="cart">
                <div className="cart-header">
                  <h2 className="section-label">In the cart · {cart.length}</h2>
                  <button type="button" className="text-button" onClick={list.emptyCart}>
                    <TrashIcon />
                    Empty cart
                  </button>
                </div>
                <ul className="items in-cart">
                  {cart.map((item) => (
                    <ItemRow key={item.id} item={item} members={members} onToggle={() => list.toggleItem(item)} />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>

      {list.error && state && (
        <p className="toast" role="alert">
          {list.error}
        </p>
      )}

      <form className="add-bar" onSubmit={submit}>
        <label className="add-field">
          <span className="dot" style={{ background: myColor }} aria-hidden="true" />
          <span className="visually-hidden">Add an item</span>
          <input
            ref={inputRef}
            type="text"
            dir="auto"
            value={draft}
            maxLength={MAX_ITEM_NAME}
            placeholder="Add an item…"
            enterKeyHint="done"
            autoComplete="off"
            onChange={(e) => setDraft(e.target.value)}
          />
        </label>
        <button type="submit" className="add-button" aria-label="Add to list" disabled={!state}>
          <PlusIcon />
        </button>
      </form>
    </div>
  );
}

function ItemRow({ item, members, onToggle }: { item: Item; members: Map<string, Member>; onToggle: () => void }) {
  const who = describeWho(item, members);
  return (
    <li>
      <button
        type="button"
        className="item"
        onClick={onToggle}
        aria-label={`${item.name}, ${who}. ${item.done ? "In the cart. Return to list" : "Move to cart"}`}
      >
        <span className="check" aria-hidden="true">
          {item.done && <CheckIcon />}
        </span>
        <span className="item-name" dir="auto">
          {item.name}
        </span>
        <ItemBadges item={item} members={members} size={item.done ? 24 : 28} />
      </button>
    </li>
  );
}
