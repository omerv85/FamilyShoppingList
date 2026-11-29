import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import type { Item, Member } from "../../shared/api";
import { MAX_ITEM_NAME } from "../../shared/api";
import { CheckIcon, GripIcon, TrashIcon } from "../icons";
import { describeWho, ItemBadges } from "./MemberBadge";

// When each item last glowed, so a row that re-renders, remounts or briefly bounces (a late
// server answer) never glows twice in a row.
const lastGlow = new Map<string, number>();
const GLOW_GAP_MS = 1000;

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type RowProps = {
  item: Item;
  members: Map<string, Member>;
  onToggle: () => void;
  onEdit: () => void;
  leaving?: boolean; // on its way to the cart (or back): show the circle in its new state
};

// The circle moves the item to the cart (or back to the list); tapping the text edits it.
export function ItemRow({ item, members, onToggle, onEdit, leaving = false }: RowProps) {
  const who = describeWho(item, members);
  const ticked = item.done !== leaving;
  return (
    <div className="item">
      <button
        type="button"
        className="check-button"
        onClick={onToggle}
        aria-label={item.done ? `Return ${item.name} to the list` : `Move ${item.name} to the cart`}
      >
        <span className={`check ${ticked ? "ticked" : "unticked"}`} aria-hidden="true">
          {ticked && <CheckIcon />}
        </span>
      </button>
      <button type="button" className="item-text" onClick={onEdit} aria-label={`${item.name}, ${who}. Tap to edit`}>
        <span className="item-name" dir="auto">
          {item.name}
        </span>
        <ItemBadges item={item} members={members} size={item.done ? 22 : 24} />
      </button>
    </div>
  );
}

type EditProps = {
  item: Item;
  onSave: (name: string) => void;
  onDelete: () => void;
  onCancel: () => void;
};

// Inline editor: Enter or tapping outside saves, Escape cancels, trash deletes the item.
export function EditRow({ item, onSave, onDelete, onCancel }: EditProps) {
  const [text, setText] = useState(item.name);
  const formRef = useRef<HTMLFormElement>(null);
  const done = useRef(false);
  const valid = text.trim().length > 0;

  const finish = (action: () => void) => {
    if (done.current) return;
    done.current = true;
    action();
  };
  const save = () => finish(() => (valid ? onSave(text.trim()) : onCancel()));
  // Keep focus in the input when tapping the buttons (Safari doesn't focus buttons, so blur would fire first).
  const keepFocus = (e: React.SyntheticEvent) => e.preventDefault();

  // A tap anywhere outside the row saves and closes the editor. That tap does nothing else (it
  // doesn't tick or open another row). Listening for it directly also covers iPhones, where
  // tapping a button or plain text doesn't take focus from the input, so blur never fires.
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    let swallowUntil = 0;
    const swallowClick = (e: MouseEvent) => {
      if (Date.now() > swallowUntil) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (formRef.current?.contains(e.target as Node)) return;
      swallowUntil = Date.now() + 1000;
      saveRef.current();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("click", swallowClick, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      // Keep eating the click that belongs to the tap which closed the editor.
      window.setTimeout(() => document.removeEventListener("click", swallowClick, true), 1000);
    };
  }, []);

  return (
    <form
      ref={formRef}
      className="edit-row"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      onBlur={(e) => {
        if (!formRef.current?.contains(e.relatedTarget as Node | null)) save();
      }}
    >
      <input
        autoFocus
        type="text"
        dir="auto"
        value={text}
        maxLength={MAX_ITEM_NAME}
        aria-label="Item name"
        enterKeyHint="done"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            finish(onCancel);
          }
        }}
      />
      <button
        type="button"
        className="icon-button danger"
        aria-label="Delete item"
        onPointerDown={keepFocus}
        onMouseDown={keepFocus}
        onClick={() => finish(onDelete)}
      >
        <TrashIcon size={20} />
      </button>
      <button
        type="submit"
        className="icon-button save"
        aria-label="Save"
        disabled={!valid}
        onPointerDown={keepFocus}
        onMouseDown={keepFocus}
      >
        <CheckIcon size={20} strokeWidth={2.5} />
      </button>
    </form>
  );
}

type ListProps = {
  items: Item[]; // already sorted
  members: Map<string, Member>;
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  onToggle: (item: Item) => void;
  onRename: (item: Item, name: string) => void;
  onDelete: (item: Item) => void;
  onMove?: (item: Item, position: number) => void; // omit to disable dragging (cart)
  className?: string;
  footer?: ReactNode; // extra last row (the "Add an item…" row)
  highlightId?: string | null; // briefly flash this row (e.g. the duplicate of what was typed)
  animateOnMount?: boolean; // the rows present on first show also drop in (the cart's first item)
};

