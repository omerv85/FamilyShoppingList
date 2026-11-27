import { Hono } from "hono";
import type { ConfigResponse, MeResponse, MyFamily } from "../shared/api";
import { MAX_DISPLAY_NAME, MAX_FAMILY_NAME } from "../shared/api";
import type { ColorKey } from "../shared/palette";
import { verifyGoogleIdToken } from "./google";
import { familyRoutes, inviteRoutes } from "./family";
import { listRoutes } from "./list";
import { createSession, endSession, requireUser } from "./session";
import type { AppEnv } from "./types";

const app = new Hono<AppEnv>().basePath("/api");

// Changes must come from our own pages: reject cross-site POST/PATCH/DELETE.
app.use("*", async (c, next) => {
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("Origin");
    if (!origin || new URL(origin).host !== new URL(c.req.url).host) {
      return c.json({ error: "bad_origin" }, 403);
    }
  }
  await next();
});

// Health check: confirms the Worker runs and the database schema is in place.
app.get("/health", async (c) => {
  const row = await c.env.DB.prepare(
    "SELECT COUNT(*) AS tables FROM sqlite_master WHERE type = 'table' AND name IN ('users','sessions','families','memberships','items','invites')",
  ).first<{ tables: number }>();
  return c.json({ ok: true, schemaTables: row?.tables ?? 0 });
});

app.get("/config", (c) => c.json<ConfigResponse>({ googleClientId: c.env.GOOGLE_CLIENT_ID }));

// ---------- Sign-in ----------

app.post("/auth/google", async (c) => {
  const body = await c.req.json<{ credential?: unknown }>().catch(() => ({}) as { credential?: unknown });
  if (typeof body.credential !== "string") return c.json({ error: "missing_credential" }, 400);

  let identity;
  try {
    identity = await verifyGoogleIdToken(body.credential, c.env.GOOGLE_CLIENT_ID);
  } catch {
    return c.json({ error: "invalid_token" }, 401);
  }

  const db = c.env.DB;
  const now = Date.now();
  const existing = await db.prepare("SELECT id FROM users WHERE google_sub = ?").bind(identity.sub).first<{ id: string }>();
  let userId: string;
  if (existing) {
    userId = existing.id;
    await db.prepare("UPDATE users SET email = ?, google_name = ? WHERE id = ?")
      .bind(identity.email, identity.name, userId)
      .run();
  } else {
    userId = crypto.randomUUID();
    await db.prepare("INSERT INTO users (id, google_sub, email, google_name, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(userId, identity.sub, identity.email, identity.name, now)
      .run();
  }

  await createSession(c, userId);
  return c.json({ ok: true });
});

app.post("/auth/logout", async (c) => {
  await endSession(c);
  return c.json({ ok: true });
});

// ---------- Me ----------

type FamilyRow = {
  id: string;
  name: string;
  display_name: string;
  color: ColorKey;
  admin_id: string;
};

async function loadMyFamily(db: D1Database, userId: string): Promise<MyFamily | null> {
  const row = await db
    .prepare(
      `SELECT f.id, f.name, m.display_name, m.color,
              (SELECT a.user_id FROM memberships a
                WHERE a.family_id = f.id AND a.left_at IS NULL
                ORDER BY a.joined_at, a.user_id LIMIT 1) AS admin_id
         FROM memberships m JOIN families f ON f.id = m.family_id
        WHERE m.user_id = ? AND m.left_at IS NULL`,
    )
    .bind(userId)
    .first<FamilyRow>();
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    isAdmin: row.admin_id === userId,
    me: { displayName: row.display_name, color: row.color },
  };
}

app.get("/me", requireUser, async (c) => {
  const user = c.get("user");
  return c.json<MeResponse>({ user, family: await loadMyFamily(c.env.DB, user.id) });
});

// ---------- Families ----------

// Start a new family list. The creator becomes its first (and so admin) member.
app.post("/families", requireUser, async (c) => {
  const user = c.get("user");
  const body = await c.req.json<{ name?: unknown }>().catch(() => ({}) as { name?: unknown });
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > MAX_FAMILY_NAME) return c.json({ error: "invalid_name" }, 400);

  const db = c.env.DB;
  if (await loadMyFamily(db, user.id)) return c.json({ error: "already_in_family" }, 409);

  const familyId = crypto.randomUUID();
  const now = Date.now();
  const displayName = (user.googleName || user.email.split("@")[0]).slice(0, MAX_DISPLAY_NAME);
  try {
    await db.batch([
      db.prepare("INSERT INTO families (id, name, version, created_at) VALUES (?, ?, 0, ?)").bind(familyId, name, now),
      db.prepare(
        "INSERT INTO memberships (family_id, user_id, display_name, color, joined_at) VALUES (?, ?, ?, 'orange', ?)",
      ).bind(familyId, user.id, displayName, now),
    ]);
  } catch (err) {
    // The one-family-per-user index rejects a second family started at the same moment.
    if (String(err).includes("UNIQUE")) return c.json({ error: "already_in_family" }, 409);
    throw err;
  }

  return c.json({ family: await loadMyFamily(db, user.id) }, 201);
});

// ---------- The list ----------

app.route("/list", listRoutes);

// ---------- Family, invites, profile ----------

app.route("/family", familyRoutes);
app.route("/invites", inviteRoutes);

app.notFound((c) => c.json({ error: "not_found" }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "server_error" }, 500);
});

export default app;
