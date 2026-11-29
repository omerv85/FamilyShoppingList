import { useCallback, useEffect, useRef, useState } from "react";
import type { Item, ItemOp, ListResponse, ListState } from "../shared/api";
import { api, ApiError } from "./api";

const POLL_MS = 5000;
const MAX_HISTORY = 30;

// One undoable user action: the ops that do it and the ops that reverse it.
type HistoryEntry = { forward: ItemOp[]; backward: ItemOp[] };

// Applies ops to a local copy, the same way the server does (so the UI updates instantly).
// True if `res` is an older copy of the list than `current`.
const isOlder = (res: ListState, current: ListState | null) => !!current && res.version < current.version;

function applyOps(state: ListState, ops: ItemOp[], myId: string): ListState {
  let items = state.items;
  const now = Date.now();
  for (const op of ops) {
    if (op.op === "delete") {
      items = items.filter((i) => i.id !== op.id);
      continue;
    }
    if (op.op === "move") {
      items = items.map((i) => (i.id === op.id ? { ...i, position: op.position } : i));
      continue;
    }
    const existing = items.find((i) => i.id === op.id);
    if (existing) {
      items = items.map((i) =>
        i.id === op.id
          ? { ...i, name: op.name, done: op.done, updatedBy: myId, updatedAt: now, position: op.position ?? i.position }
          : i,
      );
    } else {
      const created: Item = {
        id: op.id,
        name: op.name,
        done: op.done,
        addedBy: op.addedBy ?? myId,
        updatedBy: myId,
        createdAt: op.createdAt ?? now,
        updatedAt: now,
        position: op.position ?? Math.max(0, ...items.map((i) => i.position)) + 1,
      };
      items = [created, ...items];
    }
  }
  return { ...state, items };
}

// Upsert op that writes `item` back exactly as it is (used to undo/redo).
function restoreOp(item: Item, changes: Partial<Pick<Item, "done" | "name">> = {}): ItemOp {
  return {
    op: "upsert",
    id: item.id,
    name: changes.name ?? item.name,
    done: changes.done ?? item.done,
    addedBy: item.addedBy,
    createdAt: item.createdAt,
    position: item.position,
  };
}

// Sort order for "In the list": manual position, newest first on ties.
export function byPosition(a: Item, b: Item) {
  return a.position - b.position || b.createdAt - a.createdAt;
}

/**
 * The family's list, kept in sync with the server:
 * - changes show immediately, then are sent in order (last write wins on the server)
 * - every 5 s while the app is visible, asks the server whether the version changed
 * - undo/redo history lives only in memory
 */
export function useFamilyList(myId: string, onLostFamily: () => void) {
  const [state, setState] = useState<ListState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [past, setPast] = useState<HistoryEntry[]>([]);
  const [future, setFuture] = useState<HistoryEntry[]>([]);

  const stateRef = useRef<ListState | null>(null);
  stateRef.current = state;
  const localChanges = useRef(0); // bumps on every local change; stale server answers are ignored
  const pending = useRef(0); // changes sent but not yet answered
  const queue = useRef<Promise<void>>(Promise.resolve());

  const handleAuthError = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        onLostFamily();
        return true;
      }
      return false;
    },
    [onLostFamily],
  );

  const refresh = useCallback(
    async (full = false) => {
      const startedAt = localChanges.current;
      const since = !full && stateRef.current ? stateRef.current.version : -1;
      try {
        const res = await api<ListResponse>(`/list?since=${since}`);
        // A local change happened while we waited: our copy is newer, keep it.
        if (localChanges.current !== startedAt || pending.current > 0) return;
        // An answer older than what we already show (requests can finish out of order) would
        // briefly undo a change on screen; skip it.
        if (!("unchanged" in res) && (full || !isOlder(res, stateRef.current))) setState(res);
        setError(null);
      } catch (e) {
        if (!handleAuthError(e) && !stateRef.current) setError("Can't load the list. Check your connection.");
      }
    },
    [handleAuthError],
  );

  // Show the change now, send it in the background.
  const send = useCallback(
    (ops: ItemOp[]) => {
      localChanges.current++;
      pending.current++;
      setState((s) => (s ? applyOps(s, ops, myId) : s));
      const changeNo = localChanges.current;
      queue.current = queue.current.then(async () => {
        let failed = false;
        try {
          const res = await api<ListState>("/list/ops", { body: { ops } });
          // Only take the server's copy if nothing newer happened locally meanwhile.
          if (pending.current === 1 && localChanges.current === changeNo && !isOlder(res, stateRef.current)) setState(res);
          setError(null);
        } catch (e) {
          failed = true;
          if (!handleAuthError(e)) setError("Couldn't save your last change. Check your connection.");
        } finally {
          pending.current--;
          if (failed && pending.current === 0) void refresh(true);
        }
      });
    },
    [myId, handleAuthError, refresh],
  );

  const perform = useCallback(
    (entry: HistoryEntry) => {
      send(entry.forward);
      setPast((p) => [...p, entry].slice(-MAX_HISTORY));
      setFuture([]);
    },
    [send],
  );

  const undo = useCallback(() => {
    const entry = past[past.length - 1];
    if (!entry) return;
    send(entry.backward);
    setPast(past.slice(0, -1));
    setFuture([entry, ...future]);
  }, [past, future, send]);

  const redo = useCallback(() => {
    const entry = future[0];
    if (!entry) return;
    send(entry.forward);
    setFuture(future.slice(1));
    setPast([...past, entry].slice(-MAX_HISTORY));
  }, [past, future, send]);

  const addItem = useCallback(
    (name: string) => {
      const id = crypto.randomUUID();
      // New items go to the bottom of the list (where the "Add an item…" row is).
      const items = stateRef.current?.items ?? [];
      const bottom = items.length ? Math.max(...items.map((i) => i.position)) : 0;
      const add: ItemOp = { op: "upsert", id, name, done: false, addedBy: myId, createdAt: Date.now(), position: bottom + 1 };
      perform({ forward: [add], backward: [{ op: "delete", id }] });
    },
    [myId, perform],
  );

  const toggleItem = useCallback(
    (item: Item) => perform({ forward: [restoreOp(item, { done: !item.done })], backward: [restoreOp(item)] }),
    [perform],
  );

  const renameItem = useCallback(
    (item: Item, name: string) => {
      if (name === item.name) return;
      perform({ forward: [restoreOp(item, { name })], backward: [restoreOp(item)] });
    },
    [perform],
  );

  const deleteItem = useCallback(
    (item: Item) => perform({ forward: [{ op: "delete", id: item.id }], backward: [restoreOp(item)] }),
    [perform],
  );

  const moveItem = useCallback(
    (item: Item, position: number) => {
      if (position === item.position) return;
      perform({
        forward: [{ op: "move", id: item.id, position }],
        backward: [{ op: "move", id: item.id, position: item.position }],
      });
    },
    [perform],
  );

  const emptyCart = useCallback(() => {
    const cart = stateRef.current?.items.filter((i) => i.done) ?? [];
    if (cart.length === 0) return;
    perform({
      forward: cart.map((i) => ({ op: "delete", id: i.id })),
      backward: cart.map((i) => restoreOp(i)),
    });
  }, [perform]);

  // First load, then poll while visible; refresh right away when the app comes back to the front.
  useEffect(() => {
    void refresh(true);
    const tick = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
    };
  }, [refresh]);

  return {
    state,
    error,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    undo,
    redo,
    addItem,
    toggleItem,
    renameItem,
    deleteItem,
    moveItem,
    emptyCart,
    refresh,
  };
}

export type FamilyList = ReturnType<typeof useFamilyList>;