type DragState = { id: string; from: number; over: number; dy: number; height: number };
type DragTrack = {
  id: string;
  from: number;
  startY: number;
  startScroll: number;
  mids: number[]; // row centers in page coordinates
  height: number;
  lastY: number;
  raf: number | null;
};

// A list of item rows. With `onMove`, each row gets a grip handle to drag it to a new place.
export function ItemList({
  items,
  members,
  editingId,
  setEditingId,
  onToggle,
  onRename,
  onDelete,
  onMove,
  className = "",
  footer,
  highlightId,
  animateOnMount = false,
}: ListProps) {
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const track = useRef<DragTrack | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());

  // Ticking: the circle fills, the row slides out and folds away, then the item actually moves.
  const toggle = (item: Item) => {
    const el = rowRefs.current.get(item.id);
    if (leaving.has(item.id)) return;
    if (!el || reducedMotion()) return onToggle(item);
    setLeaving((s) => new Set(s).add(item.id));
    // Stop a glow that is still playing, so only the slide-out runs on this row.
    for (const a of el.getAnimations()) a.cancel();
    const h = el.getBoundingClientRect().height;
    el.style.overflow = "hidden";
    const anim = el.animate(
      [
        { opacity: 1, transform: "translateX(0)", height: `${h}px` },
        { opacity: 1, transform: "translateX(0)", height: `${h}px`, offset: 0.3 },
        { opacity: 0, transform: `translateX(${item.done ? -28 : 28}px)`, height: `${h}px`, offset: 0.7 },
        { opacity: 0, transform: `translateX(${item.done ? -28 : 28}px)`, height: "0px" },
      ],
      { duration: 280, easing: "ease-in", fill: "forwards" },
    );
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      setLeaving((s) => {
        const n = new Set(s);
        n.delete(item.id);
        return n;
      });
      onToggle(item);
    };
    anim.onfinish = done;
    anim.oncancel = done;
    // Animations pause while the page is hidden; never let that hold up the change itself.
    window.setTimeout(done, 450);
  };

  // Rows that newly appear (moved here, added, restored by undo or by someone else) drop in.
  const seen = useRef<Set<string> | null>(animateOnMount ? new Set() : null);
  useLayoutEffect(() => {
    const ids = new Set(items.map((i) => i.id));
    const before = seen.current;
    seen.current = ids;
    if (!before || reducedMotion()) return; // not on first show
    const added = [...ids].filter((id) => !before.has(id));
    if (added.length > 3) return; // a filter change or a big sync, not an item moving
    const now = Date.now();
    for (const id of added) {
      const el = rowRefs.current.get(id);
      if (!el) continue;
      // Every arrival fades in; only the first one within a second also glows yellow, so an
      // item tapped in and out quickly (or bounced by a late server answer) glows just once.
      const glow = now - (lastGlow.get(id) ?? 0) >= GLOW_GAP_MS;
      if (glow) lastGlow.set(id, now);
      const yellow = (a: number) => (glow ? `rgba(250, 204, 21, ${a})` : "rgba(250, 204, 21, 0)");
      el.animate(
        [
          { opacity: 0, transform: "translateY(-8px)", backgroundColor: yellow(0.28) },
          { opacity: 1, transform: "translateY(0)", backgroundColor: yellow(0.28), offset: 0.4 },
          { opacity: 1, transform: "translateY(0)", backgroundColor: yellow(0) },
        ],
        { duration: glow ? 450 : 200, easing: "ease-out" },
      );
    }
  }, [items]);

  const measure = (t: DragTrack) => {
    const dy = t.lastY - t.startY + (window.scrollY - t.startScroll);
    const center = t.mids[t.from] + dy;
    let over = t.from;
    for (let i = t.from + 1; i < t.mids.length; i++) if (center > t.mids[i]) over = i;
    for (let i = t.from - 1; i >= 0; i--) if (center < t.mids[i]) over = i;
    return { dy, over };
  };

  const update = () => {
    const t = track.current;
    if (!t) return;
    const { dy, over } = measure(t);
    setDrag((d) => (d ? { ...d, dy, over } : d));
  };

  // While dragging near the top or bottom edge, scroll the page.
  const autoScroll = () => {
    const t = track.current;
    if (!t) return;
    const topEdge = 150;
    const bottomEdge = window.innerHeight - 120;
    let v = 0;
    if (t.lastY < topEdge) v = -Math.min(14, (topEdge - t.lastY) / 4);
    else if (t.lastY > bottomEdge) v = Math.min(14, (t.lastY - bottomEdge) / 4);
    if (v) {
      window.scrollBy(0, v);
      update();
    }
    t.raf = requestAnimationFrame(autoScroll);
  };

  const startDrag = (e: ReactPointerEvent<HTMLButtonElement>, item: Item, index: number) => {
    if (!onMove || editingId) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const mids = items.map((i) => {
      const r = rowRefs.current.get(i.id)!.getBoundingClientRect();
      return r.top + window.scrollY + r.height / 2;
    });
    const height = rowRefs.current.get(item.id)!.getBoundingClientRect().height;
    track.current = { id: item.id, from: index, startY: e.clientY, startScroll: window.scrollY, mids, height, lastY: e.clientY, raf: null };
    setDrag({ id: item.id, from: index, over: index, dy: 0, height });
    navigator.vibrate?.(10);
    track.current.raf = requestAnimationFrame(autoScroll);
  };

  const endDrag = (commit: boolean) => {
    const t = track.current;
    if (!t) return;
    if (t.raf !== null) cancelAnimationFrame(t.raf);
    track.current = null;
    setDrag(null);
    if (!commit || !onMove) return;
    const { over } = measure(t);
    if (over === t.from) return;
    const moved = items[t.from];
    const rest = items.filter((i) => i.id !== t.id);
    const prev = rest[over - 1];
    const next = rest[over];
    const position = prev && next ? (prev.position + next.position) / 2 : prev ? prev.position + 1 : next ? next.position - 1 : 0;
    onMove(moved, position);
  };

  const rowStyle = (index: number): CSSProperties | undefined => {
    if (!drag) return undefined;
    if (index === drag.from) return { transform: `translateY(${drag.dy}px)`, zIndex: 2, position: "relative" };
    if (drag.from < drag.over && index > drag.from && index <= drag.over) return { transform: `translateY(${-drag.height}px)` };
    if (drag.over < drag.from && index >= drag.over && index < drag.from) return { transform: `translateY(${drag.height}px)` };
    return { transform: "translateY(0)" };
  };

  return (
    <ul className={`items ${className}${drag ? " dragging" : ""}`}>
      {items.map((item, index) => (
        <li
          key={item.id}
          ref={(el) => {
            if (el) rowRefs.current.set(item.id, el);
            else rowRefs.current.delete(item.id);
          }}
          className={`row${drag?.id === item.id ? " lifted" : ""}${highlightId === item.id ? " flash" : ""}`}
          style={rowStyle(index)}
        >
          {editingId === item.id ? (
            <EditRow
              item={item}
              onSave={(name) => {
                setEditingId(null);
                onRename(item, name);
              }}
              onDelete={() => {
                setEditingId(null);
                onDelete(item);
              }}
              onCancel={() => setEditingId(null)}
            />
          ) : (
            <>
              <ItemRow
                item={item}
                members={members}
                leaving={leaving.has(item.id)}
                onToggle={() => toggle(item)}
                onEdit={() => setEditingId(item.id)}
              />
              {onMove && (
                <button
                  type="button"
                  className="grip"
                  aria-label={`Drag to reorder ${item.name}`}
                  onPointerDown={(e) => startDrag(e, item, index)}
                  onPointerMove={(e) => {
                    if (track.current) {
                      track.current.lastY = e.clientY;
                      update();
                    }
                  }}
                  onPointerUp={() => endDrag(true)}
                  onPointerCancel={() => endDrag(false)}
                  onContextMenu={(e) => e.preventDefault()}
                  onKeyDown={(e) => {
                    // Keyboard: arrow keys move the item one place up or down.
                    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                    e.preventDefault();
                    const target = e.key === "ArrowUp" ? index - 1 : index + 1;
                    if (target < 0 || target >= items.length) return;
                    const rest = items.filter((i) => i.id !== item.id);
                    const prev = rest[target - 1];
                    const next = rest[target];
                    onMove(
                      item,
                      prev && next ? (prev.position + next.position) / 2 : prev ? prev.position + 1 : next!.position - 1,
                    );
                  }}
                >
                  <GripIcon />
                </button>
              )}
            </>
          )}
        </li>
      ))}
      {footer && <li className="row footer-row">{footer}</li>}
    </ul>
  );
}
