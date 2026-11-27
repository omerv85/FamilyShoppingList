import { Hono, type Context } from "hono";
import type { InvitePreview, InviteResponse, ProfileInput } from "../shared/api";
import { INVITE_TTL_DAYS, MAX_DISPLAY_NAME } from "../shared/api";
import { isColorKey, type ColorKey } from "../shared/palette";
import { requireMember } from "./list";
import { requireUser } from "./session";
import type { AppEnv } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// The admin is the current member who joined earliest.
export async function adminOf(db: D1Database, familyId: string): Promise<string | null> {
  const row = await db
    .prepare(
      "SELECT user_id FROM memberships WHERE family_id = ? AND left_at IS NULL ORDER BY joined_at, user_id LIMIT 1",
    )
    .bind(familyId)
    .first<{ user_id: string }>();
  return row?.user_id ?? null;
}

// Validates { displayName, color } from a request body.
export function parseProfile(body: unknown): ProfileInput | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  const displayName = typeof b.displayName === "string" ? b.displayName.trim() : "";
  if (!displayName || displayName.length > MAX_DISPLAY_NAME || !isColorKey(b.color)) return null;
  return { displayName, color: b.color };
}

async function requireAdmin(c: Context<AppEnv>): Promise<Response | null> {
  if ((await adminOf(c.env.DB, c.get("familyId"))) !== c.get("user").id) {
    return c.json({ error: "not_admin" }, 403);
  }
  return null;
}

// ---------- /api/family (members of a family) ----------

export const familyRoutes = new Hono<AppEnv>();
familyRoutes.use("*", requireUser, requireMember);

// The family's current invite link (admin only).
familyRoutes.get("/invite", async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const row = await c.env.DB.prepare("SELECT token, expires_at FROM invites WHERE family_id = ? AND expires_at > ?")
    .bind(c.get("familyId"), Date.now())
    .first<{ token: string; expires_at: number }>();
  return c.json<InviteResponse>({ invite: row ? { token: row.token, expiresAt: row.expires_at } : null });
});

// Create a new invite link, replacing any existing one (admin only).
familyRoutes.post("/invite", async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const db = c.env.DB;
  const familyId = c.get("familyId");
  const now = Date.now();
  const token = randomToken();
  const expiresAt = now + INVITE_TTL_DAYS * DAY_MS;
  await db.batch([
    db.prepare("DELETE FROM invites WHERE family_id = ?").bind(familyId),
    db.prepare("INSERT INTO invites (token, family_id, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?)").bind(
      token,
      familyId,
      c.get("user").id,
      now,
      expiresAt,
    ),
  ]);
  return c.json<InviteResponse>({ invite: { token, expiresAt } }, 201);
});

// Revoke the invite link: the row is deleted, so the old link stops working (admin only).
familyRoutes.delete("/invite", async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  await c.env.DB.prepare("DELETE FROM invites WHERE family_id = ?").bind(c.get("familyId")).run();
  return c.json<InviteResponse>({ invite: null });
});

// Change my name and color in this family.
familyRoutes.patch("/me", async (c) => {
  const profile = parseProfile(await c.req.json().catch(() => null));
  if (!profile) return c.json({ error: "invalid_profile" }, 400);
  const db = c.env.DB;
  const familyId = c.get("familyId");
  const userId = c.get("user").id;

  const taken = await db
    .prepare("SELECT 1 FROM memberships WHERE family_id = ? AND color = ? AND user_id != ? AND left_at IS NULL")
    .bind(familyId, profile.color, userId)
    .first();
  if (taken) return c.json({ error: "color_taken" }, 409);

  try {
    await db.batch([
      db.prepare("UPDATE memberships SET display_name = ?, color = ? WHERE family_id = ? AND user_id = ?").bind(
        profile.displayName,
        profile.color,
        familyId,
        userId,
      ),
      db.prepare("UPDATE families SET version = version + 1 WHERE id = ?").bind(familyId),
    ]);
  } catch (err) {
    if (String(err).includes("UNIQUE")) return c.json({ error: "color_taken" }, 409);
    throw err;
  }
  return c.json({ ok: true });
});

// ---------- /api/invites/:token (anyone signed in who has the link) ----------

