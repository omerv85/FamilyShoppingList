import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "./types";

// Login sessions: a random token in an HttpOnly cookie; only its SHA-256 hash is stored.

export const SESSION_COOKIE = "sid";
const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_TTL_MS = 60 * DAY_MS;
// When less than this is left, the session is extended, so regular users stay signed in.
const REFRESH_WHEN_LEFT_MS = 30 * DAY_MS;

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function setSessionCookie(c: Context<AppEnv>, token: string) {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export async function createSession(c: Context<AppEnv>, userId: string): Promise<void> {
  const token = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  await c.env.DB.prepare(
    "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
  )
    .bind(await sha256Hex(token), userId, now, now + SESSION_TTL_MS)
    .run();
  setSessionCookie(c, token);
}

export async function endSession(c: Context<AppEnv>): Promise<void> {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256Hex(token)).run();
  }
  deleteCookie(c, SESSION_COOKIE, { path: "/", secure: true });
}

type SessionRow = {
  expires_at: number;
  id: string;
  email: string;
  google_name: string | null;
};

// Rejects the request with 401 unless it carries a valid session cookie.
export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return c.json({ error: "unauthenticated" }, 401);

  const hash = await sha256Hex(token);
  const row = await c.env.DB.prepare(
    `SELECT s.expires_at, u.id, u.email, u.google_name
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?`,
  )
    .bind(hash)
    .first<SessionRow>();

  const now = Date.now();
  if (!row || row.expires_at <= now) {
    if (row) await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(hash).run();
    deleteCookie(c, SESSION_COOKIE, { path: "/", secure: true });
    return c.json({ error: "unauthenticated" }, 401);
  }

  if (row.expires_at - now < REFRESH_WHEN_LEFT_MS) {
    await c.env.DB.prepare("UPDATE sessions SET expires_at = ? WHERE token_hash = ?")
      .bind(now + SESSION_TTL_MS, hash)
      .run();
    setSessionCookie(c, token);
  }

  c.set("user", { id: row.id, email: row.email, googleName: row.google_name });
  c.set("sessionHash", hash);
  await next();
};
