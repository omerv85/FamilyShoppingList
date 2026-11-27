import { Hono, type MiddlewareHandler } from "hono";
import type { Item, ItemOp, ListResponse, ListState, Member } from "../shared/api";
import { MAX_ITEM_NAME, MAX_OPS_PER_REQUEST } from "../shared/api";
import type { ColorKey } from "../shared/palette";
import { requireUser } from "./session";
import type { AppEnv } from "./types";

// Rejects with 403 unless the signed-in user is a current member of a family; sets c.get("familyId").
export const requireMember: MiddlewareHandler<AppEnv> = async (c, next) => {
  const row = await c.env.DB.prepare("SELECT family_id FROM memberships WHERE user_id = ? AND left_at IS NULL")
    .bind(c.get("user").id)
    .first<{ family_id: string }>();
  if (!row) return c.json({ error: "no_family" }, 403);
  c.set("familyId", row.family_id);
  await next();
};

type MemberRow = {
  user_id: string;
  display_name: string;
  color: ColorKey;
  joined_at: number;
  left_at: number | null;
};

type ItemRow = {
  id: string;
  name: string;
  done: number;
  added_by: string;
  updated_by: string;
  created_at: number;
  updated_at: number;
  position: number;
};

export async function loadListState(db: D1Database, familyId: string): Promise<ListState> {
  const [family, members, items] = await db.batch([
    db.prepare("SELECT version FROM families WHERE id = ?").bind(familyId),
    db.prepare(
      "SELECT user_id, display_name, color, joined_at, left_at FROM memberships WHERE family_id = ? ORDER BY joined_at, user_id",
    ).bind(familyId),
    db.prepare(
      "SELECT id, name, done, added_by, updated_by, created_at, updated_at, position FROM items WHERE family_id = ? ORDER BY position, created_at DESC",
    ).bind(familyId),
  ]);

  const memberRows = members.results as MemberRow[];
  // Admin = the current member who joined earliest (rows are already in join order).
  const adminId = memberRows.find((m) => m.left_at === null)?.user_id;

  return {
    version: (family.results[0] as { version: number } | undefined)?.version ?? 0,
    members: memberRows.map<Member>((m) => ({
      userId: m.user_id,
      displayName: m.display_name,
      color: m.color,
      joinedAt: m.joined_at,
      left: m.left_at !== null,
      isAdmin: m.user_id === adminId,
    })),
    items: (items.results as ItemRow[]).map<Item>((i) => ({
      id: i.id,
      name: i.name,
      done: i.done === 1,
      addedBy: i.added_by,
      updatedBy: i.updated_by,
      createdAt: i.created_at,
      updatedAt: i.updated_at,
      position: i.position,
    })),
  };
}

const ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

// Returns the ops if they're well-formed, otherwise null.
function parseOps(input: unknown): ItemOp[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_OPS_PER_REQUEST) return null;
  const ops: ItemOp[] = [];
  for (const raw of input) {
    if (typeof raw !== "object" || raw === null) return null;
    const o = raw as Record<string, unknown>;
    if (typeof o.id !== "string" || !ID_PATTERN.test(o.id)) return null;
    const isPosition = (v: unknown) => typeof v === "number" && Number.isFinite(v);
    if (o.op === "delete") {
      ops.push({ op: "delete", id: o.id });
    } else if (o.op === "move") {
      if (!isPosition(o.position)) return null;
      ops.push({ op: "move", id: o.id, position: o.position as number });
    } else if (o.op === "upsert") {
      const name = typeof o.name === "string" ? o.name.trim() : "";
      if (!name || name.length > MAX_ITEM_NAME || typeof o.done !== "boolean") return null;
      if (o.addedBy !== undefined && typeof o.addedBy !== "string") return null;
      if (o.createdAt !== undefined && !isPosition(o.createdAt)) return null;
      if (o.position !== undefined && !isPosition(o.position)) return null;
      ops.push({
        op: "upsert",
        id: o.id,
        name,
        done: o.done,
        addedBy: o.addedBy as string | undefined,
        createdAt: o.createdAt as number | undefined,
        position: o.position as number | undefined,
      });
    } else {
      return null;
    }
  }
  return ops;
}

export const listRoutes = new Hono<AppEnv>();

listRoutes.use("*", requireUser, requireMember);

// The whole list, or `unchanged` if the family's version still equals `since`.
listRoutes.get("/", async (c) => {
  const db = c.env.DB;
  const familyId = c.get("familyId");
  const since = Number(c.req.query("since"));
  if (Number.isInteger(since)) {
    const row = await db.prepare("SELECT version FROM families WHERE id = ?").bind(familyId).first<{ version: number }>();
    if (row && row.version === since) return c.json<ListResponse>({ version: row.version, unchanged: true });
  }
  return c.json<ListResponse>(await loadListState(db, familyId));
});

// Apply item changes atomically (last write wins), bump the version, return the new state.
listRoutes.post("/ops", async (c) => {
  const db = c.env.DB;
  const familyId = c.get("familyId");
  const userId = c.get("user").id;
  const body = await c.req.json<{ ops?: unknown }>().catch(() => ({}) as { ops?: unknown });
  const ops = parseOps(body.ops);
  if (!ops) return c.json({ error: "invalid_ops" }, 400);

  // `addedBy` may name anyone who is or was in this family (undo restores their items).
  const everMembers = new Set(
    (
      await db.prepare("SELECT user_id FROM memberships WHERE family_id = ?").bind(familyId).all<{ user_id: string }>()
    ).results.map((r) => r.user_id),
  );

  const now = Date.now();
  const statements = ops.map((op) => {
    if (op.op === "delete") {
      return db.prepare("DELETE FROM items WHERE id = ? AND family_id = ?").bind(op.id, familyId);
    }
    if (op.op === "move") {
      return db.prepare("UPDATE items SET position = ? WHERE id = ? AND family_id = ?").bind(op.position, op.id, familyId);
    }
    const addedBy = op.addedBy && everMembers.has(op.addedBy) ? op.addedBy : userId;
    const createdAt = op.createdAt && op.createdAt <= now ? op.createdAt : now;
    // On conflict only update rows of this family, so an id from another family can't be touched.
    // A new item without a position goes to the bottom of the list.
    return db
      .prepare(
        `INSERT INTO items (id, family_id, name, done, added_by, updated_by, created_at, updated_at, position)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8,
                 COALESCE(?9, (SELECT COALESCE(MAX(position), 0) + 1 FROM items WHERE family_id = ?2)))
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name, done = excluded.done,
           updated_by = excluded.updated_by, updated_at = excluded.updated_at,
           position = COALESCE(?10, items.position)
         WHERE items.family_id = excluded.family_id`,
      )
      .bind(op.id, familyId, op.name, op.done ? 1 : 0, addedBy, userId, createdAt, now, op.position ?? null, op.position ?? null);
  });
  statements.push(db.prepare("UPDATE families SET version = version + 1 WHERE id = ?").bind(familyId));
  await db.batch(statements);

  return c.json<ListState>(await loadListState(db, familyId));
});
