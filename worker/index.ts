import { Hono } from "hono";

export type AppEnv = { Bindings: Env };

const app = new Hono<AppEnv>().basePath("/api");

// Health check: confirms the Worker runs and the database schema is in place.
app.get("/health", async (c) => {
  const row = await c.env.DB.prepare(
    "SELECT COUNT(*) AS tables FROM sqlite_master WHERE type = 'table' AND name IN ('users','sessions','families','memberships','items','invites')",
  ).first<{ tables: number }>();
  return c.json({ ok: true, schemaTables: row?.tables ?? 0 });
});

app.notFound((c) => c.json({ error: "not_found" }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "server_error" }, 500);
});

export default app;
