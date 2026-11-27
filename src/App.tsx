import { useEffect, useState } from "react";
import { PALETTE } from "../shared/palette";

type Health = { ok: boolean; schemaTables: number };

// Step 1 placeholder: shows that the app, the Worker and the database are connected.
// Replaced by the real screens (sign in, list, family…) in the next steps.
export function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((h: Health) => setHealth(h))
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <main className="screen">
      <div className="brand">
        <span className="dots" aria-hidden="true">
          {[PALETTE.orange, PALETTE.blue, PALETTE.teal, PALETTE.purple].map((c) => (
            <span key={c} style={{ background: c }} />
          ))}
        </span>
        <h1>Basket</h1>
        <p>One shopping list for the whole family.</p>
      </div>
      <p className="status" role="status">
        {error
          ? `Server not reachable (${error})`
          : !health
            ? "Connecting…"
            : health.schemaTables === 6
              ? "Server and database are ready."
              : "Server is up, but the database tables are missing. Run the migrations."}
      </p>
    </main>
  );
}
