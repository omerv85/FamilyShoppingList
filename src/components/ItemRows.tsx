import {
  useEffect,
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

const LONG_PRESS_MS = 500;

// Press-and-hold detection. `fired` tells the click handler to ignore the click that follows.
function useLongPress(onLongPress: () => void) {
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);

  const clear = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);

  return {
    fired,
    handlers: {
      onPointerDown: (e: ReactPointerEvent) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        fired.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        clear();
        timer.current = window.setTimeout(() => {
          timer.current = null;
          fired.current = true;
          navigator.vibrate?.(15);
          onLongPress();
        }, LONG_PRESS_MS);
      },
      onPointerMove: (e: ReactPointerEvent) => {
        // Moving the finger (scrolling) cancels the long press.
        if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) clear();
      },
      onPointerUp: clear,
      onPointerCancel: clear,
      onPointerLeave: clear,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    },
  };
}

type RowProps = {
  item: Item;
  members: Map<string, Member>;
  onToggle: () => void;
  onEdit: () => void;
};

// Tap = move to cart / back to the list. Press and hold = edit.
export function ItemButton({ item, members, onToggle, onEdit }: RowProps) {
  const { fired, handlers } = useLongPress(onEdit);
  const who = describeWho(item, members);
  return (
    <button
      type="button"
      className="item"
      {...handlers}
      onClick={() => {
        if (fired.current) {
          fired.current = false;
          return;
        }
        onToggle();
      }}
      aria-label={`${item.name}, ${who}. ${item.done ? "In the cart. Tap to return to list" : "Tap to move to cart"}. Press and hold to edit`}
    >
      <span className="check" aria-hidden="true">
        {item.done && <CheckIcon />}
      </span>
      <span className="item-name" dir="auto">
        {item.name}
      </span>
      <ItemBadges item={item} members={members} size={item.done ? 22 : 24} />
    </button>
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
}: ListProps) {
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const track = useRef<DragTrack | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);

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
              <ItemButton item={item} members={members} onToggle={() => onToggle(item)} onEdit={() => setEditingId(item.id)} />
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
