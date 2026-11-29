import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

// "  Milk   3% " and "milk 3%" count as the same item.
const normalizeName = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleLowerCase();
import type { Member, MyFamily } from "../../shared/api";
import { MAX_ITEM_NAME } from "../../shared/api";
import { PALETTE } from "../../shared/palette";
import { InstallPrompt } from "../components/InstallPrompt";
import { ItemList, reducedMotion } from "../components/ItemRows";
import { MemberBadge } from "../components/MemberBadge";
import {
  CheckIcon,
  ChevronDownIcon,
  FunnelIcon,
  GripIcon,
  PeopleIcon,
  PlusIcon,
  RedoIcon,
  TrashIcon,
  UndoIcon,
} from "../icons";
import { byPosition, type FamilyList } from "../useFamilyList";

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
  const cartRef = useRef<HTMLElement>(null);
  const [clearing, setClearing] = useState(false);
  // After the list's first show, a cart that appears (its first item) animates in.
  const listShown = useRef(false);
  useEffect(() => {
    if (state) listShown.current = true;
  }, [state]);

  // Empty cart: the rows slide away one after another, then the items are deleted.
  function emptyCart() {
    if (clearing) return;
    const rows = [...(cartRef.current?.querySelectorAll<HTMLElement>(".row") ?? [])];
    if (reducedMotion() || rows.length === 0) return list.emptyCart();
    setClearing(true);
    const anims = rows.map((row, i) =>
      row.animate(
        [
          { opacity: 1, transform: "translateX(0)" },
          { opacity: 0, transform: "translateX(48px)" },
        ],
        { duration: 220, delay: Math.min(i, 8) * 35, easing: "ease-in", fill: "forwards" },
      ),
    );
    // Animations pause while the page is hidden, so a timer makes sure the cart still empties.
    const timeout = new Promise((r) => window.setTimeout(r, 700));
    void Promise.race([Promise.allSettled(anims.map((a) => a.finished)), timeout]).then(() => {
      setClearing(false);
      list.emptyCart();
    });
  }
  const [menuOpen, setMenuOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dupHint, setDupHint] = useState<string | null>(null);
  const [dupId, setDupId] = useState<string | null>(null);
  const addRowRef = useRef<HTMLFormElement>(null);
  const dupTimer = useRef<number | null>(null);
  useEffect(() => () => window.clearTimeout(dupTimer.current ?? undefined), []);

  function showDuplicate(id: string) {
    // Short enough to fit beside the typed text; the matching row flashes to show which one.
    setDupHint("Already on the list");
    setDupId(id);
    // Shake the add row (without re-rendering it, so the keyboard stays open) and buzz the phone.
    addRowRef.current?.animate(
      [
        { transform: "translateX(0)" },
        { transform: "translateX(-8px)" },
        { transform: "translateX(7px)" },
        { transform: "translateX(-5px)" },
        { transform: "translateX(3px)" },
        { transform: "translateX(0)" },
      ],
      { duration: 380, easing: "ease-in-out" },
    );
    navigator.vibrate?.([30, 50, 30]);
    inputRef.current?.focus();
    window.clearTimeout(dupTimer.current ?? undefined);
    dupTimer.current = window.setTimeout(() => {
      setDupHint(null);
      setDupId(null);
    }, 2000);
  }
  const inputRef = useRef<HTMLInputElement>(null);

  const members = useMemo(() => new Map((state?.members ?? []).map((m) => [m.userId, m])), [state?.members]);
  const currentMembers = useMemo(() => (state?.members ?? []).filter((m) => !m.left), [state?.members]);
  const me: Member | undefined = members.get(myId);
  const myColor = PALETTE[me?.color ?? family.me.color];

  // The filter only applies to items still to get; the cart always shows everything.
  const activeFilter = filter !== "all" && members.get(filter) && !members.get(filter)!.left ? filter : "all";
  const items = state?.items ?? [];
  const toGet = items.filter((i) => !i.done && (activeFilter === "all" || i.addedBy === activeFilter)).sort(byPosition);
  const cart = items.filter((i) => i.done).sort((a, b) => b.updatedAt - a.updatedAt);
  const filterMember = activeFilter === "all" ? undefined : members.get(activeFilter);

  function submit(e: FormEvent) {
    e.preventDefault();
    const name = draft.trim();
    if (!name) return;
    // Duplicate check: same name (ignoring case and extra spaces) already in "In the list".
    const key = normalizeName(name);
    const dup = items.find((i) => !i.done && normalizeName(i.name) === key);
    if (dup) {
      showDuplicate(dup.id);
      return;
    }
    list.addItem(name);
    setDraft("");
    inputRef.current?.focus();
    // The new item lands just above this row; keep the row in view for the next one.
    requestAnimationFrame(() => inputRef.current?.scrollIntoView({ block: "nearest" }));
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
            {toGet.length === 0 && items.length > 0 && (
              <p className="list-note">
                {filterMember ? `Nothing left that ${filterMember.displayName} added.` : "All done. Nothing left to get."}
              </p>
            )}
            <ItemList
              items={toGet}
              members={members}
              editingId={editingId}
              setEditingId={setEditingId}
              onToggle={list.toggleItem}
              onRename={list.renameItem}
              onDelete={list.deleteItem}
              onMove={list.moveItem}
              highlightId={dupId}
              footer={
                <form ref={addRowRef} className="add-row" onSubmit={submit}>
                  <span className="add-icon" aria-hidden="true">
                    <PlusIcon size={16} strokeWidth={2.5} />
                  </span>
                  <input
                    ref={inputRef}
                    type="text"
                    dir="auto"
                    value={draft}
                    maxLength={MAX_ITEM_NAME}
                    placeholder="Add an item…"
                    aria-label="Add an item to the list"
                    enterKeyHint="done"
                    autoComplete="off"
                    onChange={(e) => {
                      setDraft(e.target.value);
                      setDupHint(null);
                      setDupId(null);
                    }}
                  />
                  {dupHint && (
                    <span className="dup-hint" role="status">
                      {dupHint}
                    </span>
                  )}
                  {draft.trim() && (
                    <button
                      type="submit"
                      className="icon-button save"
                      aria-label="Add to list"
                      onPointerDown={(e) => e.preventDefault()}
                      onMouseDown={(e) => e.preventDefault()}
                    >
                      <CheckIcon size={20} strokeWidth={2.5} />
                    </button>
                  )}
                </form>
              }
            />
            {toGet.length > 0 && (
              <p className="list-tip">
                Tap <span className="tip-circle" aria-label="the circle" /> to put an item in the cart, tap its name to edit it. Drag <GripIcon size={14} /> to reorder.
              </p>
            )}

            {cart.length > 0 && (
              <section className="cart" ref={cartRef}>
                <div className="cart-header">
                  <h2 className="section-label">In the cart · {cart.length}</h2>
                  <button type="button" className="text-button" onClick={emptyCart} disabled={clearing}>
                    <TrashIcon />
                    Empty cart
                  </button>
                </div>
                <ItemList
                  className="in-cart"
                  animateOnMount={listShown.current}
                  items={cart}
                  members={members}
                  editingId={editingId}
                  setEditingId={setEditingId}
                  onToggle={list.toggleItem}
                  onRename={list.renameItem}
                  onDelete={list.deleteItem}
                />
              </section>
            )}
          </>
        )}
      </main>

      {list.error && state ? (
        <p className="toast" role="alert">
          {list.error}
        </p>
      ) : (
        <InstallPrompt />
      )}

    </div>
  );
}