export const inviteRoutes = new Hono<AppEnv>();
inviteRoutes.use("*", requireUser);

type InviteRow = { family_id: string; family_name: string; created_by: string };

async function findInvite(db: D1Database, token: string): Promise<InviteRow | null> {
  if (!/^[A-Za-z0-9_-]{10,64}$/.test(token)) return null;
  return db
    .prepare(
      `SELECT i.family_id, f.name AS family_name, i.created_by
         FROM invites i JOIN families f ON f.id = i.family_id
        WHERE i.token = ? AND i.expires_at > ?`,
    )
    .bind(token, Date.now())
    .first<InviteRow>();
}

async function myCurrentFamily(db: D1Database, userId: string) {
  return db
    .prepare(
      `SELECT m.family_id, f.name FROM memberships m JOIN families f ON f.id = m.family_id
        WHERE m.user_id = ? AND m.left_at IS NULL`,
    )
    .bind(userId)
    .first<{ family_id: string; name: string }>();
}

inviteRoutes.get("/:token", async (c) => {
  const db = c.env.DB;
  const user = c.get("user");
  const invite = await findInvite(db, c.req.param("token"));
  if (!invite) return c.json({ error: "invalid_invite" }, 404);

  const [members, items, inviter] = await db.batch([
    db.prepare(
      "SELECT display_name, color FROM memberships WHERE family_id = ? AND left_at IS NULL ORDER BY joined_at, user_id",
    ).bind(invite.family_id),
    db.prepare("SELECT COUNT(*) AS n FROM items WHERE family_id = ? AND done = 0").bind(invite.family_id),
    db.prepare("SELECT display_name FROM memberships WHERE family_id = ? AND user_id = ? AND left_at IS NULL").bind(
      invite.family_id,
      invite.created_by,
    ),
  ]);
  const current = await myCurrentFamily(db, user.id);

  return c.json<InvitePreview>({
    familyName: invite.family_name,
    invitedBy: (inviter.results[0] as { display_name: string } | undefined)?.display_name ?? null,
    members: (members.results as { display_name: string; color: ColorKey }[]).map((m) => ({
      displayName: m.display_name,
      color: m.color,
    })),
    itemCount: (items.results[0] as { n: number } | undefined)?.n ?? 0,
    suggestedName: (user.googleName ?? "").slice(0, MAX_DISPLAY_NAME),
    status: !current ? "can_join" : current.family_id === invite.family_id ? "already_member" : "in_other_family",
    otherFamilyName: current && current.family_id !== invite.family_id ? current.name : null,
  });
});

inviteRoutes.post("/:token/join", async (c) => {
  const db = c.env.DB;
  const userId = c.get("user").id;
  const invite = await findInvite(db, c.req.param("token"));
  if (!invite) return c.json({ error: "invalid_invite" }, 404);

  const profile = parseProfile(await c.req.json().catch(() => null));
  if (!profile) return c.json({ error: "invalid_profile" }, 400);

  const current = await myCurrentFamily(db, userId);
  if (current) {
    return c.json({ error: current.family_id === invite.family_id ? "already_member" : "already_in_family" }, 409);
  }

  const taken = await db
    .prepare("SELECT 1 FROM memberships WHERE family_id = ? AND color = ? AND left_at IS NULL")
    .bind(invite.family_id, profile.color)
    .first();
  if (taken) return c.json({ error: "color_taken" }, 409);

  // Someone who left (or was removed) and comes back reuses their old row with a fresh join date,
  // so they don't jump back to being admin.
  try {
    await db.batch([
      db.prepare(
        `INSERT INTO memberships (family_id, user_id, display_name, color, joined_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(family_id, user_id) DO UPDATE SET
           display_name = excluded.display_name, color = excluded.color,
           joined_at = excluded.joined_at, left_at = NULL`,
      ).bind(invite.family_id, userId, profile.displayName, profile.color, Date.now()),
      db.prepare("UPDATE families SET version = version + 1 WHERE id = ?").bind(invite.family_id),
    ]);
  } catch (err) {
    // Lost a race: someone took the color, or this user joined another family meanwhile.
    if (String(err).includes("UNIQUE")) return c.json({ error: "color_taken" }, 409);
    throw err;
  }
  return c.json({ ok: true });
});
